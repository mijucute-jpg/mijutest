const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const SHOW_PRICE = false; // true 로 바꾸면 화면에 금액을 다시 보여 준다
const won = (n) => (SHOW_PRICE && Number(n) ? Number(n).toLocaleString('ko-KR') + '원' : '');
const S = { admin: false, bf: null, fav: [], sel: new Set(), user: null, tab: 'menu', cat: '전체', menu: [], all: [], q: '', cart: [], orders: [], visitId: null, visitLabel: '' };
const byId = {}; let uid = 0, toastT;

/* 음료 색을 그대로 담은 컵 일러스트 (사진 없이도 메뉴가 구분된다) */
function cup(tone = '#4a2c20', iced = true) {
  const id = 'c' + (++uid);
  const body = "M14 24H66L60.5 89Q60 94 55 94H25Q20 94 19.5 89Z";
  const ice = iced ? "<rect x='28' y='42' width='13' height='13' rx='3' transform='rotate(-12 34 48)' fill='%23fff' opacity='.38'/><rect x='42' y='52' width='12' height='12' rx='3' transform='rotate(10 48 58)' fill='%23fff' opacity='.3'/>".replace(/%23/g, '#') : '';
  const top = iced ? "<rect x='45' y='2' width='5' height='24' rx='2.5' transform='rotate(8 47 14)' fill='" + tone + "'/>" : "<path d='M30 14q-4-5 0-9M40 14q-4-5 0-9M50 14q-4-5 0-9' fill='none' stroke='" + tone + "' stroke-width='2.4' stroke-linecap='round' opacity='.55'/>";
  return `<svg viewBox='0 0 80 100' aria-hidden='true'><defs><clipPath id='${id}'><path d='${body}'/></clipPath></defs>${top}<path d='${body}' fill='#fff' fill-opacity='.85' stroke='${tone}' stroke-opacity='.3' stroke-width='1.5'/><g clip-path='url(#${id})'><rect x='10' y='${iced ? 34 : 40}' width='60' height='64' fill='${tone}'/>${ice}</g><rect x='11' y='17' width='58' height='9' rx='4.5' fill='${tone}'/></svg>`;
}
const ICO = {
  menu: "<path d='M5 8h13v6a5 5 0 0 1-5 5h-3a5 5 0 0 1-5-5zM18 10h1.5a2.5 2.5 0 0 1 0 5H18M9 3v2M13 3v2'/>",
  search: "<circle cx='11' cy='11' r='6.5'/><path d='M16 16l4.5 4.5'/>",
  cart: "<path d='M5 8h14l-1 12H6zM9 8V7a3 3 0 0 1 6 0v1'/>",
  orders: "<path d='M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6'/>",
  plus: "<path d='M12 5v14M5 12h14'/>",
  fav: "<path d='M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z'/>",
};
const ico = (k) => `<svg viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round' aria-hidden='true'>${ICO[k]}</svg>`;
function toast(m) { const t = $('#toast'); t.textContent = m; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 1900); }
async function run(fn) { try { return await fn(); } catch (e) { toast(e.message || '처리하지 못했어요. 다시 시도해 주세요.'); } }
const cartCount = () => S.cart.reduce((s, x) => s + x.qty, 0);
const cartSum = () => S.cart.reduce((s, x) => s + x.unitPrice * x.qty, 0);

