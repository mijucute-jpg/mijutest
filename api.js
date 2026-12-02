/* 서버 연결 지점: 화면은 이 파일의 api 객체만 호출한다.
   서버에서 열면 실제 서버(/api/...)로 붙는다. */
/* 서버(http/https)에서 열면 실제 서버에 연결하고, 파일로 직접 열거나 주소 끝에 ?mock 를 붙이면 샘플 데이터로 동작한다. */
const CONFIG = { MOCK: location.protocol === 'file:' || new URLSearchParams(location.search).has('mock'), BASE: '/api' };

const real = {
  async req(method, path, body) {
    const r = await fetch(CONFIG.BASE + path, {
      method, credentials: 'same-origin',
      headers: body ? { 'content-type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(data.message || '요청에 실패했습니다.');
    return data;
  },
  me: () => real.req('GET', '/me'),
  login: (id, pw) => real.req('POST', '/login', { id, pw }),
  logout: () => real.req('POST', '/logout'),
  // 기존 프로시저: 인기메뉴 CAFE401101AP_R10, 전체메뉴(검색) CAFE401201AP_R10. 1열=코드, 2열=이름
  async menu(q, popular) {
    const r = await real.req('POST', '/sp/' + (popular ? 'CAFE401101AP_R10' : 'CAFE401201AP_R10'), []);
    const list = r.rows.map((row) => {
      const v = Object.values(row);
      return { id: String(v[0] ?? '').trim(), name: String(v[1] ?? '').trim(), price: 0, popular: !!popular, category: '', tone: '#4a2c20', iced: /아이스|ice/i.test(String(v[1] ?? '')) };
    });
    return q ? list.filter((m) => m.name.includes(q)) : list;
  },
  options: (menuId) => real.req('GET', '/menu/' + menuId + '/options'),
  cart: async () => [], // 연결 전: 기존 장바구니 조회 프로시저(cafe_order.asp)를 받으면 연결한다
  addCart: (item) => real.req('POST', '/cart', item),
  setQty: (id, qty) => real.req('PATCH', '/cart/' + id, { qty }),
  delCart: (id) => real.req('DELETE', '/cart/' + id),
  favs: async () => [], // 연결 전: 즐겨찾기 테이블/프로시저 준비 후 연결한다
  addFav: (menuId) => real.req('POST', '/favorites', { menuId }),
  delFav: (menuId) => real.req('DELETE', '/favorites/' + menuId),
  order: (visitId) => real.req('POST', '/orders', { visitId }),
  orders: () => real.req('GET', '/orders'),
  visits: (q) => real.req('GET', '/visits' + (q ? '?q=' + encodeURIComponent(q) : '')),
  addVisit: (v) => real.req('POST', '/visits', v),
};

/* ---- 서버 없이 화면을 확인하기 위한 가짜 데이터 ---- */
const MENUS = [
  ['아이스아메리카노(L)', 2500, 1, '커피', '#4a2c20', 1], ['아메리카노S', 1500, 1, '커피', '#4a2c20', 0], ['아이스아메리카노(R)', 2000, 1, '커피', '#4a2c20', 1],
  ['아이스라떼', 3000, 1, '라떼', '#b98b66', 1], ['카페라떼', 3000, 1, '라떼', '#b98b66', 0], ['자몽에이드', 3500, 1, '에이드·티', '#f08a7b', 1],
  ['아메리카노L', 2000, 1, '커피', '#4a2c20', 0], ['아이스바닐라라떼', 3500, 1, '라떼', '#d6b48a', 1], ['유자차', 3000, 1, '에이드·티', '#e8b83d', 0],
  ['카푸치노', 3000, 0, '라떼', '#a9744f', 0], ['녹차라떼', 3500, 0, '라떼', '#8fae6b', 1], ['딸기스무디', 4000, 0, '스무디', '#e9677f', 1],
].map((m, i) => ({ id: String(i + 1), name: m[0], price: m[1], popular: !!m[2], category: m[3], tone: m[4], iced: !!m[5] }));
const OPTIONS = [
  { name: '사이즈', type: 'radio', items: [{ label: '기본', price: 0 }, { label: '라지', price: 500 }] },
  { name: '추가', type: 'check', items: [{ label: '샷 추가', price: 500 }, { label: '시럽 추가', price: 0 }] },
];
const wait = (v) => new Promise((ok) => setTimeout(() => ok(structuredClone(v)), 120));
const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem('mock_' + k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem('mock_' + k, JSON.stringify(v)); } catch {} },
};
const mock = {
  me: async () => wait({ user: store.get('user', null) }),
  async login(id, pw) {
    if (!id || pw !== '1234') throw new Error('사번 또는 비밀번호가 맞지 않습니다. (테스트: 비밀번호 1234)');
    const user = { id, name: '정미주' }; store.set('user', user); return wait({ user });
  },
  async logout() { store.set('user', null); return wait({}); },
  async menu(q, popular) { const l = popular ? MENUS.filter((m) => m.popular) : MENUS; return wait(q ? l.filter((m) => m.name.includes(q)) : l); },
  options: async () => wait(OPTIONS),
  cart: async () => wait(store.get('cart', [])),
  async addCart(it) {
    const c = store.get('cart', []);
    const key = it.menuId + '|' + it.options.join(',');
    const f = c.find((x) => x.menuId + '|' + x.options.join(',') === key);
    if (f) f.qty += it.qty; else c.push({ ...it, id: Date.now() + Math.floor(Math.random() * 999) });
    store.set('cart', c); return wait({});
  },
  async setQty(id, qty) { const c = store.get('cart', []); const f = c.find((x) => x.id === id); if (f) f.qty = qty; store.set('cart', c); return wait({}); },
  async delCart(id) { store.set('cart', store.get('cart', []).filter((x) => x.id !== id)); return wait({}); },
  favs: async () => wait(store.get('favs', [])),
  async addFav(id) { const f = store.get('favs', []); if (!f.includes(id)) f.push(id); store.set('favs', f); return wait({}); },
  async delFav(id) { store.set('favs', store.get('favs', []).filter((x) => x !== id)); return wait({}); },
  async order(visitId) {
    const c = store.get('cart', []); if (!c.length) throw new Error('장바구니가 비었습니다.');
    const o = store.get('orders', []);
    const v = store.get('visits', VISITS).find((x) => x.id === visitId);
    o.unshift({ no: 'A' + String(o.length + 1).padStart(4, '0'), at: new Date().toLocaleString('ko-KR'), items: c, visit: v || null, total: c.reduce((s, x) => s + x.unitPrice * x.qty, 0) });
    store.set('orders', o); store.set('cart', []); return wait({ orderNo: o[0].no });
  },
  orders: async () => wait(store.get('orders', [])),
  async visits(q) { const v = store.get('visits', VISITS); return wait(q ? v.filter((x) => (x.company + x.visitor + x.manager).includes(q)) : v); },
  async addVisit(v) { const a = store.get('visits', VISITS); a.unshift({ id: Date.now(), ...v }); store.set('visits', a); return wait({}); },
};
const VISITS = [
  { id: 1, manager: '김태호', company: '두산에너빌리티(주)', visitor: '박정호 선임연구원' },
  { id: 2, manager: '최광표', company: '두산에너빌리티(주)', visitor: '김준기' },
  { id: 3, manager: '안창근', company: 'LS산전', visitor: '박희연 매니저' },
  { id: 4, manager: '김선석', company: '유경테크', visitor: '이인영 사장' },
];
const api = CONFIG.MOCK ? mock : real;
