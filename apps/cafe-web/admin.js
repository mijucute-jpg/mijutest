/* 관리자 화면: 조찬커피 대리 주문. 이름을 누르면 메뉴 버튼이 나오고, 메뉴를 누르면 바로 주문된다. */
const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const A = { items: [], people: [], q: '', open: null, adding: false, found: [], aq: '', busy: false };
let toastT, searchT, searchSeq = 0;

function toast(m) { const t = $('#toast'); t.textContent = m; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 2600); }
async function run(fn) { try { return await fn(); } catch (e) { toast(e.message || '처리하지 못했어요. 다시 시도해 주세요.'); } }
const menuName = (cd) => A.items.find((i) => i.itemCd === cd)?.label || '';

function shell(body) {
  return `<div class="app ad"><div class="top"><span><span class="mark">Tempus 1987</span><span class="adchip">관리자</span></span><a class="ghost" href="./">카페로</a></div>${body}</div>`;
}
function message(title, text) { $('#app').innerHTML = shell(`<div class="empty"><b>${esc(title)}</b>${esc(text)}</div>`); }

function frame() {
  $('#app').innerHTML = shell(`
  <div class="hello"><h1>조찬커피 대리 주문</h1><p>이름을 누르면 메뉴 버튼이 나오고, 메뉴를 누르면 바로 주문돼요. 한 사람당 하루 한 잔이고, 주문 후에는 취소할 수 없어요.</p></div>
  <section class="adcard">
    <div class="adhead"><h2>참석자 명단</h2><span id="adcnt"></span></div>
    <input id="adq" type="search" aria-label="명단에서 찾기" placeholder="명단에서 이름이나 부서로 찾기" autocomplete="off">
    <div class="adtools"><button class="btn sub s" id="adtoggle" data-act="toggle" aria-expanded="false">+ 다른 사람 추가</button></div>
    <div id="adpanel" class="adpanel" hidden>
      <b>명단에 추가할 사람 찾기</b>
      <p>전 직원에서 찾아 조찬 참석자 명단에 추가해요. 한 번 추가하면 다음에도 명단에 남아요.</p>
      <input id="adaq" type="search" aria-label="전 직원 검색" placeholder="이름이나 부서로 검색" autocomplete="off">
      <div id="adfound"></div>
    </div>
    <div id="adgrid" class="adgrid"></div>
  </section>`);
}

function paintGrid() {
  const q = A.q.trim();
  const list = A.people.filter((p) => !q || p.name.includes(q) || p.dept.includes(q));
  $('#adcnt').textContent = '오늘 ' + A.people.filter((p) => p.ordered).length + '명 주문 완료';
  if (!A.people.length) { $('#adgrid').innerHTML = `<div class="empty"><b>명단이 비어 있어요</b>위의 다른 사람 추가로 참석자를 넣어 주세요.</div>`; return; }
  if (!list.length) { $('#adgrid').innerHTML = `<div class="empty"><b>찾는 사람이 없어요</b>다른 이름이나 부서로 찾아보세요.</div>`; return; }
  $('#adgrid').innerHTML = list.map((p) => {
    const open = A.open === p.empNo;
    const state = p.ordered ? '✓ ' + esc(menuName(p.itemCd) || '주문 완료') : open ? '메뉴를 고르세요' : '';
    const menus = open ? `<div class="admenus">${A.items.map((m) => `<button class="btn sub s" data-act="menu" data-emp="${esc(p.empNo)}" data-item="${esc(m.itemCd)}">${esc(m.label)}</button>`).join('')}</div>` : '';
    return `<div class="adperson${p.ordered ? ' done' : ''}${open ? ' open' : ''}" ${p.ordered ? '' : `data-act="pick" data-emp="${esc(p.empNo)}"`}><button data-act="open" data-emp="${esc(p.empNo)}" aria-expanded="${open}" ${p.ordered ? 'disabled' : ''}><b>${esc(p.name)}</b><span>${esc(p.dept)}</span></button><em>${state}</em>${menus}</div>`;
  }).join('');
}

