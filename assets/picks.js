// 공개 판매처의 단품 표시가. 군마트 가격은 로그인 후 불러온 상품 목록에서만 읽는다.
const comparisonDate = '2026-12-27';
const monthlyPicks = [
  {
    name: '아비브 콜라겐 아이크림 부활초 튜브', size: '30ml', tag: '눈가 보습',
    reason: '저녁 세안 후 눈가에 조금씩 짜서 바르기 편해요.',
    offer: { shop: '아비브', price: 20800, url: 'https://abib.co.kr/product/콜라겐-아이크림-부활초-튜브/331/category/72/display/1/' }
  },
  {
    name: '조선미녀 맑은쌀선크림', size: '50ml', tag: '아침 선케어',
    reason: '출근길이나 가벼운 산책 전, 화장대에 두고 매일 쓰기 좋아요.',
    offer: { shop: '올리브영', price: 15000, url: 'https://www.oliveyoung.co.kr/store/goods/getGoodsDetail.do?goodsNo=A000000188610' }
  },
  {
    name: '스카이보틀 화이트레인 퍼퓸 핸드크림', size: '50ml', tag: '손 보습',
    reason: '가방에 쏙 넣고 다니며 손을 씻은 뒤 향까지 즐겨 보세요.',
    offer: { shop: '스카이보틀', price: 11000, url: 'https://skybottle.co.kr/product/화이트레인-퍼퓸-핸드크림-50ml/512/category/53/display/1/' }
  },
  {
    name: '생강차플러스15T', size: '15g*15개입/225g', vendor: '담터에프엔비',
    title: '담터 생강차 플러스', unit: '15g × 15포', tag: '따뜻한 한 잔',
    reason: '쌀쌀한 오후, 한 포씩 타서 알싸한 생강 향을 즐겨 보세요.',
    offer: { shop: '컬리', price: 4900, url: 'https://www.kurly.com/goods/1000935873' }
  },
  {
    name: '닥터지 로얄 블랙스네일 크림 기획', size: '50ml+15ml', tag: '저녁 보습',
    reason: '큰 통은 집에서, 작은 통은 여행용 파우치에 두기 좋은 구성이에요.'
  },
  {
    name: '엘라스틴 아미노 펩타이드 헤어팩 트리트먼트', size: '300ml', tag: '헤어 케어',
    reason: '염색이나 드라이 후 푸석한 머릿결이 신경 쓰일 때 추천해요.'
  },
  {
    name: '코스알엑스 더 6펩타이드 스킨 부스터 세럼 기획', size: '150ml+30ml', tag: '기초 케어',
    reason: '세안 후 첫 단계에 쓰는 세럼을 넉넉하게 챙길 수 있어요.'
  },
  {
    name: '일리 클래식 로스트 디카페인 미니', size: '30g(1g*30스틱)', unit: '1g × 30스틱', tag: '디카페인',
    reason: '저녁에도 커피 향을 즐기고 싶을 때 한 잔씩 타기 간편해요.'
  }
];

const picksById = new Map();
function matchPicks(products) {
  const key = s => String(s || '').normalize('NFKC').toLowerCase().replace(/\s+/g, '');
  picksById.clear();
  const candidates = new Map(monthlyPicks.map(pick => [key(pick.name), []]));
  for (const product of products) {
    const name = key((product.n || '').replace(/^\((영외|동계)\)\s*/, ''));
    candidates.get(name)?.push(product);
  }
  for (const pick of monthlyPicks) {
    const item = candidates.get(key(pick.name)).find(it =>
      it.p > 0 && key(it.s) === key(pick.size) && (!pick.vendor || key(it.v) === key(pick.vendor)));
    if (item) picksById.set(item.id, pick);
  }
}

function comparisonActive(now = Date.now()) {
  const age = now - Date.parse(comparisonDate + 'T00:00:00+09:00');
  return age >= 0 && age < 30 * 86400000;
}

const comparisonNote = `${comparisonDate} 확인 · 동일 구성의 상품가 기준 · 배송비와 추가 쿠폰 제외`;
function comparisonHtml(id) {
  const offer = picksById.get(id)?.offer;
  if (!offer || !comparisonActive()) return '';
  const diff = offer.price - itemById.get(id).p;
  const label = diff === 0 ? '같은 가격' :
    `${diff > 0 ? '군마트' : offer.shop}가 ${Math.abs(diff).toLocaleString('ko-KR')}원 저렴`;
  return `<div class="rec-compare">
    <a href="${escapeHtml(offer.url)}" target="_blank" rel="noopener noreferrer">${offer.shop} ${offer.price.toLocaleString('ko-KR')}원 ↗</a>
    <strong>${label}</strong></div>`;
}

function movePicks(direction) {
  const row = document.querySelector('#recBox .rec-row');
  const step = row.firstElementChild.getBoundingClientRect().width + parseFloat(getComputedStyle(row).columnGap);
  const page = Math.max(1, Math.round(row.clientWidth / step));
  const end = row.scrollWidth - row.clientWidth;
  const left = direction > 0 && row.scrollLeft >= end - 1 ? 0 :
    direction < 0 && row.scrollLeft <= 1 ? end : row.scrollLeft + direction * step * page;
  row.scrollTo({ left, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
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
    if (comparison) note = `<p class="rec-note">${comparisonNote}</p>`;
    return `<article class="rec-card">
      <button type="button" class="rec-open" onclick="openZoom('${id}')" aria-label="${name} 상세 보기">
        <span class="thumb-wrap rec-thumb" data-id="${id}" data-c="${escapeHtml(it.c)}"></span>
        <span class="rec-tag">${pick.tag}</span>
        <span class="rec-name">${name}</span>
        <span class="rec-size">${escapeHtml(pick.unit || it.s)}</span>
        <span class="rec-reason">${pick.reason}</span>
      </button>
      <div class="rec-px"><small>군마트</small> ${it.p.toLocaleString('ko-KR')}원</div>
      ${comparison}
      <button type="button" class="rec-add${cart[id] > 0 ? ' on' : ''}" data-id="${id}" onclick="updateQty('${id}', 1)">${recBtnHtml(id)}</button>
    </article>`;
  }).join('');
  box.innerHTML = `<div class="section-head">
    <div><h2>이달의 추천</h2><p>40대를 위한 뷰티와 티타임</p></div>
    <div class="rec-nav">
      <button type="button" onclick="movePicks(-1)" aria-label="이전 추천 상품"><svg class="ico"><use href="#arrow"/></svg></button>
      <button type="button" onclick="movePicks(1)" aria-label="다음 추천 상품"><svg class="ico"><use href="#arrow"/></svg></button>
    </div>
  </div><div class="rec-row">${cards}</div>${note}`;
}
