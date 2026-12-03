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
  // 메뉴: 첫 화면은 인기메뉴, 검색/분류는 전체 메뉴. 프로시저 이름은 서버에만 있다.
  async menu(q, popular) {
    const r = await real.req('GET', popular ? '/menu/popular' : '/menu');
    const list = r.items.map((m) => ({
      id: m.id, name: m.name, price: Number(m.price) || 0, popular: !!popular,
      category: categoryOf(m.name), tone: '#4a2c20', iced: /아이스|ice/i.test(m.name),
    }));
    return q ? list.filter((m) => m.name.includes(q)) : list;
  },
  // 전체 메뉴(분류, 단가 포함)
  async allMenu() {
    const r = await real.req('GET', '/menu');
    return r.items.map((m) => ({
      id: m.id, name: m.name, price: Number(m.price) || 0,
      category: groupName(m.group) || categoryOf(m.name) || '기타',
      popular: false, tone: '#4a2c20', iced: /아이스|ice/i.test(m.name),
    }));
  },
  // ---- 장바구니 (사번은 서버가 로그인한 사용자로 채운다) ----
  async cart() {
    const r = await real.req('GET', '/cart');
    return r.items.map((it) => ({
      id: [it.item, ...it.opts].join('|'), // 메뉴코드|옵션1~5 로 한 줄을 구분한다
      menuId: it.item, name: it.name, qty: Number(it.qty) || 1, unitPrice: 0,
      options: it.optNames.filter((x) => x && x !== '0'),
    }));
  },
  async addCart(it) {
    await real.req('POST', '/cart', { menuId: String(it.menuId), options: OPTION_NAMES.map((n) => it.options.includes(n)) });
  },
  async setQty(id, qty) {
    const [item, ...opts] = id.split('|');
    await real.req('POST', '/cart/qty', { item, opts, qty });
  },
  async delCart(id) {
    const [item, ...opts] = id.split('|');
    await real.req('POST', '/cart/remove', { item, opts });
  },
  options: async () => OPTIONS_REAL,
  // 즐겨찾기
  async favs() { return (await real.req('GET', '/favs')).items; },
  async addFav(id) { await real.req('POST', '/favs', { itemCd: String(id) }); },
  async delFav(id) { await real.req('POST', '/favs/remove', { itemCd: String(id) }); },
  // 주문: 장바구니 확인, 주문번호 발급, 줄별 저장을 서버가 한 번에 처리한다
  async order(visitId) {
    return real.req('POST', '/order', { visitId: String(visitId || '0') });
  },
  // 주문내역: 한 줄이 주문 상세 1건이라 주문번호로 묶는다.
  async orders() {
    const r = await real.req('GET', '/orders');
    const byBill = new Map();
    for (const row of r.items) {
      const no = row.billNo;
      if (!byBill.has(no)) byBill.set(no, { no, at: fmtDt(row.billRegDt) || row.billDt, items: [], total: Number(row.billAmt) || 0, visit: null });
      byBill.get(no).items.push({
        menuId: row.itemCd, name: row.itemNm || row.itemCd, qty: Number(row.qty) || 1,
        options: OPTION_NAMES.filter((_, i) => row.opts[i] === '1'),
      });
    }
    return [...byBill.values()];
  },
  // 조찬커피: 하루 1잔. 메뉴 코드와 중복 확인은 서버(DB)가 정한다.
  async breakfast() { return real.req('GET', '/breakfast'); },
  async orderBreakfast(itemCd) { return real.req('POST', '/breakfast', { itemCd: String(itemCd) }); },
  // ---- 관리자: 조찬커피 대리 주문 (관리자 사번은 서버 설정에 있다) ----
  async adminCheck() { return real.req('GET', '/admin/check'); },
  async adminRoster() { return real.req('GET', '/admin/breakfast'); },
  async adminSearch(q) { return real.req('GET', '/admin/breakfast/search?q=' + encodeURIComponent(q)); },
  async adminAdd(empNo) { return real.req('POST', '/admin/breakfast/roster', { empNo: String(empNo) }); },
  async adminOrder(empNo, itemCd) { return real.req('POST', '/admin/breakfast/order', { empNo: String(empNo), itemCd: String(itemCd) }); },
  // 지난 주문을 그대로 장바구니에 다시 담는다. (주문은 장바구니 확인 후 직접 한다)
  // 담기 프로시저는 1개씩만 담으므로, 담은 뒤 장바구니를 다시 읽어 수량을 맞춘다.
  async reorder(items) {
    const same = (l, it) => { const p = l.id.split('|'); return p[0] === String(it.menuId) && OPTION_NAMES.every((n, i) => (p[i + 1] === '1') === it.options.includes(n)); };
    let added = 0; const skipped = [];
    for (const it of items) {
      const before = (await real.cart()).find((l) => same(l, it))?.qty || 0;
      try { await real.addCart(it); } catch { skipped.push(it.name); continue; }
      const line = (await real.cart()).find((l) => same(l, it));
      const want = Math.min(20, before + it.qty);
      if (line && line.qty !== want) await real.setQty(line.id, want);
      added++;
    }
    return { added, skipped };
  },
  // 방문록 조회
  async visits(q) {
    const list = (await real.req('GET', '/visits')).items;
    return q ? list.filter((v) => (v.company + v.visitor + v.manager).includes(q)) : list;
  },
  async addVisit() { throw new Error('방문록 등록은 아직 연결되지 않았습니다.'); },
};

