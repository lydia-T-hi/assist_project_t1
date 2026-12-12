/* gate.js — Final 시연용 입장 화면(대시보드 + 로그인 + 등록 신청)
 * 시연용 가림막이다. 비밀번호 확인은 화면 안에서만 하며 실제 인증·보안 기능이 아니다.
 * 등록 신청 내역은 이 기기의 브라우저에만 저장된다(서버 전송 없음). */
(function () {
  'use strict';
  window.TM_GATE = true;
  var D = window.CTData, E = window.CTEngine;
  var ACC = { '박서윤': { pw: 'Asan1357!', role: 'user', name: '박서윤' }, 'master': { pw: 'master1357!', role: 'master', name: 'Master' } };
  var KEY = 'tm_final_reg_v1', mem = [];
  function load() { try { var s = localStorage.getItem(KEY); return s ? JSON.parse(s) : mem; } catch (e) { return mem; } }
  function save(a) { mem = a; try { localStorage.setItem(KEY, JSON.stringify(a)); } catch (e) { } }
  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  var user = null, tab = 'login', msg = '', msgOk = false, want = '';
  function nf(s) { s = String(s == null ? '' : s).trim(); try { return s.normalize('NFC'); } catch (e) { return s; } }

  function stats() {
    var T = D.TRIALS, open = T.filter(function (t) { return t.status === 'open'; });
    var slots = 0; T.forEach(function (t) { var c = D.COHORTS[t.id]; if (c) c.forEach(function (x) { slots += x.slots || 0; }); else if (t.status === 'open') slots += t.slots || 0; });
    return [['진행 중인 임상시험', T.length, '건', 'clip'], ['모집 중인 임상시험', open.length, '건', 'okc'], ['등록 가능 슬롯', slots, '자리', 'ppl'], ['바스켓(다암종) 과제', Object.keys(D.COHORTS).length, '건', 'link']];
  }
  function recent() {
    var out = [];
    ['PT-A', 'PT-I', 'PT-J', 'PT-C'].forEach(function (id) {
      var p = null; D.PATIENTS.forEach(function (x) { if (x.id === id) p = x; }); if (!p) return;
      try { var r = E.matchAll(Object.assign({ ddi: false }, p), {}); if (r && r[0] && r[0].grp !== 2) out.push({ id: id, cancer: p.cancer, bm: p.biomarker, trial: r[0].trial.id + ' ' + r[0].trial.alias, score: r[0].score }); } catch (e) { }
    });
    return out.slice(0, 3);
  }
  var ICO = {
    bolt: '<svg viewBox="0 0 24 24" width="30" height="30"><path d="M13 2 4 14h6l-1 8 9-12h-6z" fill="#1F7A6B"/></svg>',
    target: '<svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="#1F7A6B" stroke-width="2.4"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4.5"/><path d="M12 12 20 4" stroke-linecap="round"/></svg>',
    user: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="8" r="4"/><path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7"/></svg>',
    lock: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>',
    doc: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2"><rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4h6v3H9zM9 12h6M9 16h6"/></svg>',
    enter: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M10 17l5-5-5-5M15 12H3M12 3h7a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-7"/></svg>',
    bars: '<svg viewBox="0 0 24 24" width="26" height="26"><rect x="3" y="13" width="4" height="8" rx="1" fill="#1F7A6B"/><rect x="10" y="8" width="4" height="13" rx="1" fill="#1F7A6B"/><rect x="17" y="3" width="4" height="18" rx="1" fill="#1F7A6B"/></svg>',
    clip: '<svg viewBox="0 0 24 24" width="34" height="34" fill="none" stroke="#1F7A6B" stroke-width="1.8"><rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4h6v3H9zM9 11h6M9 15h6"/></svg>',
    ppl: '<svg viewBox="0 0 24 24" width="34" height="34" fill="none" stroke="#1F7A6B" stroke-width="1.8"><circle cx="12" cy="8" r="3.2"/><path d="M5.5 20c0-3.6 2.9-5.6 6.5-5.6s6.5 2 6.5 5.6"/><circle cx="5" cy="10" r="2.2"/><circle cx="19" cy="10" r="2.2"/></svg>',
    link: '<svg viewBox="0 0 24 24" width="34" height="34" fill="none" stroke="#1F7A6B" stroke-width="1.8"><circle cx="7" cy="17" r="3"/><circle cx="17" cy="7" r="3"/><path d="m9.2 14.8 5.6-5.6"/></svg>',
    okc: '<svg viewBox="0 0 24 24" width="34" height="34" fill="none" stroke="#1F7A6B" stroke-width="1.8"><circle cx="12" cy="12" r="8.5"/><path d="m8 12.3 2.8 2.8L16.3 9.6" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    bell: '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="#12302E" stroke-width="1.9"><path d="M6 17V11a6 6 0 0 1 12 0v6l1.5 2h-15zM10 21h4"/></svg>',
    help: '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="#12302E" stroke-width="1.9"><circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.6 2.2c-.7.4-1.1 1-1.1 1.8M12 17h.01" stroke-linecap="round"/></svg>',
    pill: '<svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="#1F7A6B" stroke-width="2.4"><rect x="2.5" y="8" width="19" height="8" rx="4" transform="rotate(-35 12 12)"/><path d="m9 7.5 6 9" /></svg>'
  };
  var CHK = '<svg viewBox="0 0 20 20" width="20" height="20"><circle cx="10" cy="10" r="8.6" fill="none" stroke="#1F7A6B" stroke-width="1.8"/><path d="m6 10.3 2.7 2.7L14.2 7.4" fill="none" stroke="#1F7A6B" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  function checks() { return '<div class="g-chk">' + ['환자 정보 기반 매칭', '병용금기 자동 확인', '대체약 · 등가 용량 권고', '판정 근거 리포트'].map(function (t) { return '<span>' + CHK + t + '</span>'; }).join('') + '</div>'; }
  function card() {
    var tabs = '<div class="g-tabs">' + (user ? '<button type="button" class="on">' + ICO.user + ' ' + esc(user.name) + ' 님</button>' :
      '<button type="button" data-tab="login" class="' + (tab === 'login' ? 'on' : '') + '">' + ICO.user + ' 로그인</button><button type="button" data-tab="reg" class="' + (tab === 'reg' ? 'on' : '') + '">' + ICO.doc + ' 등록 신청</button>') + '<span class="g-proto">Final 시연 v2.5 · 합성 자료</span></div>';
    var body;
    if (user) {
      var regs = load(), pend = regs.filter(function (r) { return r.st === 'wait'; }).length;
      body = '<div class="g-row"><div class="g-hello"><b>' + esc(user.name) + ' 님, 환영합니다.</b><span>' + (user.role === 'master' ? 'Master 관리자' : '사용자') + '로 로그인했습니다. 시작하면 사용 방법 안내가 먼저 보입니다.</span></div>' +
        '<button type="button" class="g-start" id="g-start">시작하기 <svg viewBox="0 0 28 20" width="30" height="22"><path d="M1 6.5h13V1l13 9-13 9v-5.5H1z" fill="#12302E"/></svg></button>' +
        '<button type="button" class="g-ghost" id="g-out">로그아웃</button></div>';
      if (user.role === 'master') body += '<div class="g-adm"><div class="g-adm-h">등록 신청 관리 <span>' + pend + '건 대기</span></div>' +
        (regs.length ? '<table><thead><tr><th>이름</th><th>사번</th><th>신청 시각</th><th>상태</th><th></th></tr></thead><tbody>' + regs.map(function (r, i) {
          return '<tr><td>' + esc(r.name) + '</td><td class="mono">' + esc(r.no) + '</td><td>' + esc(r.at || '') + '</td><td><span class="g-st ' + r.st + '">' + ({ wait: '대기', ok: '승인', no: '반려' }[r.st]) + '</span></td><td>' + (r.st === 'wait' ? '<button type="button" data-ok="' + i + '">승인</button><button type="button" data-no="' + i + '">반려</button>' : '') + '</td></tr>';
        }).join('') + '</tbody></table>' : '<p class="g-note">아직 등록 신청이 없습니다.</p>') + '</div>';
    } else if (tab === 'login') {
      body = '<div class="g-row"><label class="g-in">' + ICO.user + '<input id="g-id" type="text" placeholder="이름" autocomplete="off" autocapitalize="off" spellcheck="false"></label>' +
        '<label class="g-in">' + ICO.lock + '<input id="g-pw" type="password" placeholder="사번" autocomplete="off"></label>' +
        '<button type="button" class="g-btn" id="g-do-login">' + ICO.enter + ' 로그인</button></div>' +
        (msg ? '<div class="g-msg">' + esc(msg) + '</div>' : '<p class="g-note g-strong">시연 중에는 <b class="g-red">임의의</b> 이름과 사번을 넣어 주셔도 사용해 볼 수 있습니다.</p>');
    } else {
      body = '<div class="g-row"><label class="g-in">' + ICO.user + '<input id="g-name" type="text" placeholder="이름 (예: 홍길동)" autocomplete="off" spellcheck="false"></label>' +
        '<label class="g-in">' + ICO.doc + '<input id="g-no" type="text" placeholder="사번" autocomplete="off" spellcheck="false"></label>' +
        '<button type="button" class="g-btn" id="g-do-reg">' + ICO.doc + ' 등록 신청</button></div>' +
        (msg ? '<div class="g-msg' + (msgOk ? ' ok' : '') + '">' + esc(msg) + '</div>' : '<p class="g-note">정식 이용을 위한 등록 신청입니다. 신청 내역은 Master 화면에서 확인합니다.</p>');
    }
    return tabs + '<div class="g-box">' + body + checks() + '</div>';
  }
  function render() {
    var g = $('gate'); if (!g) return;
    $('g-card').innerHTML = card();
    $('g-user').innerHTML = user ? '<b>' + esc(user.name) + '</b> 님' : '로그인 전';

  }
  function build() {
    var g = document.createElement('div'); g.id = 'gate';
    var st = stats(), rc = recent();
    var NAV = [['홈', ''], ['환자 매칭', 'patient'], ['환자 풀', 'pool'], ['임상시험 현황', 'dashboard'], ['Ongoing', 'ongoing'], ['IRB 과제 등록', 'irb'], ['리포트', 'report']];
    g.innerHTML =
      '<header class="g-top"><img class="g-logo" src="' + (window.AMC_LOGO || 'amc-logo.png') + '" alt="서울아산병원 임상시험센터"><div class="g-title"><b>임상시험 매칭 플랫폼</b><span>Clinical Trial Matching Platform</span></div>' +
      '<div class="g-nav">' + NAV.map(function (n, i) { return '<button type="button" data-go="' + n[1] + '" class="' + (i === 0 ? 'on' : '') + '">' + n[0] + '</button>'; }).join('') + '</div>' +
      '<div class="g-right"><span class="g-ic">' + ICO.bell + '<i></i></span><span class="g-ic">' + ICO.help + '</span><span class="g-user" id="g-user"></span></div></header>' +
      '<section class="g-hero"><div class="g-art" style="background-image:url(' + (window.TM_HERO || 'hero.jpg') + ')" aria-hidden="true"></div><div class="g-copy"><p class="g-eye"><em>AI</em>로 더 빠르고, 더 정확하고, 더 효율적인</p><h1>임상시험 환자 매칭 서비스</h1>' +
      '<p class="g-sub">환자의 임상 · 유전체 · 검사 정보를 바탕으로<br><em>가장 적합한</em> 임상시험을 신속하게 찾아드립니다.</p>' +
      '<div class="g-feats"><div>' + ICO.bolt + '<span><b>빠른 매칭</b>입력 즉시 후보 시험 제시</span></div><div>' + ICO.target + '<span><b>정확한 선별</b>프로토콜 기준별 적합도 분석</span></div><div>' + ICO.bars + '<span><b>높은 효율</b>병용금기 · 대체약까지 한 번에</span></div></div></div></section>' +
      '<section class="g-access"><div class="g-card" id="g-card"></div></section>' +
      '<section class="g-low"><div class="g-panel"><h2>' + ICO.bars + ' 주요 현황 <small>최근 업데이트 2026-12-07 17:00</small></h2><div class="g-stats">' + st.map(function (s) { return '<div>' + ICO[s[3]] + '<span>' + s[0] + '</span><b>' + s[1].toLocaleString() + '<small>' + s[2] + '</small></b></div>'; }).join('') + '</div></div>' +
      '<div class="g-panel"><h2>' + ICO.target.replace(/30/g, '26') + ' 최근 매칭 결과 <small>예시 환자 · 합성 자료</small></h2><table class="g-rc"><thead><tr><th>환자 ID</th><th>질환</th><th>추천 임상시험 (Top 1)</th><th>매칭 정합도</th></tr></thead><tbody>' +
      rc.map(function (r) { return '<tr><td class="mono">' + esc(r.id) + '</td><td>' + esc(r.cancer) + (r.bm ? ' · ' + esc(r.bm) : '') + '</td><td>' + esc(r.trial) + '</td><td><span class="g-bar"><i style="width:' + r.score + '%"></i></span><b>' + r.score + '%</b></td></tr>'; }).join('') + '</tbody></table></div></section>' +
      '<footer class="g-foot">시연용 프로토타입입니다. 화면의 환자 · 과제 · 처방전은 모두 합성 자료이며, 최종 판단은 연구진이 합니다.</footer>';
    document.body.appendChild(g); document.documentElement.classList.add('gate-on');
    function doLogin() {
      var id = nf($('g-id').value), pw = nf($('g-pw').value), a = ACC[id] || ACC[id.toLowerCase()];
      if (a && a.pw === pw) user = { name: a.name, role: a.role };
      else if (ACC[id] || ACC[id.toLowerCase()]) user = null; // 지정 계정(박서윤 · master)은 정해진 비밀번호로만
      else if (id && pw) user = { name: id, role: 'user', no: pw }; // 시연용: 이름과 사번을 넣으면 바로 사용
      if (user) { msg = ''; document.documentElement.classList.toggle('role-master', user.role === 'master'); }
      else { msg = !id || !pw ? '이름과 사번을 모두 입력해 주세요.' : '이 계정의 비밀번호가 맞지 않습니다. 대소문자와 느낌표(!)를 확인해 주세요.'; msgOk = false; }
      render();
    }
    function doReg() {
      var nm = nf($('g-name').value), no = nf($('g-no').value);
      if (!nm || !no) { msg = '이름과 사번을 모두 입력해 주세요.'; msgOk = false; render(); return; }
      var a2 = load(); a2.push({ name: nm, no: no, st: 'wait', at: new Date().toISOString().slice(0, 16).replace('T', ' ') }); save(a2);
      msg = nm + ' 님의 등록 신청이 접수되었습니다.'; msgOk = true; render();
    }
    g.addEventListener('click', function (ev) {
      var t = ev.target.closest ? ev.target.closest('button') : null; if (!t) return;
      if (t.dataset.tab) { tab = t.dataset.tab; msg = ''; render(); }
      else if (t.id === 'g-do-login') doLogin();
      else if (t.id === 'g-do-reg') doReg();
      else if (t.id === 'g-start') enter();
      else if (t.id === 'g-out') { user = null; msg = ''; tab = 'login'; want = ''; document.documentElement.classList.remove('role-master'); render(); }
      else if (t.dataset.ok != null || t.dataset.no != null) { var a = load(), i = +(t.dataset.ok != null ? t.dataset.ok : t.dataset.no); if (a[i]) { a[i].st = t.dataset.ok != null ? 'ok' : 'no'; save(a); } render(); }
      else if (t.dataset.go != null) { if (!t.dataset.go) { g.scrollTop = 0; return; } if (user) enter(t.dataset.go); else { want = t.dataset.go; tab = 'login'; msg = '로그인한 뒤 이용할 수 있습니다.'; msgOk = false; render(); var f = $('g-id'); if (f) f.focus(); } }
    });
    g.addEventListener('keydown', function (ev) {
      if (ev.key !== 'Enter' || ev.isComposing || ev.keyCode === 229) return;
      var id = ev.target && ev.target.id;
      if (id === 'g-id') { ev.preventDefault(); $('g-pw').focus(); }
      else if (id === 'g-pw') { ev.preventDefault(); doLogin(); }
      else if (id === 'g-name') { ev.preventDefault(); $('g-no').focus(); }
      else if (id === 'g-no') { ev.preventDefault(); doReg(); }
    });
    render();
  }
  function enter(view) {
    document.documentElement.classList.remove('gate-on'); $('gate').style.display = 'none';
    var w = $('nav-user'); if (w && user) w.innerHTML = '<b>' + esc(user.name) + '</b> 님' + (user.role === 'master' ? ' · Master' : '');
    window.scrollTo(0, 0);
    if (view && typeof view === 'string') { location.hash = view; return; }
    if (window.TMTour) window.TMTour.start();
  }
  function logout() { user = null; msg = ''; tab = 'login'; want = ''; document.documentElement.classList.remove('role-master'); var w = $('nav-user'); if (w) w.innerHTML = ''; home(); }
  function home() { if (window.TMTour) window.TMTour.close(); $('gate').style.display = ''; document.documentElement.classList.add('gate-on'); render(); $('gate').scrollTop = 0; }
  window.TMGate = { home: home };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', build); else build();
  document.addEventListener('click', function (ev) { if (!ev.target.closest) return; if (ev.target.closest('#nav-home')) home(); else if (ev.target.closest('#nav-out')) logout(); });
})();