const heart = (id) => `<button class="fav" data-act="fav" data-id="${id}" aria-pressed="${S.fav.includes(id)}" aria-label="즐겨찾기">${ico('fav')}</button>`;
function items(list, selectable = false) {
  if (!list.length) return `<div class="empty"><b>찾는 메뉴가 없어요</b>다른 이름으로 검색해 보세요.</div>`;
  return `<div class="grid">${list.map((m) => { byId[m.id] = m; const on = selectable && S.sel.has(m.id); return `<div class="item${on ? ' sel' : ''}" style="--tone:${esc(m.tone || '#4a2c20')}"><button class="tile" data-act="opt" data-id="${m.id}" aria-label="${esc(m.name)} 옵션 선택">${cup(m.tone, m.iced)}</button>${selectable ? `<button class="selbox" data-act="fsel" data-id="${m.id}" aria-pressed="${on}" aria-label="${esc(m.name)} 선택">✓</button>` : m.popular ? '<span class="pop">인기</span>' : ''}${heart(m.id)}<button class="plus" data-act="quick" data-id="${m.id}" aria-label="${esc(m.name)} 바로 담기">${ico('plus')}</button><div class="nm">${esc(m.name)}</div>${SHOW_PRICE && m.price ? `<div class="pr">${won(m.price)}</div>` : ''}</div>`; }).join('')}</div>`;
}
function empty(t, d, btn) { return `<div class="empty"><b>${t}</b>${d}${btn ? `<br><button class="btn" data-act="tab" data-v="menu">${btn}</button>` : ''}</div>`; }