/* ---- 서버 없이 화면을 확인하기 위한 가짜 데이터 ---- */
const MENUS = [
  ['아이스아메리카노(L)', 2500, 1, '커피', '#4a2c20', 1], ['아메리카노S', 1500, 1, '커피', '#4a2c20', 0], ['아이스아메리카노(R)', 2000, 1, '커피', '#4a2c20', 1],
  ['아이스라떼', 3000, 1, '라떼', '#b98b66', 1], ['카페라떼', 3000, 1, '라떼', '#b98b66', 0], ['자몽에이드', 3500, 1, '에이드·티', '#f08a7b', 1],
  ['아메리카노L', 2000, 1, '커피', '#4a2c20', 0], ['아이스바닐라라떼', 3500, 1, '라떼', '#d6b48a', 1], ['유자차', 3000, 1, '에이드·티', '#e8b83d', 0],
  ['카푸치노', 3000, 0, '라떼', '#a9744f', 0], ['녹차라떼', 3500, 0, '라떼', '#8fae6b', 1], ['딸기스무디', 4000, 0, '스무디', '#e9677f', 1],
].map((m, i) => ({ id: String(i + 1), name: m[0], price: m[1], popular: !!m[2], category: m[3], tone: m[4], iced: !!m[5] }));
const fmtDt = (v) => { const d = v ? new Date(v) : null; return d && !isNaN(d) ? d.toLocaleString('ko-KR', { dateStyle: 'medium', timeStyle: 'short' }) : ''; };
// 분류 코드(ITEM_GROUP) → 한글 이름. 목록에 없는 코드는 코드 그대로 보여 준다.
const GROUP_NAMES = { // 공통코드 AC97
  A001: '에이드', B001: '디카페인', C001: '커피메뉴', D001: '디저트',
  J001: '병음료', L001: '기타라떼음료', S001: '스무디', T001: '티',
};
const groupName = (g) => GROUP_NAMES[g] || g;
// 메뉴 이름으로 분류한다. (DB 에 분류 컬럼이 없어서 임시로 사용. 분류 컬럼을 알게 되면 그 값으로 바꾼다.)
const categoryOf = (n) =>
  /스무디|프라페|쉐이크|요거트/.test(n) ? '스무디'
  : /라떼|카푸치노|마끼아또|마키아또|모카|플랫화이트|카페오레/.test(n) ? '라떼'
  : /에이드|티|차|주스|청|레몬|자몽|유자|캐모마일|페퍼민트/.test(n) ? '에이드·티'
  : /아메리카노|커피|에스프레소|콜드브루|드립|샷/.test(n) ? '커피'
  : '';