function paintFound() {
  const box = $('#adfound');
  if (!A.aq.trim()) { box.innerHTML = ''; return; }
  if (!A.found.length) { box.innerHTML = `<div class="adnone">검색 결과가 없어요. 다른 이름이나 부서로 검색해 보세요.</div>`; return; }
  box.innerHTML = A.found.map((p) => `<div class="adfound"><span><b>${esc(p.name)}</b> <small>${esc(p.dept)}</small></span><button class="btn s" data-act="add" data-emp="${esc(p.empNo)}">명단에 추가</button></div>`).join('');
}

async function reload() { const r = await api.adminRoster(); A.items = r.items; A.people = r.people; paintGrid(); }

document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-act]'); if (!el || A.busy) return;
  const act = el.dataset.act, emp = el.dataset.emp;
  if (act === 'toggle') {
    A.adding = !A.adding; $('#adpanel').hidden = !A.adding; el.setAttribute('aria-expanded', A.adding); el.textContent = A.adding ? '닫기' : '+ 다른 사람 추가';
    if (A.adding) $('#adaq').focus();
  } else if (act === 'open') { A.open = A.open === emp ? null : emp; paintGrid(); } // 이름 버튼: 열기/닫기
  else if (act === 'pick') { if (A.open !== emp) { A.open = emp; paintGrid(); } } // 카드의 다른 부분: 열기
  else if (act === 'menu') {
    const p = A.people.find((x) => x.empNo === emp); if (!p) return;
    A.busy = true;
    run(async () => {
      try { await api.adminOrder(emp, el.dataset.item); }
      catch (er) { try { await reload(); } catch {} throw er; } // 이미 주문된 경우 등: 최신 상태로 다시 그린 뒤 오류를 보여 준다
      toast(p.name + '님 ' + (menuName(el.dataset.item) || '조찬커피') + ' 주문 완료');
      A.open = null; await reload();
    }).finally(() => { A.busy = false; });
  } else if (act === 'add') {
    A.busy = true;
    run(async () => {
      const p = A.found.find((x) => x.empNo === emp);
      await api.adminAdd(emp);
      A.adding = false; $('#adpanel').hidden = true; $('#adtoggle').textContent = '+ 다른 사람 추가'; $('#adtoggle').setAttribute('aria-expanded', 'false');
      A.aq = ''; A.found = []; $('#adaq').value = ''; A.q = ''; $('#adq').value = '';
      await reload(); A.open = emp; paintGrid();
      toast((p?.name || '') + '님을 명단에 추가했어요. 메뉴를 고르세요');
    }).finally(() => { A.busy = false; });
  }
});
document.addEventListener('input', (e) => {
  if (e.target.id === 'adq') { A.q = e.target.value; paintGrid(); }
  if (e.target.id === 'adaq') {
    A.aq = e.target.value; clearTimeout(searchT);
    if (!A.aq.trim()) { A.found = []; paintFound(); return; }
    const seq = ++searchSeq;
    searchT = setTimeout(() => run(async () => { const r = await api.adminSearch(A.aq.trim()); if (seq === searchSeq) { A.found = r.people; paintFound(); } }), 250);
  }
});

(async () => {
  let user = null;
  try { user = (await api.me()).user; } catch {}
  if (!user && CONFIG.MOCK) user = { id: 'mock', name: '샘플' }; // 파일로 열거나 ?mock 이면 로그인 없이 샘플 데이터로 보여 준다
  if (!user) { message('로그인이 필요해요', '카페 주문 화면(같은 주소)에서 로그인한 뒤 다시 열어 주세요.'); return; }
  let admin = false;
  try { admin = !!(await api.adminCheck()).admin; } catch {}
  if (!admin) { message('관리자만 사용할 수 있어요', '관리자로 지정된 사번으로 로그인해 주세요.'); return; }
  frame();
  try { await reload(); } catch (er) { message('명단을 불러오지 못했어요', er.message || '잠시 후 다시 시도해 주세요.'); }
})();