// 조찬커피: 장바구니 화면 맨 위의 작은 한 줄. 하루 한 잔, 버튼을 누르면 바로 주문한다. (서버 설정이 없으면 숨김)
function bfCard() {
  const b = S.bf; if (!b || !b.enabled) return '';
  const nm = (cd) => byId[cd]?.name || '';
  if (b.ordered) return `<section class="bf done"><b>조찬커피</b><span>오늘 주문했어요${nm(b.ordered.itemCd) ? ' · ' + esc(nm(b.ordered.itemCd)) : ''}</span></section>`;
  return `<section class="bf"><b>조찬커피</b><div class="bfbtns">${b.items.map((i) => `<button class="btn sub s" data-act="bf" data-id="${esc(i.itemCd)}" data-label="${esc(nm(i.itemCd) || i.label)}">${esc(nm(i.itemCd) || i.label)}</button>`).join('')}</div></section>`;
}
function viewMenu() {
  // 메인(전체)은 인기메뉴만, 분류를 누르면 그 분류의 전체 메뉴를 보여 준다
  const cats = [...new Set(S.all.map((m) => m.category).filter(Boolean))];
  const list = S.cat === '전체' || !cats.includes(S.cat) ? S.menu : S.all.filter((m) => m.category === S.cat);
  return `<div class="hello"><h1>${esc(S.user.name)}님,<br>오늘은 뭐 드실래요?</h1></div>
  ${cats.length ? `<div class="chips" role="group" aria-label="카테고리">${['전체', ...cats].map((c) => `<button class="chip" aria-pressed="${S.cat === c}" data-act="cat" data-v="${esc(c)}">${esc(c === '전체' ? '인기' : c)}</button>`).join('')}</div>` : ''}${items(list)}`;
}
const matches = () => (S.q ? S.menu.filter((m) => m.name.replace(/\s/g, '').includes(S.q.replace(/\s/g, ''))) : S.menu);
function viewSearch() {
  return `<div class="stick"><h2>메뉴 검색</h2><form class="search" data-form="search" role="search"><input name="q" value="${esc(S.q)}" placeholder="메뉴 이름을 입력하세요" aria-label="메뉴 검색" enterkeyhint="search" autocomplete="off"><button class="btn">검색</button></form></div><div id="results">${items(matches())}</div>`;
}
function viewFav() {
  const list = S.menu.filter((m) => S.fav.includes(m.id));
  if (!list.length) return `<div class="page"><h2>즐겨찾기</h2>${empty('아직 즐겨찾는 메뉴가 없어요', '메뉴의 하트를 누르면 여기에 모여요.', '메뉴 보러 가기')}</div>`;
  const n = list.filter((m) => S.sel.has(m.id)).length;
  return `<div class="page"><h2>즐겨찾기</h2></div><p class="note">담을 메뉴를 골라 한 번에 담을 수 있어요.</p>
  <div class="selbar"><button class="link" data-act="fselall">${n === list.length ? '전체 해제' : '전체 선택'}</button></div>${items(list, true)}
  <div class="page"><div class="bar"><button class="btn wide" data-act="fadd" ${n ? '' : 'disabled'}>${n ? `선택한 ${n}개 장바구니에 담기` : '담을 메뉴를 선택하세요'}</button></div></div>`;
}
function viewCart() {
  if (!S.cart.length) return `<div class="page"><h2>장바구니</h2>${bfCard()}${empty('장바구니가 비었어요', '마음에 드는 메뉴를 담아 보세요.', '메뉴 보러 가기')}</div>`;
  return `<div class="page"><h2>장바구니</h2>${bfCard()}<div class="panel">${S.cart.map((x) => { const m = byId[x.menuId] || {}; return `<div class="line" style="--tone:${esc(m.tone || '#4a2c20')}"><div class="dot">${cup(m.tone, m.iced)}</div><div class="tx"><b>${esc(x.name)}</b><small>${[esc(x.options.join(', ') || '기본'), won(x.unitPrice)].filter(Boolean).join(' · ')}</small><button class="link" data-act="del" data-id="${x.id}">삭제</button></div><div class="step"><button data-act="dec" data-id="${x.id}" aria-label="하나 빼기">−</button><span>${x.qty}</span><button data-act="inc" data-id="${x.id}" aria-label="하나 더하기">+</button></div></div>`; }).join('')}</div>
  <div class="visit"><div class="tx"><b>${S.visitId ? '방문록 연결됨' : '방문 손님이 있나요?'}</b><small>${S.visitId ? esc(S.visitLabel) : '방문록을 연결하면 주문에 함께 기록돼요.'}</small></div><button class="btn sub s" data-act="visits">${S.visitId ? '바꾸기' : '방문록 찾기'}</button></div>
  <div class="bar">${SHOW_PRICE ? `<div class="sum"><span>합계</span><span>${won(cartSum())}</span></div>` : ''}<button class="btn wide" data-act="order">${SHOW_PRICE ? won(cartSum()) + ' ' : ''}주문하기</button></div></div>`;
}
function viewOrders() {
  if (!S.orders.length) return `<div class="page"><h2>주문내역</h2>${empty('아직 주문한 내역이 없어요', '첫 주문을 해 보세요.', '메뉴 보러 가기')}</div>`;
  return `<div class="page"><h2>주문내역</h2>${S.orders.map((o) => `<article class="ord"><header><b>${esc(o.no)}</b><small>${esc(o.at)}</small></header><ul>${o.items.map((x) => `<li>${esc(x.name)}${x.options.length ? ' · ' + esc(x.options.join(', ')) : ''} × ${x.qty}</li>`).join('')}</ul>${o.visit ? `<small style="color:var(--muted)">방문: ${esc(o.visit.company)} ${esc(o.visit.visitor)}</small>` : ''}<footer><span class="status">접수됨</span>${SHOW_PRICE ? `<b>${won(o.total)}</b>` : ''}<button class="btn sub s" data-act="reorder" data-no="${esc(o.no)}">같은 메뉴 다시 담기</button></footer></article>`).join('')}</div>`;
}
function view() {
  if (!S.user) return `<div class="login"><div class="hd"><span class="mark">Tempus 1987</span><p>사내 카페 주문</p></div><form data-form="login"><label>사번<input name="id" autocomplete="username" inputmode="numeric" required></label><label>비밀번호<input name="pw" type="password" autocomplete="current-password" required></label><div class="err" id="lerr" role="alert"></div><button class="btn wide">로그인</button>${CONFIG.MOCK ? '<p class="hint">테스트 화면입니다. 비밀번호는 1234</p>' : ''}</form></div>`;
  const body = { menu: viewMenu, search: viewSearch, fav: viewFav, cart: viewCart, orders: viewOrders }[S.tab]();
  const n = cartCount();
  const tab = (k, t) => `<button data-act="tab" data-v="${k}" ${S.tab === k ? 'aria-current="page"' : ''}>${ico(k)}${t}${k === 'cart' && n ? `<span class="nb">${n}</span>` : ''}</button>`;
  const pill = n && S.tab !== 'cart' && S.tab !== 'fav' ? `<button class="cartpill" data-act="tab" data-v="cart"><span>장바구니 ${n}개 보기</span>${SHOW_PRICE ? `<span>${won(cartSum())}</span>` : ''}</button>` : '';
  return `<div class="app"><div class="top"><span class="mark">Tempus 1987</span><span>${S.admin ? '<a class="ghost" href="admin.html">관리자</a>' : ''}<button class="ghost" data-act="logout">로그아웃</button></span></div>${body}</div>${pill}<nav class="tabbar" aria-label="주요 메뉴">${tab('menu', '메뉴')}${tab('search', '검색')}${tab('fav', '즐겨찾기')}${tab('cart', '장바구니')}${tab('orders', '주문내역')}</nav>`;
}
// 관리자 링크 표시 여부: 로그인 직후와 화면을 처음 열 때 확인한다. (관리자가 아니거나 확인에 실패하면 링크를 숨긴다)
async function loadAdmin() { try { S.admin = !!(await api.adminCheck()).admin; } catch { S.admin = false; } }
function render() { const y = scrollY; $('#app').innerHTML = view(); scrollTo(0, y); }

