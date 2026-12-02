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
  // 인기메뉴(첫 화면) CAFE401701AP_R10 (없으면 기존 CAFE401101AP_R10), 전체메뉴(검색) CAFE401201AP_R10. 1열=코드, 2열=이름
  async menu(q, popular) {
    let r;
    if (popular) {
      // 첫 화면: 최근 90일 판매순 상위 12개(새 프로시저, sql/04_popular_menu.sql). 아직 만들기 전이면 기존 인기메뉴를 쓴다.
      try { r = await real.req('POST', '/sp/CAFE401701AP_R10', []); }
      catch { r = await real.req('POST', '/sp/CAFE401101AP_R10', []); }
    } else {
      r = await real.req('POST', '/sp/CAFE401201AP_R10', []);
    }
    const list = r.rows.map((row) => {
      const v = Object.values(row);
      return { id: String(v[0] ?? '').trim(), name: String(v[1] ?? '').trim(), price: 0, popular: !!popular, category: categoryOf(String(v[1] ?? '').trim()), tone: '#4a2c20', iced: /아이스|ice/i.test(String(v[1] ?? '')) };
    });
    // 이름이 '└' 로 시작하는 행은 옵션용 항목이라 메뉴로 보여 주지 않는다 (기존 화면에서도 보이지 않던 행)
    const menus = list.filter((m) => m.id && !m.name.startsWith('└'));
    return q ? menus.filter((m) => m.name.includes(q)) : menus;
  },
  // 전체 메뉴(분류·단가 포함): 새 프로시저 CAFE401801AP_R10 (sql/05_menu_all.sql). 아직 만들기 전이면 기존 전체메뉴로 대체한다.
  async allMenu() {
    try {
      const r = await real.req('POST', '/sp/CAFE401801AP_R10', []);
      return r.rows.map((row) => ({
        id: String(row.item_cd ?? '').trim(), name: String(row.item_nm ?? '').trim(),
        price: Number(row.uprice) || 0, category: groupName(String(row.item_group ?? '').trim()) || '기타',
        popular: false, tone: '#4a2c20', iced: /아이스|ice/i.test(String(row.item_nm ?? '')),
      })).filter((m) => m.id && !m.name.startsWith('└'));
    } catch {
      return real.menu('', false);
    }
  },
  // ---- 장바구니: 기존 프로시저를 그대로 사용한다 (사번은 서버가 로그인한 사용자로 채운다) ----
  //  조회 CAFE401301AP_R10, 담기 CAFE401101AP_A10, 수량변경 CAFE401301AP_U10, 삭제 CAFE401301AP_D10
  async cart() {
    const r = await real.req('POST', '/sp/CAFE401301AP_R10', ['']);
    return r.rows.map((row) => {
      const g = (k) => String(row[k] ?? '').trim();
      const raw = [1, 2, 3, 4, 5].map((n) => g('opt' + n) || '0');
      return {
        id: [g('item_cd'), ...raw].join('|'), // 메뉴코드|옵션1~5 로 한 줄을 구분한다
        menuId: g('item_cd'), name: g('item_nm'), qty: Number(g('qty')) || 1, unitPrice: 0,
        options: [1, 2, 3, 4, 5].map((n) => g('opt_cdnm' + n)).filter((x) => x && x !== '0'),
      };
    });
  },
  async addCart(it) {
    const flags = OPTION_NAMES.map((n) => (it.options.includes(n) ? '1' : '0'));
    const r = await real.req('POST', '/sp/CAFE401101AP_A10', ['', String(it.menuId), ...flags, '0']);
    real.check(r);
  },
  async setQty(id, qty) {
    const [item, ...o] = id.split('|');
    real.check(await real.req('POST', '/sp/CAFE401301AP_U10', ['', item, ...o, String(qty)]));
  },
  async delCart(id) {
    const [item, ...o] = id.split('|');
    real.check(await real.req('POST', '/sp/CAFE401301AP_D10', ['', item, ...o]));
  },
  // 프로시저 결과의 첫 행: 1열=오류번호(0 이면 성공), 2열=메시지
  check(r) {
    const v = Object.values(r.rows[0] ?? {});
    if (!v.length || Number(v[0]) !== 0) throw new Error(String(v[1] ?? '처리하지 못했습니다.'));
    return v;
  },
  options: async () => OPTIONS_REAL,
  // 즐겨찾기(새로 만든 프로시저, sql/02_favorites.sql): 조회 CAFE401601AP_R10, 등록 A10, 삭제 D10
  async favs() {
    const r = await real.req('POST', '/sp/CAFE401601AP_R10', ['']);
    return r.rows.map((row) => String(Object.values(row)[0] ?? '').trim()).filter(Boolean);
  },
  async addFav(id) { real.check(await real.req('POST', '/sp/CAFE401601AP_A10', ['', String(id)])); },
  async delFav(id) { real.check(await real.req('POST', '/sp/CAFE401601AP_D10', ['', String(id)])); },
  // 주문: 주문번호 발급(CAFE401301AP_C10) 후 장바구니 각 줄을 CAFE401301AP_A10 으로 저장한다
  async order(visitId) {
    const lines = await real.cart();
    if (!lines.length) throw new Error('장바구니가 비었습니다.');
    const head = real.check(await real.req('POST', '/sp/CAFE401301AP_C10', ['', String(visitId || '0')]));
    const billNo = String(head[2] ?? '').trim();
    if (!billNo) throw new Error('주문번호를 받지 못했습니다.');
    for (const l of lines) {
      const [item, ...o] = l.id.split('|');
      real.check(await real.req('POST', '/sp/CAFE401301AP_A10', [billNo, item, ...o, String(l.qty)])); // 파라미터: 주문번호, 메뉴코드, 옵션1~5, 수량
    }
    return { orderNo: billNo };
  },
  // 주문내역: 새로 만든 조회 프로시저 CAFE401501AP_R10 (sql/03_order_history.sql). 한 줄이 주문 상세 1건이라 주문번호로 묶는다.
  async orders() {
    const r = await real.req('POST', '/sp/CAFE401501AP_R10', ['']);
    const byBill = new Map();
    for (const row of r.rows) {
      const g = (k) => String(row[k] ?? '').trim();
      const no = g('bill_no');
      if (!byBill.has(no)) byBill.set(no, { no, at: fmtDt(row.bill_reg_dt) || g('bill_dt'), items: [], total: Number(row.bill_amt) || 0, visit: null });
      byBill.get(no).items.push({
        name: g('item_nm') || g('item_cd'), qty: Number(row.qty) || 1,
        options: OPTION_NAMES.filter((_, i) => g('opt' + (i + 1)) === '1'),
      });
    }
    return [...byBill.values()];
  },
  // 방문록: CAFE401301AP_R20 (visit_sq, visit_dt, visit_obj, visit_nm, emp_kname, vend_nm, cnt, cafe_cnt)
  async visits(q) {
    const r = await real.req('POST', '/sp/CAFE401301AP_R20', []);
    const list = r.rows.map((row) => ({
      id: String(row.visit_sq ?? '').trim(), manager: String(row.emp_kname ?? '').trim(),
      company: String(row.vend_nm ?? '').trim(), visitor: String(row.visit_nm ?? '').trim(),
    }));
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
