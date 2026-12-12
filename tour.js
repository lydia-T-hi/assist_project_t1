/* 시연용 사용 안내(베일 + 굵은 화살표)
 * 넓은 화면: 두 장으로 나눠 여러 곳을 한 번에 표시. 좁은 화면(휴대폰): 한 단계씩 표시.
 * 안내는 화면 위에만 얹히며 판정 로직은 건드리지 않는다. 들어올 때마다 다시 보여 준다. */
(function () {
  'use strict';
  var NS = 'http://www.w3.org/2000/svg';
  var S = {
    nav: { sel: 'nav a[data-v="patient"]', t: '① 환자 적합도에서 시작', d: '메뉴의 ‘환자 적합도’가 첫 화면입니다.' },
    ex: { sel: '#p-ex', t: '② 예시 환자 고르기', d: '‘예시 불러오기’에서 환자를 고르면 정보가 채워집니다. 값을 직접 바꿔도 됩니다.' },
    lab: { sel: '#p-labs-box', t: '③ 검사수치 넣어 보기', d: '눌러서 펼치면 ANC, Hb, 간·신장 수치 등을 넣을 수 있습니다. 넣은 값은 판정에 바로 반영되고, 모르면 비워 둡니다.' },
    rx: { sel: '#rx-box', t: '④ 처방전 캡처 불러오기', d: '‘가상 처방전 예시’ 다섯 가지 중 하나를 누르면 처방전 사진에서 약 이름을 읽어 옵니다. 직접 캡처한 사진도 넣을 수 있습니다.' },
    card: { sel: '#p-results .card, #p-results .panel', t: '⑤ 과제별 판정 보기', d: '예시 환자를 고르거나 정보를 넣으면, 과제마다 충족 · 확인 필요 · 불충족을 사유와 함께 여기에 보여 줍니다.' },
    ddi: { sel: '#p-results [data-open]', t: '⑥ 병용약 확인', d: '이 버튼을 누르면 복용약의 금기 여부와 대체약 후보가 나옵니다.' },
    ddi0: { sel: '#p-meds', t: '⑥ 병용약 확인', d: '복용약을 넣은 뒤 과제 카드의 [이 시험만 병용약 확인]을 누르면 금기 여부와 대체약 권고가 나옵니다.' }
  };
  var STEPS = [S.nav, S.ex, S.lab, S.rx, S.card, S.ddi];
  // 과제 화면 둘러보기: 화면을 옮겨 가며 한 단계씩 안내
  var VSTEPS = [
    { view: 'dashboard', sel: 'nav a[data-v="dashboard"]', t: '전체 현황 ① 메뉴에서 열기', d: '메뉴의 ‘전체 현황’에서 과제 45개를 한 화면에 봅니다.' },
    { view: 'dashboard', sel: '#dash-stats', t: '전체 현황 ② 요약 숫자', d: '전체 시험 수, 모집 중인 시험, 남은 자리를 숫자로 보여 줍니다.' },
    { view: 'dashboard', sel: '#v-dashboard .panel', t: '전체 현황 ③ 과제 목록', d: '암종과 유형으로 걸러 볼 수 있습니다. 줄을 누르면 그 과제의 기준과 금기 프로파일이 열립니다.' },
    { view: 'ongoing', sel: '#v-ongoing .stats', t: 'Ongoing ① 진행 현황 요약', d: '진행 중인 과제 10개의 등록 환자, 치료 중, PD 확인, 3등급 이상 이상사례 환자 수입니다.' },
    { view: 'ongoing', sel: '#v-ongoing .ogc', t: 'Ongoing ② 과제 카드', d: '카드를 누르면 환자별 투약 기간, PD 시점, 이상사례가 열립니다.' },
    { view: 'archive', sel: '#v-archive .stats', t: 'Archive ① 종료 과제 요약', d: '종료된 과제 20개의 등록 실적, PD 확인 환자, 이상사례 환자 수입니다.' },
    { view: 'archive', sel: '#v-archive .panel', t: 'Archive ② 과제별 등록 · PFS · AE', d: '과제 줄을 누르면 환자별 자료가 열립니다. 아래로 내리면 이상사례를 한눈에 보는 표가 있습니다.' },
    { view: 'irb', sel: '#irb-ex', t: 'IRB 등록 ① 계획서 요약 넣기', d: '예시를 고르거나, 계획서 요약을 아래 칸에 붙여 넣습니다.' },
    { view: 'irb', sel: '#irb-draft', t: 'IRB 등록 ② 과제 초안 확인', d: '요약에서 뽑은 암종, 바이오마커, 치료선, 검사수치 기준을 확인하고 고칩니다.' },
    { view: 'irb', sel: '#irb-reg', t: 'IRB 등록 ③ 과제로 등록', d: '등록하면 그 과제가 바로 매칭 대상에 들어갑니다.' }
  ];
  var root = null, idx = -1, mode = 'all', page = 0, list = STEPS;
  function goView(v, fn) { if (v && location.hash !== '#' + v) { location.hash = v; setTimeout(fn, 280); } else fn(); }
  function tourViews() { mode = 'step'; list = VSTEPS; idx = 0; drawStep(); }
  function el(tag, cls, txt) { var e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; }
  function svg(tag, at) { var e = document.createElementNS(NS, tag); for (var k in at) e.setAttribute(k, at[k]); return e; }
  function rectOf(sel) { var e = document.querySelector(sel); if (!e) return null; var r = e.getBoundingClientRect(); if (r.width < 2 || r.height < 2) return null; return { x: r.left, y: r.top, w: r.width, h: r.height, r: r.right, b: r.bottom }; }
  function clampRect(r, vw, vh) { var x = Math.max(4, r.x - 6), y = Math.max(4, r.y - 6), x2 = Math.min(vw - 4, r.r + 6), y2 = Math.min(vh - 4, r.b + 6); return { x: x, y: y, w: Math.max(0, x2 - x), h: Math.max(0, y2 - y) }; }
  function close() { if (root) { root.remove(); root = null; } document.documentElement.classList.remove('tour-on'); window.removeEventListener('resize', onResize); document.removeEventListener('keydown', onKey); if (location.hash && location.hash !== '#patient') location.hash = 'patient'; setTimeout(function () { window.scrollTo(0, 0); }, 60); }
  function onKey(e) { if (e.key === 'Escape') close(); }
  var rt = null; function onResize() { clearTimeout(rt); rt = setTimeout(function () { if (root) draw(); }, 150); }

  function base() {
    if (root) root.remove();
    root = el('div', 'tour'); root.setAttribute('role', 'dialog'); root.setAttribute('aria-modal', 'true'); root.setAttribute('aria-label', '사용하는 방법');
    document.body.appendChild(root); document.documentElement.classList.add('tour-on');
    var vw = window.innerWidth, vh = window.innerHeight;
    var s = svg('svg', { width: vw, height: vh, viewBox: '0 0 ' + vw + ' ' + vh, 'aria-hidden': 'true' }); s.setAttribute('class', 'tour-svg');
    var defs = svg('defs', {}), mask = svg('mask', { id: 'tour-mask' });
    mask.appendChild(svg('rect', { x: 0, y: 0, width: vw, height: vh, fill: '#fff' }));
    var mk = svg('marker', { id: 'tour-head', orient: 'auto', markerWidth: 4, markerHeight: 4, refX: 2.2, refY: 2, markerUnits: 'strokeWidth' });
    mk.appendChild(svg('path', { d: 'M0 0 L4 2 L0 4 Z', fill: '#FFB020' })); defs.appendChild(mask); defs.appendChild(mk); s.appendChild(defs);
    s.appendChild(svg('rect', { x: 0, y: 0, width: vw, height: vh, fill: 'rgba(8,22,20,.78)', mask: 'url(#tour-mask)' }));
    root.appendChild(s);
    return { s: s, mask: mask, vw: vw, vh: vh };
  }
  function hole(c, r) {
    c.mask.appendChild(svg('rect', { x: r.x, y: r.y, width: r.w, height: r.h, rx: 8, fill: '#000' }));
    c.s.appendChild(svg('rect', { x: r.x, y: r.y, width: r.w, height: r.h, rx: 8, fill: 'none', stroke: '#FFB020', 'stroke-width': 4 }));
  }
  function arrow(c, x1, y1, x2, y2) {
    var dx = x2 - x1, dy = y2 - y1, L = Math.sqrt(dx * dx + dy * dy); if (L < 26) return;
    var k = (L - 20) / L;
    c.s.appendChild(svg('path', { d: 'M' + x1 + ' ' + y1 + ' L' + (x1 + dx * k) + ' ' + (y1 + dy * k), fill: 'none', stroke: '#FFB020', 'stroke-width': 9, 'stroke-linecap': 'round', 'marker-end': 'url(#tour-head)' }));
  }
  function bubble(step, x, y, w) {
    var b = el('div', 'tour-b'); b.style.left = x + 'px'; b.style.top = y + 'px'; b.style.width = w + 'px';
    b.appendChild(el('b', null, step.t)); b.appendChild(el('span', null, step.d)); root.appendChild(b); return b;
  }
  function btn(txt, cls, fn) { var b = el('button', 'tour-btn ' + (cls || ''), txt); b.type = 'button';
    if (/^다음/.test(txt)) { b.className += ' next'; var ar = svg('svg', { viewBox: '0 0 28 20', width: 28, height: 20, 'aria-hidden': 'true', 'class': 'tour-nx' }); ar.appendChild(svg('path', { d: 'M1 6.5h13V1l13 9-13 9v-5.5H1z', fill: '#FF8A00', stroke: '#fff', 'stroke-width': 1.2, 'stroke-linejoin': 'round' })); b.insertBefore(ar, b.firstChild); } b.addEventListener('click', fn); return b; }
  function banner(label, others) {
    var top = el('div', 'tour-top'); top.appendChild(el('strong', null, '사용하는 방법')); top.appendChild(el('span', null, label));
    others.forEach(function (o) { top.appendChild(btn(o[0], o.length > 2 ? o[2] : 'pri', o[1])); }); var go = btn('바로 사용해 보기', 'go', close); top.appendChild(go); root.appendChild(top); go.focus();
  }

  function drawAll() {
    var W = 330, c, R;
    if (page === 0) {
      window.scrollTo(0, 0);
      c = base(); R = [S.nav, S.ex, S.card, S.ddi].map(function (s) { var r = rectOf(s.sel); return r && r.y >= 0 && r.b <= c.vh ? r : null; });
      if (!R[0] || !R[1] || !R[2]) { mode = 'step'; idx = -1; return drawStep(); }
      var h1 = clampRect(R[0], c.vw, c.vh); hole(c, h1); bubble(S.nav, R[0].r + 64, Math.max(108, R[0].y - 50), W);
      arrow(c, R[0].r + 60, R[0].y + R[0].h / 2, h1.x + h1.w + 6, R[0].y + R[0].h / 2);
      var h2 = clampRect(R[1], c.vw, c.vh); hole(c, h2); bubble(S.ex, R[1].x, R[1].b + 86, W);
      arrow(c, R[1].x + 60, R[1].b + 82, R[1].x + 60, h2.y + h2.h + 6);
      var h3 = clampRect(R[2], c.vw, c.vh); hole(c, h3); var y3 = Math.min(R[2].b + 84, c.vh - 150);
      bubble(S.card, R[2].x + 30, y3, W); arrow(c, R[2].x + 110, y3 - 4, R[2].x + 110, h3.y + h3.h + 6);
      if (R[3]) { var x4 = Math.min(R[3].r - W, c.vw - W - 16); bubble(S.ddi, x4, y3, W); arrow(c, R[3].x + R[3].w / 2, y3 - 4, R[3].x + R[3].w / 2, R[3].b + 12);
        c.s.appendChild(svg('rect', { x: R[3].x - 5, y: R[3].y - 5, width: R[3].w + 10, height: R[3].h + 10, rx: 8, fill: 'none', stroke: '#FFB020', 'stroke-width': 4 })); }
      banner('안내 1/3 · 화살표 순서대로', [['다음: 검사수치 · 처방전', function () { page = 1; drawAll(); }]]);
    } else {
      var lab = document.querySelector(S.lab.sel); if (!lab) { page = 0; return drawAll(); }
      window.scrollTo(0, Math.max(0, lab.getBoundingClientRect().top + window.scrollY - 130));
      c = base(); var a = rectOf(S.lab.sel), b = rectOf(S.rx.sel), W2 = 380;
      if (a) { var ha = clampRect(a, c.vw, c.vh); hole(c, ha); var ya = Math.max(108, a.y - 20); bubble(S.lab, a.r + 110, ya, W2); arrow(c, a.r + 106, a.y + Math.min(a.h, 44) / 2, ha.x + ha.w + 6, a.y + Math.min(a.h, 44) / 2); }
      if (b) { var hb = clampRect(b, c.vw, c.vh); if (hb.h > 20) { hole(c, hb); var yb = Math.min(Math.max(b.y + 10, (a ? a.y : 0) + 190), c.vh - 170); bubble(S.rx, b.r + 110, yb, W2); arrow(c, b.r + 106, yb + 40, hb.x + hb.w + 6, Math.min(yb + 40, hb.y + hb.h - 10)); } }
      banner('안내 2/3 · 직접 넣어 보기', [['이전', function () { page = 0; drawAll(); }, ''], ['다음: 과제 화면 둘러보기', tourViews]]);
    }
  }
  function drawStep() {
    if (idx < 0) {
      window.scrollTo(0, 0);
      base(); var card = el('div', 'tour-card');
      card.appendChild(el('strong', null, '사용하는 방법')); card.appendChild(el('span', null, '환자에게 맞는 임상시험을 찾아보는 체험 화면입니다. 화면의 환자와 과제는 모두 합성 자료입니다.'));
      var ol = el('ol'); STEPS.forEach(function (s) { ol.appendChild(el('li', null, s.t.replace(/^[①-⑥]\s*/, ''))); }); card.appendChild(ol);
      card.appendChild(el('span', null, '과제 화면(전체 현황, Ongoing, Archive, IRB 등록)도 차례로 둘러볼 수 있습니다.'));
      var row = el('div', 'tour-row col'); var g = btn('바로 사용해 보기', 'go', close); row.appendChild(g);
      row.appendChild(btn('환자 적합도 안내 보기 (6단계)', '', function () { list = STEPS; idx = 0; drawStep(); }));
      row.appendChild(btn('과제 화면 둘러보기 (10단계)', '', tourViews));
      card.appendChild(row); root.appendChild(card); g.focus(); return;
    }
    var step = list[idx];
    if (step === S.ddi && !document.querySelector(S.ddi.sel)) step = S.ddi0;
    if (step.view && location.hash !== '#' + step.view) return goView(step.view, drawStep);
    var t = document.querySelector(step.sel);
    if (!t) { idx++; if (idx >= list.length) return close(); return drawStep(); }
    if (t.getBoundingClientRect().height > window.innerHeight * 0.5) t.scrollIntoView({ block: 'start', inline: 'nearest' }), window.scrollBy(0, -Math.min(140, window.innerHeight * 0.18)); else t.scrollIntoView({ block: 'center', inline: 'center' });
    var c = base(), r0 = rectOf(step.sel); if (!r0) { idx++; if (idx >= list.length) return close(); return drawStep(); }
    var top0 = Math.max(0, r0.y), hh = Math.min(r0.h, c.vh * 0.36);
    var r = { x: r0.x, y: top0, w: r0.w, h: hh, r: r0.r, b: top0 + hh };
    var h = clampRect(r, c.vw, c.vh); hole(c, h);
    var W = Math.min(340, c.vw - 24), bx = Math.max(12, Math.min(c.vw - W - 12, r.x + r.w / 2 - W / 2));
    var below = h.y + h.h + 290 < c.vh, by = below ? h.y + h.h + 70 : Math.max(12, h.y - 70 - 230);
    var b = bubble(step, bx, by, W);
    var row2 = el('div', 'tour-row');
    row2.appendChild(btn('건너뛰기', '', close));
    var last = idx === list.length - 1, more = last && list === STEPS;
    if (idx > 0) row2.appendChild(btn('이전', '', function () { idx--; drawStep(); }));
    var nx = btn(more ? '다음: 과제 화면 둘러보기' : last ? '사용해 보기' : '다음 (' + (idx + 1) + '/' + list.length + ')', last && !more ? 'go' : 'pri', function () { if (more) return tourViews(); if (last) return close(); idx++; drawStep(); });
    row2.appendChild(nx); if (more) row2.appendChild(btn('사용해 보기', 'go', close)); b.appendChild(row2); nx.focus();
    if (!below) { by = Math.max(12, h.y - 70 - b.offsetHeight); b.style.top = by + 'px'; }
    var ax = Math.max(h.x + 16, Math.min(h.x + h.w - 16, bx + W / 2));
    if (below) arrow(c, bx + W / 2, by - 4, ax, h.y + h.h + 6); else arrow(c, bx + W / 2, by + b.offsetHeight + 4, ax, h.y - 6);
  }
  function draw() { if (mode === 'all') drawAll(); else drawStep(); }
  function start() {
    if (location.hash && location.hash !== '#patient') location.hash = 'patient';
    setTimeout(function () { mode = window.innerWidth >= 1180 && window.innerHeight >= 680 ? 'all' : 'step'; idx = -1; page = 0; list = STEPS; draw(); window.addEventListener('resize', onResize); document.addEventListener('keydown', onKey); }, 120);
  }
  function whenReady(fn, n) { if (document.querySelector('#p-results > *') || n > 60) return fn(); setTimeout(function () { whenReady(fn, (n || 0) + 1); }, 100); }
  window.TMTour = { start: start, close: close };
  whenReady(function () {
    var help = document.getElementById('tour-help'); if (help) help.addEventListener('click', start);
    if (!window.TM_GATE) start(); // 입장 화면이 있으면 [시작하기]에서 안내를 연다
  }, 0);
})();