async function load(tab) {
  S.tab = tab;
  S.all = await api.allMenu();
  const full = new Map(S.all.map((m) => [m.id, m]));
  if (tab === 'menu') S.menu = (await api.menu('', true)).map((m) => (full.has(m.id) ? { ...full.get(m.id), popular: true } : m));
  if (tab === 'search' || tab === 'fav') S.menu = S.all;
  if (tab === 'orders') S.orders = await api.orders();
  S.cart = await api.cart(); S.fav = await api.favs();
  if (tab === 'cart') { try { S.bf = await api.breakfast(); } catch { S.bf = null; } } // 조찬커피 상태를 못 읽어도 화면은 열린다
  [...S.all, ...S.menu].forEach((m) => (byId[m.id] = m));
  S.cart.forEach((x) => { if (!x.unitPrice && byId[x.menuId]) x.unitPrice = byId[x.menuId].price || 0; });
  render();
}
function modal(body, label) {
  closeModal();
  const m = document.createElement('div'); m.className = 'mask'; m.id = 'modal';
  m.innerHTML = `<div class="sheet" role="dialog" aria-modal="true" aria-label="${esc(label)}"><div class="grab"></div><div class="bd">${body}</div></div>`;
  m.addEventListener('click', (e) => { if (e.target === m) closeModal(); });
  document.body.appendChild(m); document.body.style.overflow = 'hidden'; return m;
}
function closeModal() { const had = $('#modal'); had?.remove(); document.body.style.overflow = ''; if (had && S.user && S.tab === 'fav') render(); }
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeModal(); });

