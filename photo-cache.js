'use strict';

// 이 사이트에서 사용하는 두 종류의 사진만 저장한다.
const scope = self.registration.scope;
const portal = 'https://www.welfare.mil.kr/shop/imgView.do';
const pending = new Map();
let writes = Promise.resolve();

self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));

function photoType(request) {
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (request.url.startsWith(scope) && /^data\/t\d+\.bin\?v=\d+$/.test(request.url.slice(scope.length))) {
    return {name: 'golden-carriage-previews-v1', limit: 32};
  }
  if (request.destination === 'image' && request.mode === 'no-cors' &&
      url.origin + url.pathname === portal && /^\?p_code=\d+&type=1&v=\d+$/.test(url.search)) {
    return {name: 'golden-carriage-originals-v1', limit: 100};
  }
}

// 외부 사진은 응답 상태를 읽을 수 없어 화면에서 디코딩 성공을 알린 경우에만 보관한다.
// 미리보기도 복호화가 끝난 후 암호화된 응답만 저장한다.
self.addEventListener('message', event => {
  if (event.data?.type === 'photo-ok' && event.source?.url?.startsWith(scope)) {
    pending.get(event.data.url)?.(true);
  }
});

function confirmed(url) {
  return new Promise(resolve => {
    const timer = setTimeout(() => finish(false), 20000);
    function finish(ok) {
      clearTimeout(timer);
      pending.delete(url);
      resolve(ok);
    }
    pending.set(url, finish);
  });
}

async function store(cache, request, copy, limit) {
  const version = Number(new URL(request.url).searchParams.get('v'));
  const stale = [], current = [];
  for (const key of await cache.keys()) {
    const other = Number(new URL(key.url).searchParams.get('v'));
    if (other > version) return; // 이전 탭이 새 목록의 사진을 지우지 않도록 한다.
    if (other < version) stale.push(key);
    else current.push(key);
  }
  while (current.length >= limit) stale.push(current.shift());
  await Promise.all(stale.map(key => cache.delete(key)));
  await cache.put(request, copy);
}

async function serve(request, type) {
  let cache;
  try {
    cache = await caches.open(type.name);
    const hit = await cache.match(request, {ignoreVary: true});
    if (hit) return {response: hit};
  } catch (_) {
    // 저장 공간을 사용할 수 없는 환경에서도 네트워크 요청은 계속한다.
  }
  const url = new URL(request.url);
  let response;
  if (request.destination === 'image') {
    // 버전은 브라우저 캐시 구분용이다. 외부에는 기존 사진 주소만 요청한다.
    url.searchParams.delete('v');
    response = await fetch(url.href, {
      mode: 'no-cors', credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-cache'
    });
  } else {
    response = await fetch(request);
  }
  if (!cache || (!response.ok && response.type !== 'opaque') || pending.has(request.url)) return {response};
  const copy = response.clone();
  const saved = confirmed(request.url).then(ok => {
    if (!ok) return;
    // 동시 다운로드가 끝나도 용량 정리와 쓰기는 한 번에 하나씩 처리한다.
    writes = writes.then(() => store(cache, request, copy, type.limit)).catch(() => {});
    return writes;
  });
  return {response, saved};
}

self.addEventListener('fetch', event => {
  const type = photoType(event.request);
  if (!type) return;
  const result = serve(event.request, type);
  event.respondWith(result.then(entry => entry.response));
  event.waitUntil(result.then(entry => entry.saved).catch(() => {}));
});
