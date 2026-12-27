// Public offers only. Match names and sizes against the decrypted local catalog.
async function loadMonthlyPicks() {
  for (const cache of ['no-cache', 'only-if-cached']) {
    try {
      const res = await fetch('assets/monthly-picks.json', {cache, mode: 'same-origin', signal: AbortSignal.timeout?.(4000)});
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data)) return data.filter(p => p?.name && p.size && /^https:\/\//.test(p.offer?.url));
      }
    } catch { /* Keep shopping available if recommendations cannot be loaded. */ }
  }
  return [];
}

const picksById = new Map();
const koreanDate = now => new Date(now + 9 * 3600000);
function matchPicks(products, pool, now = Date.now()) {
  const key = s => String(s || '').normalize('NFKC').toLowerCase().replace(/\s+/g, '');
  picksById.clear();
  const candidates = new Map(pool.map(pick => [key(pick.name), []]));
  for (const product of products) {
    const name = key((product.n || '').replace(/^\((영외|동계)\)\s*/, ''));
    candidates.get(name)?.push(product);
  }
  // Rotate by three positions each month, starting with the December 2026 selection.
  if (!pool.length) return;
  const date = koreanDate(now);
  const months = (date.getUTCFullYear() - 2026) * 12 + date.getUTCMonth() - 11;
  const start = (months * 3) % pool.length;
  const rotated = pool.slice(start).concat(pool.slice(0, start));
  const tags = new Set();
  rotated.sort((a, b) => Number(comparisonActive(b.offer, now)) - Number(comparisonActive(a.offer, now)));
  for (const pick of rotated) {
    if (tags.has(pick.tag)) continue;
    const item = candidates.get(key(pick.name)).find(it =>
      it.p > 0 && key(it.s) === key(pick.size) && (!pick.vendor || key(it.v) === key(pick.vendor)));
    if (item && !picksById.has(item.id)) {
      picksById.set(item.id, pick);
      tags.add(pick.tag);
      if (picksById.size === 8) break;
    }
  }
}

function comparisonActive(offer, now = Date.now()) {
  if (!Number.isSafeInteger(offer?.price) || offer.price <= 0) return false;
  const age = now - Date.parse(offer.checked + 'T00:00:00+09:00');
  return age >= 0 && age < 32 * 86400000;
}

const comparisonNote = `판매처 표시가 기준 · 배송비와 추가 쿠폰 제외`;
function comparisonHtml(id) {
  const pick = picksById.get(id);
  if (!pick) return '';
  const offer = pick.offer;
  if (!comparisonActive(offer)) {
    const search = 'https://search.shopping.naver.com/search/all?query=' + encodeURIComponent(pick.name + ' ' + pick.size);
    return `<div class="rec-compare"><a href="${escapeHtml(offer?.url || search)}" target="_blank" rel="noopener noreferrer">${escapeHtml(offer?.shop || '네이버쇼핑')} 현재가 확인 ↗</a>
      <strong>판매처에서 가격을 확인해 주세요</strong></div>`;
  }
  const diff = offer.price - itemById.get(id).p;
  const amount = Math.abs(diff).toLocaleString('ko-KR') + '원';
  const label = offer.reference ? `${offer.reference} · ${amount} 차이` : diff === 0 ? '같은 가격' :
    `${diff > 0 ? '군마트가' : '온라인이'} ${amount} 저렴`;
  return `<div class="rec-compare">
    <a href="${escapeHtml(offer.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(offer.shop)}${offer.reference ? ' 참고가' : ''} ${offer.price.toLocaleString('ko-KR')}원 ↗</a>
    <strong>${escapeHtml(label)}</strong><small class="rec-note">${escapeHtml(offer.checked)} 확인</small></div>`;
}