const OPTION_NAMES = ['샷추가', '시럽추가', '휘핑추가', '사이즈업']; // 기존 화면의 옵션1~4 (옵션5는 사용 안 함)
const OPTIONS_REAL = [{ name: '옵션', type: 'check', items: OPTION_NAMES.map((label) => ({ label, price: 0 })) }];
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
  allMenu: async () => wait(MENUS),
  async menu(q, popular) { const l = popular ? MENUS.filter((m) => m.popular) : MENUS; return wait(q ? l.filter((m) => m.name.includes(q)) : l); },
  options: async () => wait(OPTIONS),
  cart: async () => wait(store.get('cart', [])),
  async addCart(it) {
    const c = store.get('cart', []);
    const key = it.menuId + '|' + it.options.join(',');
    const f = c.find((x) => x.menuId + '|' + x.options.join(',') === key);
    if (f) f.qty += it.qty; else c.push({ ...it, id: String(Date.now() + Math.floor(Math.random() * 999)) });
    store.set('cart', c); return wait({});
  },
  async setQty(id, qty) { const c = store.get('cart', []); const f = c.find((x) => String(x.id) === String(id)); if (f) f.qty = qty; store.set('cart', c); return wait({}); },
  async delCart(id) { store.set('cart', store.get('cart', []).filter((x) => String(x.id) !== String(id))); return wait({}); },
  favs: async () => wait(store.get('favs', [])),
  async addFav(id) { const f = store.get('favs', []); if (!f.includes(id)) f.push(id); store.set('favs', f); return wait({}); },
  async delFav(id) { store.set('favs', store.get('favs', []).filter((x) => x !== id)); return wait({}); },
  async order(visitId) {
    const c = store.get('cart', []); if (!c.length) throw new Error('장바구니가 비었습니다.');
    const o = store.get('orders', []);
    const v = store.get('visits', VISITS).find((x) => String(x.id) === String(visitId));
    o.unshift({ no: 'A' + String(o.length + 1).padStart(4, '0'), at: new Date().toLocaleString('ko-KR'), items: c, visit: v || null, total: c.reduce((s, x) => s + x.unitPrice * x.qty, 0) });
    store.set('orders', o); store.set('cart', []); return wait({ orderNo: o[0].no });
  },
  orders: async () => wait(store.get('orders', [])),
  async breakfast() {
    const done = store.get('bf', null), today = new Date().toDateString();
    return wait({ enabled: true, items: [{ label: '아이스', itemCd: '1' }, { label: '따뜻한', itemCd: '2' }], ordered: done && done.day === today ? { itemCd: done.itemCd, billNo: done.no } : null });
  },
  async orderBreakfast(itemCd) {
    const today = new Date().toDateString(), done = store.get('bf', null);
    if (done && done.day === today) throw new Error('오늘은 이미 조찬커피를 주문하셨습니다.');
    const m = MENUS.find((x) => x.id === String(itemCd)), o = store.get('orders', []);
    const no = 'A' + String(o.length + 1).padStart(4, '0');
    o.unshift({ no, at: new Date().toLocaleString('ko-KR'), items: [{ menuId: m.id, name: m.name, qty: 1, options: [], unitPrice: 0 }], visit: null, total: 0 });
    store.set('orders', o); store.set('bf', { day: today, itemCd: String(itemCd), no });
    return wait({ orderNo: no });
  },
  // ---- 관리자 (샘플 데이터) ----
  async adminCheck() { return wait({ admin: true }); },
  async adminRoster() {
    const ids = store.get('adm_roster', ['1', '2', '3', '4', '5', '6']), done = store.get('adm_done', { 3: '77' });
    return wait({
      items: [{ label: '아이스아메리카노(R)', itemCd: '77' }, { label: '아메리카노S', itemCd: '58' }],
      people: ids.map((id) => EMPS.find((e) => e.empNo === id)).filter(Boolean).map((e) => ({ ...e, itemCd: done[e.empNo] || '', ordered: !!done[e.empNo] })),
    });
  },
  async adminSearch(q) {
    const ids = store.get('adm_roster', ['1', '2', '3', '4', '5', '6']);
    return wait({ people: EMPS.filter((e) => !ids.includes(e.empNo) && (e.name.includes(q) || e.dept.includes(q))) });
  },
  async adminAdd(empNo) { const ids = store.get('adm_roster', ['1', '2', '3', '4', '5', '6']); if (!ids.includes(empNo)) ids.push(empNo); store.set('adm_roster', ids); return wait({}); },
  async adminOrder(empNo, itemCd) {
    const done = store.get('adm_done', { 3: '77' });
    if (done[empNo]) throw new Error('오늘은 이미 조찬커피를 주문하셨습니다.');
    done[empNo] = String(itemCd); store.set('adm_done', done); return wait({ orderNo: 'A' + Date.now().toString().slice(-4) });
  },
  async reorder(items) { for (const it of items) await mock.addCart({ menuId: it.menuId, name: it.name, options: it.options, qty: it.qty, unitPrice: it.unitPrice || 0 }); return { added: items.length, skipped: [] }; },
  async visits(q) { const v = store.get('visits', VISITS); return wait(q ? v.filter((x) => (x.company + x.visitor + x.manager).includes(q)) : v); },
  async addVisit(v) { const a = store.get('visits', VISITS); a.unshift({ id: Date.now(), ...v }); store.set('visits', a); return wait({}); },
};
const EMPS = [
  { empNo: '1', name: '김도현', dept: '영업팀' }, { empNo: '2', name: '박서연', dept: '생산관리' }, { empNo: '3', name: '이준호', dept: '품질팀' },
  { empNo: '4', name: '최유진', dept: '구매팀' }, { empNo: '5', name: '정하늘', dept: '개발팀' }, { empNo: '6', name: '강민서', dept: '총무팀' },
  { empNo: '7', name: '문지호', dept: '인사팀' }, { empNo: '8', name: '배수아', dept: '영업팀' }, { empNo: '9', name: '신동현', dept: '개발팀' },
];
const VISITS = [
  { id: 1, manager: '김태호', company: '두산에너빌리티(주)', visitor: '박정호 선임연구원' },
  { id: 2, manager: '최광표', company: '두산에너빌리티(주)', visitor: '김준기' },
  { id: 3, manager: '안창근', company: 'LS산전', visitor: '박희연 매니저' },
  { id: 4, manager: '김선석', company: '유경테크', visitor: '이인영 사장' },
];
const api = CONFIG.MOCK ? mock : real;
