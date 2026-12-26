'use strict';
// 이 파일에는 시트 주소와 인증 정보를 넣지 않습니다.
let collector;
async function getCollector() {
  if (!collector) {
    const cfg = await decryptFile('data/record.bin');
    if (!/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(cfg.endpoint) ||
        !/^[\w-]+$/.test(cfg.id) || !/^[A-F0-9]{64}$/.test(cfg.key)) throw Error('config');
    collector = cfg;
  }
  return collector;
}
function sheetMessage(text, cfg) {
  return text + '\n\n📋 주문 취합 시트\nhttps://docs.google.com/spreadsheets/d/' + cfg.id + '/edit#gid=0';
}
function sheetOrder(rec) {
  return {
    id: crypto.randomUUID(), at: rec.at, name: rec.name.trim(),
    items: rec.items.map(it => ({
      title: it.n, qty: it.qty,
      unit: it.unit === 'box' ? it.boxUnit + '(' + it.boxSize + it.boxLabel + ')' : '개'
    }))
  };
}

// 텔레그램에서 성공 응답을 받은 주문만 저장합니다. 재시도 시 같은 주문번호를 사용합니다.
const pendingSheets = new Map();
const syncPrefix = 'hm_pending_sheet_';
let syncing = false;
function queueSheet(rec) {
  const order = sheetOrder(rec);
  pendingSheets.set(order.id,order);
  saveToStorage(syncPrefix + order.id,order);
  flushSheets();
}
function restoreSheets() {
  try {
    for (const k of Object.keys(localStorage)) {
      if (!k.startsWith(syncPrefix)) continue;
      const order = getFromStorage(k,null);
      if (order && k === syncPrefix + order.id) pendingSheets.set(order.id,order);
    }
  } catch (_) {}
  flushSheets();
}
function sheetStatus() {
  const status = byId('sheetStatus');
  status.hidden = pendingSheets.size === 0;
  status.querySelector('span').textContent = '시트 기록 대기 ' + pendingSheets.size + '건';
  const retry = status.querySelector('button');
  retry.disabled = syncing;
  retry.textContent = syncing ? '기록 중…' : '시트만 다시 기록';
}
async function flushSheets() {
  if (!unlocked || syncing || !pendingSheets.size) return;
  syncing = true;
  sheetStatus();
  try {
    const cfg = await getCollector();
    for (const [id,order] of pendingSheets) {
      const ctl = new AbortController();
      const cancel = setTimeout(() => ctl.abort(),30000);
      try {
        const body = JSON.stringify({...order,key:cfg.key});
        const response = await fetch(cfg.endpoint, {
          method:'POST',credentials:'omit',referrerPolicy:'no-referrer',
          body,signal:ctl.signal,keepalive:new Blob([body]).size < 60000
        });
        if (!response.ok || !(await response.json()).ok) throw Error('sheet');
        pendingSheets.delete(id);
        try { localStorage.removeItem(syncPrefix+id); } catch (_) {}
      } finally { clearTimeout(cancel); }
    }
  } catch (_) {
    showToast('텔레그램 주문은 완료됐어요. 주문내역에서 시트 기록만 다시 시도해 주세요.',{duration:6500});
  } finally {
    syncing = false;
    sheetStatus();
  }
}
window.addEventListener('online',flushSheets);
