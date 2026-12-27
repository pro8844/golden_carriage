'use strict';
const byId = id => document.getElementById(id);
const characters = {rocket:'로켓카트', mascot:'별마차', royal:'왕관마차', bunny:'토끼카트', gift:'날개선물'};
let character = getFromStorage('hm_character', 'rocket');
if (!Object.hasOwn(characters, character)) character = 'rocket';
function characterUrl() { return 'assets/' + character + '.webp'; }
function paintCharacter() {
  document.querySelectorAll('.character').forEach(img => img.src = characterUrl());
  document.querySelector('link[rel="icon"]').href = characterUrl();
  byId('choiceGrid').innerHTML = Object.entries(characters).map(([key,name]) =>
    `<button data-choice="${key}" aria-pressed="${key === character}"><img loading="lazy" decoding="async" src="assets/${key}.webp" alt="">${name}</button>`).join('');
}
paintCharacter();
byId('choiceGrid').onclick = e => {
  const choice = e.target.closest('[data-choice]');
  if (!choice) return;
  character = choice.dataset.choice;
  saveToStorage('hm_character', character);
  paintCharacter();
  byId('mascots').close();
};

// 문자열은 원본 분류와 정확히 일치해야 하고, 정규식은 분류와 상품명을 함께 검색합니다.
const groups = [
  ['과자·간식', /과자|스낵|비스킷|초코|초콜릿|사탕|젤리|쿠키|감자칩|파이|간식|빼빼로|캔디|크래커/],
  ['라면·면류', /라면|면류|비빔면|짜장|사발면|컵면|국수|우동|볶음면|쫄면|짜파게티|육개장|너구리/],
  ['음료·생수', /음료|생수|주스|쥬스|사이다|콜라|탄산|이온수|먹는샘물|삼다수|밀키스|포카리/],
  ['화장품', '화장품·뷰티'],
  ['헤어·바디', /샴푸|린스|컨디셔너|트리트먼트|바디|보디|헤어|비누|워시/],
  ['건강식품', /건강식품|건강기능|비타민|영양제|유산균|홍삼|오메가|루테인|프로바이오|마그네슘/],
  ['냉동식품', /냉동|만두|치킨|너겟|돈까스|돈가스|핫도그|피자|볶음밥/],
  ['커피·차', /커피|카페라떼|아메리카노|카누|맥심|티백|녹차|보리차|유자차|커피믹스|홍차|둥굴레/],
  ['생활용품', /생활|주방|세탁|세제|유연제|화장지|휴지|티슈|치약|칫솔|면도|수건|위생|청소/],
  ['주류', /주류|맥주|소주|막걸리|와인|위스키/]
].map(([name, rule]) => ({
  name,
  matches: typeof rule === 'string'
    ? item => item.c === rule
    : item => rule.test(item.c + ' ' + item.n)
}));
document.querySelector('.shortcuts').innerHTML = groups.map(({name},i) =>
  `<button data-action="quick-${i}"><span style="--x:${i%5*25}%;--y:${i<5?0:100}%"></span>${name}</button>`).join('');