async function optionSheet(id) {
  const menu = byId[id], groups = await api.options(id); let qty = 1;
  const m = modal(`<div class="hero" style="--tone:${esc(menu.tone || '#4a2c20')}">${heart(menu.id)}${cup(menu.tone, menu.iced)}</div><h3>${esc(menu.name)}</h3>${SHOW_PRICE ? `<p class="base">${won(menu.price)}</p>` : ''}
  <form data-form="opt">${groups.map((g, gi) => `<fieldset class="grp" style="border:0;padding:0;margin:0 0 16px"><legend style="padding:0"><h4>${esc(g.name)}${g.type === 'check' ? ' (여러 개 선택)' : ''}</h4></legend><div class="opts">${g.items.map((it, ii) => `<label><input type="${g.type === 'check' ? 'checkbox' : 'radio'}" name="g${gi}" value="${ii}" ${g.type !== 'check' && ii === 0 ? 'checked' : ''}><span>${esc(it.label)}${SHOW_PRICE && it.price ? `<small>+${won(it.price)}</small>` : ''}</span></label>`).join('')}</div></fieldset>`).join('')}
  <div class="qrow"><span>수량</span><div class="step"><button type="button" data-q="-1" aria-label="하나 빼기">−</button><span id="qv">1</span><button type="button" data-q="1" aria-label="하나 더하기">+</button></div></div>
  <button class="btn wide" id="cta"></button></form>`, menu.name);
  const form = $('form', m);
  const calc = () => { const f = new FormData(form); let unit = menu.price; const labels = [];
    groups.forEach((g, gi) => f.getAll('g' + gi).forEach((v) => { const it = g.items[+v]; unit += it.price; if (g.type === 'check' || +v) labels.push(it.label); }));
    $('#qv', m).textContent = qty; $('#cta', m).textContent = `${SHOW_PRICE ? won(unit * qty) + ' ' : ''}담기`; return { unit, labels }; };
  form.addEventListener('input', calc);
  form.addEventListener('click', (e) => { const b = e.target.closest('[data-q]'); if (b) { qty = Math.max(1, Math.min(20, qty + +b.dataset.q)); calc(); } });
  form.addEventListener('submit', (e) => { e.preventDefault(); const { unit, labels } = calc();
    run(async () => { await api.addCart({ menuId: menu.id, name: menu.name, options: labels, qty, unitPrice: unit }); closeModal(); toast('장바구니에 담았어요'); await load(S.tab); }); });
  calc();
}
async function visitSheet(q = '') {
  const list = await api.visits(q);
  const m = modal(`<h3 style="margin:10px 0 12px">방문록</h3><form class="search" data-form="vsearch"><input name="q" value="${esc(q)}" placeholder="담당자·업체·방문자" aria-label="방문록 검색"><button class="btn">검색</button></form>
  <div class="vlist">${list.map((v) => `<button class="vrow" data-act="pick" data-id="${v.id}" data-label="${esc(v.company + ' ' + v.visitor)}"><b>${esc(v.company)} · ${esc(v.visitor)}</b><small>담당 ${esc(v.manager)}</small></button>`).join('') || '<div class="empty"><b>검색 결과가 없어요</b>아래에서 새로 등록할 수 있어요.</div>'}</div>
  <details><summary>방문록 새로 등록</summary><form data-form="vadd"><input name="manager" placeholder="담당자" required aria-label="담당자"><input name="company" placeholder="방문업체명" required aria-label="방문업체명"><input name="visitor" placeholder="방문자" required aria-label="방문자"><button class="btn">등록하기</button></form></details>`, '방문록');
  $('[data-form=vsearch]', m).addEventListener('submit', (e) => { e.preventDefault(); visitSheet(new FormData(e.target).get('q')); });
  $('[data-form=vadd]', m).addEventListener('submit', (e) => { e.preventDefault(); const f = Object.fromEntries(new FormData(e.target)); run(async () => { await api.addVisit(f); toast('방문록을 등록했어요'); visitSheet(); }); });
}