function bindPickRow(box) {
  const row = box.querySelector('.rec-row');
  const [prev, next] = box.querySelectorAll('.rec-nav button');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let step, end, target, frame, pointer, dragged = false;
  function sync() {
    const x = target ?? row.scrollLeft;
    if (prev.disabled !== (x <= 1)) prev.disabled = x <= 1;
    if (next.disabled !== (x >= end - 1)) next.disabled = x >= end - 1;
  }
  function stop() {
    cancelAnimationFrame(frame);
    target = null;
    row.classList.remove('moving');
  }
  function measure() {
    const width = row.firstElementChild.getBoundingClientRect().width + parseFloat(getComputedStyle(row).columnGap);
    const max = Math.max(0, row.scrollWidth - row.clientWidth);
    if (width === step && max === end) return;
    stop();
    step = width;
    end = max;
    sync();
  }
  // 버튼을 연달아 눌러도 현재 위치에서 다음 카드까지 이어서 이동한다.
  function move(direction) {
    const start = row.scrollLeft;
    const index = Math.round((target ?? start) / step) + direction;
    target = index >= Math.round(end / step) ? end : Math.max(0, index * step);
    cancelAnimationFrame(frame);
    row.classList.add('moving');
    const begin = performance.now();
    function tick(now) {
      if (!row.isConnected) return;
      const t = reduced.matches ? 1 : Math.min(1, Math.max(0, (now - begin) / 340));
      row.scrollLeft = start + (target - start) * (1 - (1 - t) ** 3);
      if (t < 1) frame = requestAnimationFrame(tick);
      else { stop(); sync(); }
    }
    sync();
    frame = requestAnimationFrame(tick);
  }
  prev.onclick = () => move(-1);
  next.onclick = () => move(1);
  row.addEventListener('scroll', sync, {passive:true});
  row.addEventListener('wheel', stop, {passive:true});
  row.onkeydown = e => {
    if (e.target !== row || !['ArrowLeft','ArrowRight'].includes(e.key)) return;
    e.preventDefault();
    move(e.key === 'ArrowRight' ? 1 : -1);
  };

  // 터치는 브라우저의 관성 스크롤에 맡기고 마우스 드래그만 별도로 처리한다.
  row.ondragstart = e => e.preventDefault();
  row.onpointerdown = e => {
    stop();
    pointer = null;
    dragged = false;
    if (e.pointerType !== 'mouse' || e.button !== 0 || e.target.closest('a,.rec-add')) return;
    pointer = {id:e.pointerId, x:e.clientX, left:row.scrollLeft};
  };
  row.onpointermove = e => {
    if (pointer?.id !== e.pointerId || !(e.buttons & 1)) return;
    const dx = pointer.x - e.clientX;
    if (!dragged && Math.abs(dx) < 6) return;
    if (!dragged) {
      dragged = true;
      row.setPointerCapture(e.pointerId);
      row.classList.add('moving');
    }
    row.scrollLeft = pointer.left + dx;
  };
  row.onpointerup = row.onpointercancel = row.onlostpointercapture = e => {
    if (pointer?.id !== e.pointerId) return;
    const start = pointer.left;
    pointer = null;
    if (!dragged) return;
    const distance = row.scrollLeft - start;
    const advance = Math.abs(distance) > step * .18 && Math.round(start/step) === Math.round(row.scrollLeft/step);
    move(advance ? Math.sign(distance) : 0);
  };
  row.addEventListener('click', e => {
    if (dragged && e.detail) { e.preventDefault(); e.stopPropagation(); }
  }, true);
  measure();
  if ('ResizeObserver' in window) new ResizeObserver(measure).observe(row);
}

function renderRec() {
  const box = document.getElementById('recBox');
  box.hidden = !picksById.size || quickGroup || currentFilter !== 'all' || searchQuery || !catsAll;
  if (box.hidden) return;
  let note = '';
  const cards = Array.from(picksById, ([id, pick]) => {
    const it = itemById.get(id);
    const name = escapeHtml(pick.title || pick.name);
    const comparison = comparisonHtml(id);
    if (comparisonActive(pick.offer)) note = `<p class="rec-note">${comparisonNote}</p>`;
    return `<article class="rec-card">
      <button type="button" class="rec-open" onclick="openZoom('${id}')" aria-label="${name} 상세 보기">
        <span class="thumb-wrap rec-thumb" data-id="${id}" data-c="${escapeHtml(it.c)}"></span>
        <span class="rec-tag">${escapeHtml(pick.tag)}</span>
        <span class="rec-name">${name}</span>
        <span class="rec-size">${escapeHtml(pick.unit || it.s)}</span>
        <span class="rec-reason">${escapeHtml(pick.reason)}</span>
      </button>
      <div class="rec-px"><small>군마트</small> ${it.p.toLocaleString('ko-KR')}원</div>
      ${comparison}
      <button type="button" class="rec-add${cart[id] > 0 ? ' on' : ''}" data-id="${id}" onclick="updateQty('${id}', 1)">${recBtnHtml(id)}</button>
    </article>`;
  }).join('');
  box.innerHTML = `<div class="section-head">
    <div><h2>이달의 추천</h2><p>${koreanDate(Date.now()).getUTCMonth() + 1}월 · 40대를 위한 뷰티와 티타임</p></div>
    <div class="rec-nav">
      <button type="button" aria-controls="pickRow" aria-label="이전 추천 상품"><svg class="ico"><use href="#arrow"/></svg></button>
      <button type="button" aria-controls="pickRow" aria-label="다음 추천 상품"><svg class="ico"><use href="#arrow"/></svg></button>
    </div>
  </div><div class="rec-row" id="pickRow" tabindex="0" role="group" aria-label="추천 상품 목록">${cards}</div>${note}`;
  bindPickRow(box);
}