const hero = document.querySelector('.hero');
const slides = [
  ['basket','GOLDEN CARRIAGE','우리 가족 군마트<br>황금마차','간식부터 화장품까지, 군마트 상품을 한눈에','전체상품 보기','all'],
  ['beauty','BEAUTY PICK','매일 촉촉하게<br>수분 가득 스킨케어','세럼부터 크림까지, 나에게 맞는 화장품 찾기','화장품 보기','quick-3'],
  ['snack','SNACK PICK','출출할 때 딱 좋은<br>우리 집 간식','바삭한 과자와 달콤한 초콜릿을 모았어요','간식 보기','quick-0']
];
let slide = 0;
const dots = document.querySelectorAll('.dots button');
function showSlide(i) {
  const direction = Math.sign(i - slide);
  slide = (i + slides.length) % slides.length;
  const [theme,kicker,title,sub,cta,act] = slides[slide];
  hero.dataset.theme = theme;
  byId('kicker').textContent = kicker;
  byId('headline').innerHTML = title;
  byId('subtitle').textContent = sub;
  byId('heroLink').firstChild.data = cta;
  byId('heroLink').dataset.action = act;
  dots.forEach((dot,n) => dot.setAttribute('aria-pressed', n === slide));
  if (direction && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    for (const el of hero.querySelectorAll('.campaign,.photo')) {
      el.animate?.([{translate: (direction * 48) + 'px 0', opacity: .25}, {translate:'0 0', opacity:1}],
        {duration:340, easing:'cubic-bezier(.2,.7,.25,1)'});
    }
  }
}
dots.forEach((dot,i) => dot.onclick = () => showSlide(i));
hero.querySelector('.prev').onclick = () => showSlide(slide - 1);
hero.querySelector('.next').onclick = () => showSlide(slide + 1);
let touchStart;
hero.addEventListener('touchstart',e => touchStart = e.touches[0],{passive:true});
hero.addEventListener('touchend',e => {
  const end = e.changedTouches[0];
  const dx = touchStart.clientX - end.clientX;
  if (Math.abs(dx) > Math.max(45, Math.abs(end.clientY-touchStart.clientY))) showSlide(slide + Math.sign(dx));
},{passive:true});

let unlocked = false, starting = true, pendingAction = null;
let quickGroup = null, view = 'home', wishes = new Set();
const login = byId('lockScreen');
const search = byId('searchInput');
function dismissLogin() {
  if (byId('lockBtn').disabled) return;
  pendingAction = null;
  byId('lockPw').value = '';
  login.close();
}
login.oncancel = e => { e.preventDefault(); dismissLogin(); };
login.onclick = e => { if (e.target === login) dismissLogin(); };
function finishStartup() {
  starting = false;
  const action = pendingAction;
  pendingAction = null;
  if (action) navigateStore(action);
}
function storeReady() {
  if (pendingAction === 'login') pendingAction = null;
  unlocked = true;
  restoreSheets();
  login.close();
  const ids = getFromStorage('hm_wish', []);
  wishes = new Set(Array.isArray(ids) ? ids.filter(id => itemById.has(id)) : []);
  byId('dateLabel').hidden = byId('catalog').hidden = false;
  byId('loginLabel').textContent = byId('footerLogin').textContent = '잠그기';
  applyFiltersAndSort();
  finishStartup();
}
function toggleWish(button,id) {
  if (wishes.has(id)) wishes.delete(id);
  else wishes.add(id);
  saveToStorage('hm_wish', [...wishes]);
  button.setAttribute('aria-pressed', wishes.has(id));
  if (currentFilter === 'wish') applyFiltersAndSort();
}
function setView(action) {
  view = action;
  byId('home').hidden = !['home','special'].includes(view);
  document.querySelectorAll('nav [data-action]').forEach(button => {
    if (button.dataset.action === view) button.setAttribute('aria-current','page');
    else button.removeAttribute('aria-current');
  });
}

// 방문 기록에는 번호만 남기고 검색어와 상품 분류는 현재 탭의 메모리에 보관합니다.
const storePages = [];
let pageIndex = 0;
history.replaceState({hmPage: pageIndex}, '');

function storeSnapshot() {
  return {
    view, quickGroup, currentFilter, searchQuery, currentSort, catsAll,
    categories: [...selectedCats], count: displayedCount, slide, y: window.scrollY
  };
}
function pushStorePage(previous, replaceOverlay = false) {
  const state = {hmPage: pageIndex + 1};
  if (replaceOverlay) history.replaceState(state, '');
  else history.pushState(state, '');
  storePages[pageIndex] = previous;
  pageIndex++;
  storePages.length = pageIndex;
}
function restoreStorePage(index) {
  const page = storePages[index];
  if (!page || index === pageIndex) return;
  clearTimeout(searchTimeout);
  storePages[pageIndex] = storeSnapshot();
  pageIndex = index;
  setView(page.view);
  showSlide(page.slide);
  quickGroup = page.quickGroup;
  currentFilter = page.currentFilter;
  search.value = searchQuery = page.searchQuery;
  byId('sort').value = currentSort = page.currentSort;
  if (unlocked) {
    catsAll = page.catsAll;
    selectedCats = new Set(page.categories);
    displayedCount = page.count;
    applyFiltersAndSort();
  }
  window.scrollTo(0, page.y);
}