document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-act]'); if (!el) return;
  const a = el.dataset.act, sid = el.dataset.id, id = +sid;
  run(async () => {
    if (a === 'tab') { scrollTo(0, 0); if (el.dataset.v !== 'fav') S.sel.clear(); await load(el.dataset.v); }
    else if (a === 'cat') { S.cat = el.dataset.v; render(); }
    else if (a === 'logout') { await api.logout(); S.user = null; S.admin = false; S.cart = []; render(); }
    else if (a === 'fav') { const on = S.fav.includes(sid); if (on) await api.delFav(sid); else await api.addFav(sid); S.fav = on ? S.fav.filter((x) => x !== sid) : [...S.fav, sid]; if (on) S.sel.delete(sid); document.querySelectorAll(`[data-act=fav][data-id="${sid}"]`).forEach((b) => b.setAttribute('aria-pressed', String(!on))); toast(on ? '즐겨찾기에서 뺐어요' : '즐겨찾기에 담았어요'); if (S.tab === 'fav' && !$('#modal')) render(); }
    else if (a === 'fsel') { if (S.sel.has(sid)) S.sel.delete(sid); else S.sel.add(sid); render(); }
    else if (a === 'fselall') { const ids = S.menu.filter((m) => S.fav.includes(m.id)).map((m) => m.id); if (ids.every((x) => S.sel.has(x))) S.sel.clear(); else ids.forEach((x) => S.sel.add(x)); render(); }
    else if (a === 'fadd') {
      const picks = S.menu.filter((m) => S.fav.includes(m.id) && S.sel.has(m.id)); let ok = 0;
      for (const m of picks) { try { await api.addCart({ menuId: m.id, name: m.name, options: [], qty: 1, unitPrice: m.price }); S.sel.delete(m.id); ok++; } catch {} }
      toast(ok === picks.length ? ok + '개를 장바구니에 담았어요' : ok + '개 담고 ' + (picks.length - ok) + '개는 담지 못했어요'); await load('fav');
    }
    else if (a === 'reorder') {
      const o = S.orders.find((x) => String(x.no) === el.dataset.no); if (!o) return;
      const r = await api.reorder(o.items);
      if (!r.added) { toast('담을 수 있는 메뉴가 없어요'); return; }
      toast(r.skipped.length ? r.added + '개 담았어요. ' + r.skipped.length + '개는 지금 판매하지 않아 제외했어요' : '장바구니에 담았어요. 확인 후 주문해 주세요'); scrollTo(0, 0); await load('cart');
    }
    else if (a === 'bf') {
      if (!confirm(`조찬커피로 ${el.dataset.label} 1잔을 주문합니다.\n주문 후에는 취소할 수 없어요.\n주문하시겠습니까?`)) return;
      const r = await api.orderBreakfast(sid); toast('조찬커피를 주문했어요 (' + r.orderNo + ')'); await load('cart');
    }
    else if (a === 'opt') await optionSheet(sid);
    else if (a === 'quick') { const m = byId[sid]; await api.addCart({ menuId: m.id, name: m.name, options: [], qty: 1, unitPrice: m.price }); toast(m.name + ' 담았어요'); await load(S.tab); }
    else if (a === 'inc' || a === 'dec') { const c = S.cart.find((x) => String(x.id) === sid); const q = c.qty + (a === 'inc' ? 1 : -1); if (q > 20) return; if (q < 1) await api.delCart(sid); else await api.setQty(sid, q); await load('cart'); }
    else if (a === 'del') { await api.delCart(sid); await load('cart'); }
    else if (a === 'visits') await visitSheet();
    else if (a === 'pick') { S.visitId = sid; S.visitLabel = el.dataset.label; closeModal(); render(); }
    else if (a === 'order') { if (!CONFIG.MOCK && !confirm('주문 즉시 결제됩니다.\n주문하시겠습니까?')) return; const r = await api.order(S.visitId); S.visitId = null; S.visitLabel = ''; toast('주문했어요 (' + r.orderNo + ')'); await load('orders'); }
  });
});
document.addEventListener('submit', async (e) => {
  const f = e.target.dataset.form; if (f !== 'login' && f !== 'search') return;
  e.preventDefault(); const d = Object.fromEntries(new FormData(e.target));
  if (f === 'search') { S.q = d.q.trim(); $('#results').innerHTML = items(matches()); document.activeElement?.blur(); return; }
  try { const r = await api.login(d.id.trim(), d.pw); S.user = r.user; S.tab = 'menu'; await loadAdmin(); await load('menu'); } catch (er) { $('#lerr').textContent = er.message; }
});
document.addEventListener('input', (e) => { if (e.target.name === 'q' && e.target.form?.dataset.form === 'search') { S.q = e.target.value.trim(); $('#results').innerHTML = items(matches()); } });
function showError(er) {
  $('#app').innerHTML = `<div class="login"><div class="hd"><span class="mark">Tempus 1987</span><p>사내 카페 주문</p></div><div class="err" role="alert">${esc(er.message || '화면을 불러오지 못했습니다.')}</div><button class="btn wide" data-act="logout">로그아웃</button></div>`;
}
(async () => {
  try { S.user = (await api.me()).user; } catch {}
  if (!S.user) { render(); return; }
  await loadAdmin();
  try { await load('menu'); } catch (er) { showError(er); }
})();