function navigateStore(action) {
  clearTimeout(searchTimeout);
  if (action === 'mascot') return byId('mascots').showModal();
  const home = action === 'home' || action === 'special';
  if (!unlocked && !home) {
    pendingAction = action;
    if (!starting) {
      byId('lockMsg').textContent = '';
      login.showModal();
    }
    return;
  }
  if (action === 'login') return lockNow();
  if (action === 'basket') return openCart();
  if (action === 'history') return openHistory();
  if (action === 'categories') {
    if (currentFilter === 'cart' || quickGroup || searchQuery) navigateStore('all');
    return openCatSheet();
  }
  // 같은 화면을 다시 선택하거나 검색어를 고칠 때는 기록을 늘리지 않습니다.
  if (action !== view) pushStorePage(storeSnapshot());
  setView(action);
  searchQuery = action === 'search' ? search.value.trim() : '';
  search.value = searchQuery;
  currentFilter = ['new','out','wish','cart'].includes(action) ? action : 'all';
  quickGroup = action.startsWith('quick-') ? groups[Number(action.slice(6))] : null;
  if (unlocked) {
    if (action === 'home') {
      const saved = getFromStorage('hm_cats2',null);
      if (saved && Array.isArray(saved.list)) {
        catsAll = saved.all !== false;
        selectedCats = new Set(saved.list.filter(c => allCategories.includes(c)));
      }
    } else {
      catsAll = true;
      selectedCats.clear();
      if (action === 'all') saveToStorage('hm_cats2',{all:true,list:[]});
    }
    displayedCount = 0;
    applyFiltersAndSort();
  }
  if (action === 'special') byId('special').scrollIntoView();
  else window.scrollTo(0,0);
}
function syncListing() {
  const titles = {new:'신상품',out:'영외상품',wish:'찜한 상품',cart:'담은 상품'};
  const title = quickGroup ? quickGroup.name : titles[currentFilter];
  byId('listTitle').textContent = searchQuery ? '“' + searchQuery + '” 검색 결과' : title || (catsAll ? '전체상품' : '선택한 분류');
  byId('resetList').hidden = !title && !searchQuery && catsAll;
  byId('catRow').hidden = currentFilter === 'cart';
  updateCatBtn();
}
function updateCount(count) {
  byId('resultCount').textContent = count.toLocaleString('ko-KR') + '개 상품';
  byId('emptyList').hidden = count > 0;
  byId('emptyList').textContent = !catsAll ? '선택한 분류에 상품이 없어요. 다른 분류를 선택해 주세요.' :
    currentFilter === 'wish' ? '마음에 드는 상품의 하트를 눌러 보세요.' :
    currentFilter === 'cart' ? '장바구니에 담은 상품이 없어요.' : '상품이 없어요. 다른 검색어로 찾아보세요.';
}
document.addEventListener('click', e => {
  const button = e.target.closest('[data-action]');
  if (button) navigateStore(button.dataset.action);
});
byId('sort').onchange = e => {
  currentSort = e.target.value;
  displayedCount = 0;
  applyFiltersAndSort();
};
byId('searchForm').onsubmit = e => {
  e.preventDefault();
  search.blur();
  navigateStore(search.value.trim() ? 'search' : 'all');
};
search.oninput = () => {
  clearTimeout(searchTimeout);
  if (unlocked) searchTimeout = setTimeout(() => navigateStore(search.value.trim() ? 'search' : 'all'),200);
};
