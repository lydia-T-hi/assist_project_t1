(function () {
  'use strict';
  var D = window.CTData, E = window.CTEngine, P = window.IRBParser, IEX = window.IRB_EXAMPLES, CT = window.CT;
  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s === null || s === undefined ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function cap(s) { return s ? s.charAt(0).toUpperCase() + s.slice(1) : s; }
  var cfg = { tau: 0.85, tauHangul: 0.90, margin: 0.10, floor: 0.60, EPS: 1e-9 };
  var VIEWS = ['dashboard', 'patient', 'pool', 'report', 'ongoing', 'archive', 'registry', 'irb', 'check', 'about'];
  var view = 'patient', results = [], pt = null, regSel = 'T004', scen = { kind: null, text: '' }, nextNo = 41;

  Object.keys(D.COHORTS).forEach(function (id) { trial(id).slots = D.COHORTS[id].reduce(function (s, c) { return s + c.slots; }, 0); });
  function trial(id) { for (var i = 0; i < D.TRIALS.length; i++) if (D.TRIALS[i].id === id) return D.TRIALS[i]; return null; }
  function profName(t) { var p = E.profileOf(t); return p ? p.name : null; }
  function profChip(t) { var n = profName(t); return n ? '<span class="type">' + esc(n) + '</span>' : '<span class="chip bad">미배정 · PASS 불가</span>'; }
  function slotText(t) {
    if (t.slots === null || t.slots === undefined) return '<span class="chip ask">CRC 입력 대기</span>';
    var cs = D.COHORTS[t.id];
    return '<b style="color:var(--' + (t.slots > 0 ? 'ok' : 'bad') + ')">' + t.slots + '</b>' + (cs ? '<div class="sub">' + cs.map(function (c) { return c.id + ' ' + c.cancer + ' ' + c.slots; }).join(' · ') + '</div>' : '');
  }
  function statusChip(t) { return t.status === 'open' ? '<span class="chip ok">모집 중</span>' : '<span class="chip bad">마감</span>'; }

  // ---------------- 라우팅 · 컨텍스트 바
  function show(v) {
    if (VIEWS.indexOf(v) < 0) v = 'patient';
    view = v;
    VIEWS.forEach(function (x) { $('v-' + x).classList.toggle('on', x === v); });
    Array.prototype.forEach.call(document.querySelectorAll('nav a'), function (a) { a.classList.toggle('on', a.dataset.v === v); });
    if (v === 'dashboard') renderDash(); else if (v === 'registry') renderRegistry(); else if (v === 'check') renderCheck(); else if (v === 'irb') irbRenderAll(); else if (v === 'report') renderReport(); else if (v === 'pool') window.FU.renderPool(); else if (v === 'ongoing') window.FU.renderOngoing(); else if (v === 'archive') window.FU.renderArchive();
    renderCtx();
    window.scrollTo(0, 0);
  }
  window.addEventListener('hashchange', function () { show(location.hash.replace('#', '')); });
  function go(v) { if (location.hash === '#' + v) show(v); else location.hash = v; }

  function renderCtx(reportOpen) {
    var h;
    if (!pt || !pt.cancer) h = '<span><b>환자 미선택</b> · 환자 적합도에서 예시를 불러오거나 직접 입력하세요.</span>';
    else {
      var n = E.parseList(pt.meds).length;
      h = '<span><b>' + esc(pt.id || '입력 환자') + '</b> · ' + esc(cancerTxt()) + (pt.biomarker ? ' · ' + esc(pt.biomarker) : '') + (pt.line ? ' · ' + esc(pt.line) : '') + (pt.age ? ' · ' + pt.age + '세' : '') + (pt.ecog !== '' ? ' · ECOG ' + pt.ecog : '') + ' · 복용약 ' + n + '개</span>';
    }
    var has = pt && pt.cancer, meds = has && pt.ddi && E.parseList(pt.meds).length > 0;
    h += '<span class="steps"><span class="stp ' + (has ? 'done' : 'now') + '">1 등록 가능 시험</span><span class="stp ' + (meds ? 'done' : has ? 'now' : '') + '">2 병용금기 확인</span><span class="stp ' + (reportOpen ? 'now' : '') + '">3 판정 근거 · 리포트</span></span>';
    $('ctx').innerHTML = h;
  }

  // ---------------- 전체 현황
  function renderDash() {
    var ts = D.TRIALS, open = ts.filter(function (t) { return t.status === 'open'; }).length;
    var slots = ts.reduce(function (s, t) { return s + (t.status === 'open' ? (t.slots || 0) : 0); }, 0);
    var prof = ts.filter(function (t) { return E.profileOf(t); }).length, imp = ts.filter(function (t) { return t.imported; }).length;
    $('dash-stats').innerHTML =
      '<div class="stat"><b>' + ts.length + '</b><span>전체 시험</span></div><div class="stat ok"><b>' + open + '</b><span>모집 중</span></div>' +
      '<div class="stat warn"><b>' + slots + '</b><span>잔여 슬롯</span></div><div class="stat ask"><b>' + prof + '/' + ts.length + '</b><span>DDI 프로파일 배정</span></div>' +
      '<div class="stat"><b>' + imp + '</b><span>IRB 요약으로 등록</span></div>';
    var q = $('dash-q').value.trim().toLowerCase(), cf = $('dash-cancer').value, tf = $('dash-type').value;
    var rows = ts.filter(function (t) {
      return (!q || (t.id + t.name + t.alias + t.biomarker).toLowerCase().indexOf(q) >= 0) && (!cf || (cf === '고형암' ? CT.terms(t.cancer).indexOf('고형암') >= 0 : !!(function (f) { return f && f.rel !== 'agnostic'; })(CT.fit(t.cancer, cf)))) && (!tf || (profName(t) || '미배정') === tf);
    });
    $('dash-count').textContent = rows.length + '건';
    $('dash-body').innerHTML = rows.map(function (t) {
      return '<tr class="click" data-id="' + t.id + '"><td class="mono">' + t.id + (t.imported ? ' <span class="chip ask">IRB</span>' : '') + '</td><td>' + esc(t.alias) + '<div class="sub">' + esc(t.name.length > 40 ? t.name.slice(0, 40) + '…' : t.name) + '</div></td><td>' + esc(t.cancer) + '</td><td>' + esc(t.biomarker) + '</td><td>' + esc(t.line) + '</td><td>' + profChip(t) + '</td><td>' + slotText(t) + '</td><td>' + statusChip(t) + '</td></tr>';
    }).join('');
  }
  function fillFilters() {
    // 필터는 등록된 과제에 실제로 있는 암종만, 건수와 함께 (지원 범위가 아니라 현재 포트폴리오)
    var cnt = {}; D.TRIALS.forEach(function (t) { CT.terms(t.cancer).forEach(function (x) { cnt[x] = (cnt[x] || 0) + 1; }); });
    var cv = $('dash-cancer').value, order = CT.LIST.map(function (o) { return o.id; });
    $('dash-cancer').innerHTML = '<option value="">등록 과제 암종 전체 (' + Object.keys(cnt).length + '종)</option>' + Object.keys(cnt).sort(function (a, b) { return order.indexOf(a) - order.indexOf(b); }).map(function (c) { return '<option value="' + esc(c) + '">' + esc(CT.label(c)) + ' · ' + cnt[c] + '</option>'; }).join('');
    $('dash-cancer').value = cnt[cv] ? cv : '';
    var names = {}; D.TRIALS.forEach(function (t) { names[profName(t) || '미배정'] = 1; });
    $('dash-type').innerHTML = '<option value="">전체 DDI 유형</option>' + Object.keys(names).map(function (c) { return '<option>' + esc(c) + '</option>'; }).join('');
  }
  ['dash-q', 'dash-cancer', 'dash-type'].forEach(function (id) { $(id).addEventListener('input', renderDash); });
  $('dash-body').addEventListener('click', function (ev) { var tr = ev.target.closest('tr[data-id]'); if (tr) { regSel = tr.dataset.id; scen = { kind: null, text: '' }; go('registry'); } });

  // ---------------- 환자 적합도
  var LAB_IDS = E.LABDEF.map(function (d) { return d[0]; });
  $('p-labs').innerHTML = E.LABDEF.map(function (d) { return '<label>' + d[1] + ' (' + d[3] + ')<input type="number" step="any" id="p-lab-' + d[0] + '"></label>'; }).join('');
  $('p-cancer').innerHTML = '<option value="">선택</option>' + CT.options('');
  // 진단코드(선택): ICD-10 C 코드 → 암종 자동 선택
  function icdHint() {
    var v = $('p-icd').value.trim(), h = $('p-icd-hint');
    if (!v) { h.textContent = ''; return; }
    var o = CT.fromICD(v);
    if (!o) { h.textContent = '분류에 없는 코드'; h.style.color = 'var(--warn)'; return; }
    h.style.color = 'var(--muted)'; h.textContent = '→ ' + o.ko;
    return o;
  }
  $('p-icd').addEventListener('input', function () { var o = icdHint(); if (o && $('p-cancer').value !== o.id) { $('p-cancer').value = o.id; $('p-cancer').dispatchEvent(new Event('input', { bubbles: true })); } });
  $('p-cancer').addEventListener('change', function () { var o = CT.get(this.value); $('p-cnote').placeholder = o && /^기타/.test(o.id) ? '예: 부신피질암 (직접 입력)' : o && /세부 미상/.test(o.ko) ? '세부 유형을 알면 위에서 고르세요' : '예: 선암, 편평상피암'; });
  function fillExamples() {
    $('p-ex').innerHTML = '<option value="">직접 입력</option>' + D.PATIENTS.map(function (p) { return '<option value="' + p.id + '">' + p.id + ' · ' + esc(p.label) + '</option>'; }).join('');
  }
  function fillForm(p) {
    $('p-cancer').value = CT.norm(p.cancer) || ''; $('p-icd').value = p.icd || ''; $('p-cnote').value = p.cancerNote || ''; icdHint(); $('p-bm').value = p.biomarker || ''; $('p-line').value = p.line || '';
    $('p-age').value = p.age || ''; $('p-ecog').value = p.ecog === undefined ? '' : p.ecog; $('p-last').value = p.lastTx === null || p.lastTx === undefined ? '' : p.lastTx;
    $('p-brain').value = p.brain || ''; $('p-meas').value = p.meas || ''; $('p-viral').value = p.viral || ''; $('p-imm').value = p.imm || ''; $('p-tissue').value = p.tissue || '';
    LAB_IDS.forEach(function (k) { $('p-lab-' + k).value = p.labs && p.labs[k] !== undefined && p.labs[k] !== null ? p.labs[k] : ''; });
    $('p-meds').value = p.meds || ''; $('p-ddi').checked = !!p.ddi;
  }
  function readForm(id) {
    var labs = {}; LAB_IDS.forEach(function (k) { var v = $('p-lab-' + k).value; labs[k] = v === '' ? null : parseFloat(v); });
    var last = $('p-last').value;
    return { id: id || '', cancer: $('p-cancer').value, icd: $('p-icd').value.trim(), cancerNote: $('p-cnote').value.trim(), biomarker: $('p-bm').value.trim(), line: $('p-line').value, age: parseInt($('p-age').value, 10) || 0, ecog: $('p-ecog').value,
      brain: $('p-brain').value, meas: $('p-meas').value, viral: $('p-viral').value, imm: $('p-imm').value, tissue: $('p-tissue').value, labs: labs, lastTx: last === '' ? null : parseInt(last, 10), meds: $('p-meds').value, ddi: $('p-ddi').checked };
  }
  // 예시 환자(p-ex)나 환자 풀에서 불러온 환자는 입력을 고쳐도 환자 번호를 유지한다
  var pinId = false;
  function keepId() { return pt && ($('p-ex').value || pinId) ? pt.id : ''; }
  function loadPatient(p) { fillForm(p); pt = readForm(p.id); runMatch(); }
  var ICON = { PASS: '✓', REVIEW: '△', ASK: '?', FAIL: '✗', NA: '·' };
  function critChip(c) { return '<span class="crit ' + c.st + '" title="' + esc(c.why) + '">' + ICON[c.st] + ' ' + c.k + '<small>' + esc(c.why) + '</small></span>'; }
  function fin(r) {
    if (r.grp === 2) return { cls: 'stop', label: '기준 불충족' };
    if (r.grp === 3) return { cls: 'op', label: '운영상 등록 불가' };
    var v = r.ddi.verdict;
    if (r.grp === 1) return { cls: 'adj', label: v === 'FAIL' ? '기준 확인 + 처방 조정 필요' : v === 'REVIEW' ? '기준 확인 + 병용약 검토' : v === 'SKIP' ? '기준 확인 필요 · 병용약 확인 전' : '기준 확인 필요' };
    if (v === 'FAIL') return { cls: 'adj', label: '처방 조정 필요' };
    if (v === 'REVIEW') return { cls: 'adj', label: '병용약 검토 필요' };
    if (v === 'CONDITIONAL') return { cls: 'adj', label: '주의 병용약 확인' };
    if (v === 'EMPTY') return { cls: 'go', label: '매칭 적합 · 복용약 미입력' };
    if (v === 'SKIP') return { cls: 'go', label: '매칭 적합 · 병용약 확인 전' };
    return { cls: 'go', label: '등록 진행 가능' };
  }
  var VCHIP = { FAIL: ['bad', 'FAIL'], REVIEW: ['warn', 'REVIEW'], CONDITIONAL: ['ask', 'CONDITIONAL'], PASS: ['ok', 'PASS'], EMPTY: ['na', '미입력'], SKIP: ['na', '확인 전'] };
  function ddiStrip(r) {
    var d = r.ddi, c = d.counts, v = VCHIP[d.verdict];
    if (d.verdict === 'SKIP') {
      var nm = E.parseList(pt && pt.meds).length;
      return '<div class="dstrip"><span class="lbl" style="font-weight:700;color:var(--ink);font-size:13.5px">병용약</span><span class="chip na">확인 전</span>' +
        '<span class="sub">' + (nm ? '복용약 ' + nm + '개를 이 과제 규칙(' + esc(profName(r.trial) || 'DDI 프로파일 미배정') + ')으로 확인할 수 있습니다.' : '복용약을 입력하면 이 과제 규칙으로 확인할 수 있습니다.') + '</span>' +
        (nm ? '<button type="button" class="btn sm pri" style="margin-left:auto" data-open="' + r.trial.id + '">이 시험만 병용약 확인</button>' : '') + '</div>';
    }
    var nAlt = c.prohibited + c.caution;
    return '<div class="dstrip"><span class="lbl" style="font-weight:700;color:var(--ink);font-size:13.5px">병용약</span><span class="chip ' + v[0] + '">' + v[1] + '</span>' +
      (d.verdict === 'EMPTY' ? '<span class="sub">복용약을 입력하면 이 과제의 규칙으로 확인합니다.</span>' :
        '<span>금지 <b>' + c.prohibited + '</b> · 주의 <b>' + c.caution + '</b> · 검토 <b>' + c.review + '</b> · 허용 <b>' + c.permitted + '</b></span>') +
      '<span class="sub">' + esc(profName(r.trial) || 'DDI 프로파일 미배정') + '</span>' +
      (d.verdict !== 'EMPTY' && nAlt ? '<button type="button" class="btn sm pri" style="margin-left:auto" data-alt="' + r.trial.id + '">대체약 보기 (' + nAlt + ')</button>' : '') +
      '<button type="button" class="btn sm"' + (d.verdict !== 'EMPTY' && nAlt ? '' : ' style="margin-left:auto"') + ' data-open="' + r.trial.id + '">판정 근거 · 리포트</button></div>';
  }
  function cardHtml(r) {
    var t = r.trial, f = fin(r);
    var labsBad = r.labs.filter(function (x) { return x.st !== 'PASS' && x.st !== 'NA'; }), labsOk = r.labs.filter(function (x) { return x.st === 'PASS'; }).length, labsNa = r.labs.filter(function (x) { return x.st === 'NA'; }).length;
    var labRow = labsBad.map(critChip).join('') + (labsOk ? '<span class="crit PASS">✓ ' + labsOk + '항목 충족</span>' : '') + (labsNa ? '<span class="crit NA">· ' + labsNa + '항목 미확인</span>' : '');
    return '<article class="card ' + f.cls + '"><div class="top"><div><h3><span class="mono">' + t.id + '</span>' + esc(t.alias) + '</h3>' +
      '<p class="sub">' + esc(t.name.length > 60 ? t.name.slice(0, 60) + '…' : t.name) + ' · ' + esc(t.biomarker) + ' · ' + esc(t.line) + ' · 슬롯 ' + (r.slots === null || r.slots === undefined ? '미입력' : r.slots) + (r.cohort ? ' (코호트 ' + r.cohort.id + ')' : '') + '</p></div>' +
      '<div class="row"><span class="mono sub">' + r.score + '/100</span><span class="final ' + f.cls + '">' + f.label + '</span>' +
      (r.grp === 2 ? '' : (pt && pt.id && window.FU.inPool(pt.id, t.id) ? '<span class="chip na">대기 명단에 있음</span>' : '<button type="button" class="btn sm" data-wait="' + t.id + '">대기 등록</button>')) + '</div></div>' +
      (r.op ? '<div class="callout ask">생의학적 기준과 별개로 지금은 등록할 수 없습니다: <b>' + esc(r.op) + '</b>. 대기 등록이나 의뢰자 문의 대상입니다.</div>' : '') +
      '<div class="crow"><span class="lbl">선정 기준</span>' + r.crit.map(critChip).join('') + '</div>' +
      '<div class="crow"><span class="lbl">Hard-stop</span>' + r.hard.map(critChip).join('') + '</div>' +
      (r.labs.length ? '<div class="crow"><span class="lbl">검사수치</span>' + labRow + '</div>' : '') +
      (r.timing.length ? '<div class="crow"><span class="lbl">일정</span>' + r.timing.map(critChip).join('') + '</div>' : '') +
      (r.ddi ? ddiStrip(r) : '') + '</article>';
  }
  function runMatch() {
    renderCtx();
    if (!pt || !pt.cancer) {
      results = []; $('p-stats').innerHTML = '';
      $('p-results').innerHTML = '<div class="panel"><div class="pb"><p class="hint">예시 환자를 불러오거나 암종을 선택하면 등록 가능한 시험을 찾습니다.</p></div></div>';
      return;
    }
    results = E.matchAll(pt, cfg);
    var ORD = { 0: 0, 1: 1, 3: 2, 2: 3 };
    results = results.map(function (r, i) { return [r, i]; }).sort(function (a, b) { return ORD[a[0].grp] - ORD[b[0].grp] || a[1] - b[1]; }).map(function (x) { return x[0]; });
    var n = { go: 0, adj: 0, op: 0, stop: 0 };
    results.forEach(function (r) { n[fin(r).cls]++; });
    $('p-stats').innerHTML = '<div class="stat"><b>' + results.length + '</b><span>검토한 시험</span></div><div class="stat ok"><b>' + n.go + '</b><span>' + (pt.ddi ? '바로 진행 가능' : '매칭 적합 · 병용약 확인 전') + '</span></div><div class="stat warn"><b>' + n.adj + '</b><span>조정·확인 후 가능</span></div><div class="stat ask"><b>' + n.op + '</b><span>운영상 등록 불가</span></div><div class="stat bad"><b>' + n.stop + '</b><span>기준 불충족</span></div>';
    var nmeds = E.parseList(pt.meds).length, cand = results.filter(function (r) { return r.grp !== 2; }).length;
    var html = '<div class="callout ' + (pt.ddi ? 'ok' : 'ask') + '" style="display:flex;flex-wrap:wrap;gap:6px 12px;align-items:center">' +
      (pt.ddi ? '<span><b>병용약 확인 켜짐</b> · 복용약 ' + nmeds + '개를 후보 시험 ' + cand + '개의 규칙으로 판정했습니다. 복용약이 정확하지 않으면 끄고 매칭만 볼 수 있습니다.</span><span class="row" style="margin-left:auto"><button type="button" class="btn sm pri" data-prep="1">적합도 · 병용약 리포트</button><button type="button" class="btn sm" data-ddi="off">병용약 확인 끄기</button></span>'
        : '<span><b>과제 매칭 결과입니다.</b> 병용약은 아직 확인하지 않았습니다' + (nmeds ? ' · 입력된 복용약 ' + nmeds + '개' : ' · 복용약 미입력') + '.</span>' + '<span class="row" style="margin-left:auto"><button type="button" class="btn sm" data-prep="1">1차 적합도 리포트</button>' + (nmeds ? '<button type="button" class="btn sm pri" data-ddi="on">후보 시험 ' + cand + '개 병용약 확인</button>' : '') + '</span>') + '</div>', last = -1;
    results.forEach(function (r) {
      if (r.grp === 3 && last !== 3) html += '<div class="divider">운영상 등록 불가 · 기준은 충족</div>';
      if (r.grp === 2 && last !== 2) html += '<div class="divider">기준 불충족 · 사유 표시</div>';
      last = r.grp; html += cardHtml(r);
    });
    $('p-results').innerHTML = html || '<div class="panel"><div class="pb"><p class="hint">해당 암종의 시험이 없습니다.</p></div></div>';
  }
  var mt = null;
  $('v-patient').addEventListener('input', function (ev) {
    if (ev.target.id === 'p-ex') { pinId = false; var p = null; D.PATIENTS.forEach(function (x) { if (x.id === ev.target.value) p = x; }); if (p) loadPatient(p); return; }
    clearTimeout(mt); mt = setTimeout(function () { pt = readForm(keepId()); runMatch(); }, 200);
  });
  $('p-clear').addEventListener('click', function () { pinId = false; $('p-ex').value = ''; fillForm({ labs: {} }); pt = null; window.DDIUI.clearRx(); runMatch(); });
  $('p-results').addEventListener('click', function (ev) {
    if (ev.target.closest('[data-prep]')) { openPatientReport(); return; }
    var t0 = ev.target.closest('[data-ddi]'); if (t0) { $('p-ddi').checked = t0.dataset.ddi === 'on'; pt = readForm(keepId()); runMatch(); return; }
    var w = ev.target.closest('[data-wait]');
    if (w) {
      var rr = results.filter(function (x) { return x.trial.id === w.dataset.wait; })[0];
      var why = rr.op ? (/슬롯/.test(rr.op) ? '슬롯 대기' : rr.op) : rr.pend[0] ? rr.pend[0].k + ' 확인 대기' : (rr.ddi && (rr.ddi.verdict === 'FAIL' || rr.ddi.verdict === 'REVIEW') ? '병용약 조정 중' : '등록 절차 대기');
      var nid = window.FU.addToPool(pt, w.dataset.wait, why); if (!pt.id) { pt.id = nid; pinId = true; }
      runMatch();
      return;
    }
    var b = ev.target.closest('[data-open],[data-alt]'); if (!b) return;
    var id = b.dataset.open || b.dataset.alt, r = null; results.forEach(function (x) { if (x.trial.id === id) r = x; });
    if (!r) return;
    var res = r.ddi && r.ddi.verdict === 'SKIP' ? E.screen(pt.meds, E.profileOf(r.trial), cfg) : r.ddi;   // 확인 전 과제는 이 시험만 즉시 판정
    openDrawer(r.trial, res, r);
    if (b.dataset.alt) { var a = document.getElementById('adjust'); if (a) a.scrollIntoView({ block: 'start' }); }
  });

  // ---------------- 병용약 판정 근거
  var METHOD = { exact: '사전 일치', prefix: '약어(접두)', fuzzy: '유사 표기' };
  var REL = { prohibited: ['bad', '금지'], caution: ['warn', '주의'], permitted: ['ok', '허용'], unassessed: ['ask', '미평가'], review: ['ask', '등급 미확정'] };
  function nodeName(n) { return window.DDIUI.nodeName(n); }
  function mechText(n) { return window.DDIUI.mechText(n); }
  function actionText(it, profile) {
    if (it.review) {
      var j = it.j1;
      if (it.review === 'unrecognized') return '지식베이스와 DUR 등록부에 없는 표기입니다. 성분을 확인해 다시 입력하거나 약사 검토로 넘깁니다.';
      if (it.review === 'ambiguous') return (j.candidates.length ? '후보 ' + j.candidates.map(function (c) { return cap(E.node(c).en); }).join(', ') + ' 중 어느 약인지 확인합니다.' : '어느 약인지 확인합니다.') + (j.note ? ' (' + esc(j.note) + ')' : '');
      if (it.review === 'low-confidence-prefix' || it.review === 'low-confidence-fuzzy') return '후보 ' + (j.id ? cap(E.node(j.id).en) + ' (' + j.conf.toFixed(3) + ')' : '') + '가 맞는지 확인합니다. 임계값 ' + (j.tau || cfg.tau).toFixed(2) + ' 미만이라 채택하지 않았습니다.';
      if (it.review === 'unassessed' || it.review === 'unassessed-risk-class') return '성분은 확인했지만 이 과제와의 상호작용 근거가 없습니다' + (it.review === 'unassessed-risk-class' ? '(이 과제에서 문제된 약효분류)' : '') + '. 약사 검토가 필요합니다.';
      if (it.review === 'class-suspect') return '프로토콜이 금지하는 계열과 같은 DUR 약효분류이나 성분명으로 확인되지 않았습니다. 계열 해당 여부를 확인합니다.';
      if (it.review === 'route-local') return '점안·연고·크림 등 국소 제형으로 보여 전신 규칙으로 자동 판정하지 않았습니다. 전신 흡수와 계획서 문구를 확인합니다.';
      if (it.review === 'rule-grade') return '계획서 규칙에 걸리지만 금지·주의 등급이 확정되지 않았습니다.';
      return 'DDI 프로파일이 없어 판정하지 않았습니다.';
    }
    if (it.rel === 'permitted') return it.dup ? '같은 성분이 중복 기재됐습니다.' : (it.unassessedPass ? '조정 불필요 · 기전 근거 없이 통과(미평가)' : '조정 불필요');
    var alts = E.alternatives(it.node.id, profile), head = it.rel === 'prohibited' ? '중단 또는 대체 후 재평가.' : '용량 조정·모니터링 또는 대체 검토.';
    if (alts) alts = alts.filter(function (a) { return a.rel === 'permitted' || a.rel === 'caution'; });
    if (!alts || !alts.length) return head + ' 이 과제에서 쓸 수 있는 대체 후보가 없어 처방과 협진이 필요합니다.';
    return head + ' 대체 후보 ' + alts.length + '개와 등가 환산 용량은 아래 “처방 조정 · 대체약”에서 확인합니다.';
  }
  function decisionTable(res) {
    if (!res.items.length) return '<p class="hint">복용약이 입력되지 않았습니다.</p>';
    return '<div class="tbl"><table class="dec"><thead><tr><th>입력 표기</th><th>J1 정규화</th><th>J2 분류 · 기전</th><th>J3 관계 · 규칙</th><th>조치와 사유</th></tr></thead><tbody>' + res.items.map(function (it) {
      var j = it.j1, c1, c2 = '', c3;
      if (j.accepted) c1 = esc((it.nodes && it.nodes.length > 1 ? it.nodes : [it.node]).map(nodeName).join(' + ')) + '<span class="j">' + esc(j.methodLabel || METHOD[j.method]) + ' · ' + j.conf.toFixed(3) + '</span>';
      else c1 = '<span class="chip warn">채택 안 함</span><span class="j">' + E.REASON_KO[j.reason] + (j.id && j.reason !== 'ambiguous' ? ' · 최고 후보 ' + cap(E.node(j.id).en) + ' ' + j.conf.toFixed(3) : '') + (j.tau ? ' · τ ' + j.tau.toFixed(2) : '') + '</span>';
      if (it.node) c2 = esc(it.node.cls) + (mechText(it.node) ? '<span class="j">' + mechText(it.node) + '</span>' : '') + window.DDIUI.layerChips(it) + window.DDIUI.durLine(it.node) + (it.note ? '<span class="j">' + esc(it.note) + '</span>' : '') + (it.node.qt ? '<span class="j">' + window.DDIUI.qtChip(it.node.qt) + '</span>' : '');
      else c2 = '<span class="sub">수행하지 않음</span>';
      if (it.review) c3 = '<span class="chip ' + (it.rel === 'unassessed' ? 'ask' : 'warn') + '">사람 검토</span><span class="j">' + E.REASON_KO[it.review] + '</span>';
      else { var r = REL[it.rel]; c3 = '<span class="chip ' + r[0] + '">' + r[1] + '</span>' + (it.rules.length ? '<span class="j mono">' + it.rules.map(function (x) { return x.id; }).join(', ') + '</span>' : '<span class="j">해당 규칙 없음</span>'); }
      return '<tr><td>' + esc(it.raw) + '</td><td>' + c1 + '</td><td>' + c2 + '</td><td>' + c3 + '</td><td>' + actionText(it, res.profile) + '</td></tr>';
    }).join('') + '</tbody></table></div>';
  }
  var VTEXT = {
    FAIL: function (c) { return '<b>FAIL</b> 금지 약물 ' + c.prohibited + '건. 중단하거나 대체한 뒤 다시 평가해야 합니다.' + (c.review ? ' 사람 검토 항목도 ' + c.review + '건 있습니다.' : ''); },
    REVIEW: function (c) { return '<b>REVIEW</b> 자동 판정하지 않은 항목 ' + c.review + '건. 사람이 확인하기 전에는 통과로 보지 않습니다.'; },
    CONDITIONAL: function (c) { return '<b>CONDITIONAL</b> 주의 약물 ' + c.caution + '건. 용량 조정이나 모니터링 계획을 확인하면 진행할 수 있습니다.'; },
    PASS: function () { return '<b>PASS</b> 모든 표기를 인식했고 금지·주의 규칙에 걸리는 약이 없습니다.'; },
    EMPTY: function () { return '복용약이 입력되지 않았습니다.'; }
  };
  function profileBox(t) {
    var p = E.profileOf(t);
    if (!p) return '<div class="callout bad"><b>DDI 프로파일 미배정</b> IRB 요약에 병용약 규칙이 없어 계획서 본문 확인이 필요합니다. 이 과제는 병용약 단계에서 PASS를 내지 않습니다.</div>';
    var lv = { prohibited: ['bad', '금지'], caution: ['warn', '주의'], review: ['ask', '등급 확인'] };
    return '<div class="rules"><div><span class="type">' + esc(p.name) + '</span><span class="chip na">' + (p.fromIRB ? 'IRB 요약에서 읽은 규칙' : '가상 프로파일') + '</span></div>' +
      (p.desc ? '<p class="hint">' + esc(p.desc) + '</p>' : '') +
      (p.rules.length ? p.rules.map(function (r) { return '<div><span class="chip ' + lv[r.level][0] + '">' + lv[r.level][1] + '</span><span>' + esc(r.label) + '</span><span class="mono sub">' + r.id + '</span></div>'; }).join('') : '<p class="hint">기전 기반 규칙이 없습니다.</p>') +
      (p.unmapped && p.unmapped.length ? '<div class="callout warn">지식베이스로 판정할 수 없는 규칙: ' + p.unmapped.map(esc).join(', ') + '. 이 과제는 자동 PASS를 내지 않습니다.</div>' : '') + '</div>';
  }
  function reportText(t, res, r) {
    var L = [], now = new Date(), c = res.counts;
    var pad = function (x) { return String(x).padStart(2, '0'); };
    L.push('임상시험 적합도 · 병용약 스크리닝 리포트 (프로토타입 · 합성 자료)');
    L.push('작성: ' + now.getFullYear() + '-' + pad(now.getMonth() + 1) + '-' + pad(now.getDate()) + ' ' + pad(now.getHours()) + ':' + pad(now.getMinutes()));
    L.push('과제: ' + t.id + ' ' + t.alias + ' · ' + t.cancer + ' · ' + t.biomarker + ' · ' + t.line);
    if (pt && r) {
      L.push('환자: ' + (pt.id || '입력 환자') + ' · ' + cancerTxt() + ' · ' + (pt.biomarker || '바이오마커 미입력') + ' · ' + (pt.line || '치료선 미입력') + ' · ' + (pt.age || '?') + '세 · ECOG ' + (pt.ecog === '' ? '?' : pt.ecog));
      L.push(''); L.push('[1] 매칭 판정: ' + fin(r).label + ' (' + r.score + '/100)');
      if (r.op) L.push('  운영 상태: ' + r.op);
      r.crit.concat(r.hard, r.labs, r.timing).forEach(function (x) { if (x.st !== 'NA') L.push('  ' + ICON[x.st] + ' ' + x.k + ': ' + x.why); });
      var na = r.crit.concat(r.hard, r.labs, r.timing).filter(function (x) { return x.st === 'NA'; }).map(function (x) { return x.k; });
      if (na.length) L.push('  · 스크리닝에서 확인할 항목: ' + na.join(', '));
    }
    var p = res.profile;
    L.push(''); L.push('[2] 병용약 판정: ' + res.verdict + ' · 금지 ' + c.prohibited + ' / 주의 ' + c.caution + ' / 검토 ' + c.review + ' / 허용 ' + c.permitted);
    L.push('  적용 프로파일: ' + (p ? p.name + (p.fromIRB ? ' (IRB 요약 규칙)' : ' (가상)') : '미배정'));
    if (res.note) L.push('  ' + res.note);
    res.items.forEach(function (it) {
      var j = it.j1, head = '  - ' + it.raw + ' → ';
      if (!j.accepted) head += '채택 안 함 [' + E.REASON_KO[j.reason] + ']' + (j.id && j.reason !== 'ambiguous' ? ' 후보 ' + E.node(j.id).en + ' ' + j.conf.toFixed(3) : '');
      else head += E.node(j.id).en + ' (' + (j.methodLabel || METHOD[j.method]) + ' ' + j.conf.toFixed(3) + ') · ' + (it.review ? '사람 검토 [' + E.REASON_KO[it.review] + ']' : REL[it.rel][1] + (it.rules.length ? ' ' + it.rules.map(function (x) { return x.id; }).join(',') : ''));
      L.push(head);
      if (!it.review && (it.rel === 'prohibited' || it.rel === 'caution')) {
        var ab = window.DDIUI.altBlock(it, p);
        L.push('      현재 용량: ' + (ab.cur || '-'));
        L.push('      대체 후보(이 과제 재검사 · 등가 환산): ' + ab.text);
      }
    });
    L.push(''); L.push('확인: 담당 CRC ____________  연구자 ____________  약사 ____________');
    L.push('대체약 용량은 시연용 참고값입니다. 등가 환산 기준: 항우울제 Hayasaka 2015, PPI Kirchheiner 2009. 그 밖에는 전문가 확인이 필요합니다. QT 주의 표시는 CredibleMeds 추출본에 따른 참고 표시입니다.');
    L.push('본 리포트는 참고 자료이며 최종 판단은 연구자와 약사가 합니다.');
    return L.join('\n');
  }
  // ── 환자 단위 리포트: 1차 과제 적합도(항상) + 2차 병용약 적합도(병용약 확인 후)
  function stamp() { var n = new Date(), p = function (x) { return String(x).padStart(2, '0'); }; return n.getFullYear() + '-' + p(n.getMonth() + 1) + '-' + p(n.getDate()) + ' ' + p(n.getHours()) + ':' + p(n.getMinutes()); }
  function cancerTxt() { return CT.label(pt.cancer) + (pt.cancerNote ? ' (' + pt.cancerNote + ')' : '') + (pt.icd ? ' [' + pt.icd + ']' : ''); }
  function patientLine() { return (pt.id || '입력 환자') + ' · ' + cancerTxt() + ' · ' + (pt.biomarker || '바이오마커 미입력') + ' · ' + (pt.line || '치료선 미입력') + ' · ' + (pt.age || '?') + '세 · ECOG ' + (pt.ecog === '' ? '?' : pt.ecog); }
  var GRPNAME = { go: '매칭 적합', adj: '확인·조정 후 가능', op: '운영상 등록 불가(기준은 충족)', stop: '기준 불충족' };
  function matchReportText() {
    var L = [], by = { go: [], adj: [], op: [], stop: [] };
    results.forEach(function (r) { by[r.grp === 2 ? 'stop' : r.grp === 3 ? 'op' : r.grp === 1 ? 'adj' : 'go'].push(r); });
    L.push('임상시험 과제 적합도 리포트 (1차 · 프로토타입 · 합성 자료)'); L.push('작성: ' + stamp()); L.push('환자: ' + patientLine());
    L.push('검토한 시험 ' + results.length + '개 · 매칭 적합 ' + by.go.length + ' · 확인 후 가능 ' + by.adj.length + ' · 운영상 불가 ' + by.op.length + ' · 기준 불충족 ' + by.stop.length);
    L.push('병용약: ' + (pt.ddi ? '확인함 → 2차 리포트 참조' : '아직 확인하지 않음 (이 리포트의 “매칭 적합”은 병용약 확인 전 결과입니다)'));
    ['go', 'adj', 'op', 'stop'].forEach(function (k) {
      if (!by[k].length) return; L.push(''); L.push('■ ' + GRPNAME[k] + ' (' + by[k].length + ')');
      by[k].forEach(function (r) {
        var t = r.trial; L.push('  ' + t.id + ' ' + t.alias + ' · ' + t.biomarker + ' · ' + t.line + ' · 점수 ' + r.score + '/100' + (r.op ? ' · ' + r.op : '') + ' · 슬롯 ' + (r.slots === null || r.slots === undefined ? '미입력' : r.slots));
        var all = r.crit.concat(r.hard, r.labs, r.timing), bad = all.filter(function (x) { return x.st === 'FAIL'; }), chk = all.filter(function (x) { return x.st === 'REVIEW' || x.st === 'ASK'; }), na = all.filter(function (x) { return x.st === 'NA'; });
        if (bad.length) L.push('    ✗ 불충족: ' + bad.map(function (x) { return x.k + '(' + x.why + ')'; }).join('; '));
        if (chk.length) L.push('    △ 확인 필요: ' + chk.map(function (x) { return x.k + '(' + x.why + ')'; }).join('; '));
        if (!bad.length && !chk.length) L.push('    ✓ 입력된 기준 모두 충족');
        if (na.length && k !== 'stop') L.push('    · 스크리닝에서 확인할 항목: ' + na.map(function (x) { return x.k; }).join(', '));
      });
    });
    L.push(''); L.push('확인: 담당 CRC ____________  연구자 ____________'); L.push('본 리포트는 참고 자료이며 최종 적격성 판단은 연구자가 합니다.');
    return L.join('\n');
  }
  function ddiReportText() {
    var cands = results.filter(function (r) { return r.grp !== 2; }), L = [];
    L.push('병용약 적합도 리포트 (2차 · 프로토타입 · 합성 자료)'); L.push('작성: ' + stamp()); L.push('환자: ' + patientLine());
    L.push('복용약(입력 그대로):'); String(pt.meds || '').split('\n').filter(function (x) { return x.trim(); }).forEach(function (x) { L.push('  ' + x.trim()); });
    var X = window.DDIX; L.push('판정 엔진: DDI v2.6.1 · 기전 근거 ' + ({ both: '시연 CYP 표 + FDA 등급 병행(엄격한 쪽)', fda: 'FDA 등급', orig: '시연 CYP 표' })[X.ENG.evidence] + ' · DUR 미평가 성분 ' + ({ review: '전부 검토', guarded: '위험 분류만 검토', pass: '통과' })[X.ENG.policy]);
    L.push(''); L.push('■ 후보 시험별 판정 (' + cands.length + '개)');
    cands.forEach(function (r) { var d = r.ddi, c = d.counts; L.push('  ' + r.trial.id + ' ' + r.trial.alias + ' → ' + d.verdict + ' · 금지 ' + c.prohibited + ' / 주의 ' + c.caution + ' / 검토 ' + c.review + ' / 허용 ' + c.permitted + ' · ' + (profName(r.trial) || 'DDI 프로파일 미배정') + ' · 종합: ' + fin(r).label); if (d.note) L.push('    ' + d.note); });
    cands.forEach(function (r) {
      var d = r.ddi, p = d.profile; if (!d.items || !d.items.length) return;
      L.push(''); L.push('■ ' + r.trial.id + ' ' + r.trial.alias + ' 상세 (' + d.verdict + ')');
      d.items.forEach(function (it) {
        var j = it.j1, head = '  - ' + it.raw + ' → ';
        if (!j.accepted) head += '채택 안 함 [' + (E.REASON_KO[j.reason] || j.reason) + ']' + (j.id && j.reason !== 'ambiguous' ? ' 후보 ' + E.node(j.id).en + ' ' + j.conf.toFixed(3) : '');
        else head += E.node(j.id).en + ' (' + (j.methodLabel || j.method) + ') · ' + (it.review ? '사람 검토 [' + (E.REASON_KO[it.review] || it.review) + ']' : REL[it.rel][1] + (it.rules.length ? ' ' + it.rules.map(function (x) { return x.id; }).join(',') : ''));
        L.push(head); if (it.note) L.push('      ' + it.note);
        if (!it.review && (it.rel === 'prohibited' || it.rel === 'caution')) { var ab = window.DDIUI.altBlock(it, p); L.push('      현재 용량: ' + (ab.cur || '-')); L.push('      대체 후보(이 과제 재검사 · 등가 환산): ' + ab.text); }
      });
    });
    L.push(''); L.push('대체약 용량은 시연용 참고값입니다. 등가 환산 기준: 항우울제 Hayasaka 2015, PPI Kirchheiner 2009. 그 밖에는 전문가 확인이 필요합니다. QT 주의는 CredibleMeds 추출본에 따른 참고 표시입니다.');
    L.push('확인: 담당 CRC ____________  연구자 ____________  약사 ____________'); L.push('본 리포트는 참고 자료이며 최종 판단은 연구자와 약사가 합니다.');
    return L.join('\n');
  }
  function openPatientReport() {
    if (!pt || !pt.cancer) return;
    var nm = E.parseList(pt.meds).length;
    $('dr-title').textContent = '환자 적합도 리포트'; $('dr-sub').textContent = patientLine();
    $('dr-body').innerHTML =
      '<div class="row" style="margin-bottom:10px"><button type="button" class="btn pri" data-gov="report">리포트 출력 화면 열기 (인쇄 · PDF · Word)</button></div>' +
      '<div class="panel"><h2>1차 · 과제 적합도<button type="button" class="btn sm" data-copy="rep1" style="margin-left:auto">복사</button></h2><div class="pb"><pre id="rep1">' + esc(matchReportText()) + '</pre></div></div>' +
      '<div class="panel"><h2>2차 · 병용약 적합도' + (pt.ddi ? '<button type="button" class="btn sm" data-copy="rep2" style="margin-left:auto">복사</button>' : '') + '</h2><div class="pb">' +
      (pt.ddi ? '<pre id="rep2">' + esc(ddiReportText()) + '</pre>' : '<p class="hint">병용약을 아직 확인하지 않았습니다.' + (nm ? ' 입력된 복용약 ' + nm + '개로 후보 시험의 병용금기를 확인하면 이 자리에 2차 리포트가 만들어집니다.</p><div class="row"><button type="button" class="btn pri" data-ddirep="1">후보 시험 병용약 확인하고 2차 리포트 만들기</button></div>' : ' 환자 정보에 복용약을 입력한 뒤 병용약 확인을 켜면 2차 리포트가 만들어집니다.</p>')) + '</div></div>';
    $('drawer').classList.add('on'); $('scrim').classList.add('on'); renderCtx(true); $('dr-close').focus();
  }
  function openDrawer(t, res, r) {
    $('dr-title').textContent = t.id + ' · ' + t.alias + ' 병용약 판정 근거';
    $('dr-sub').textContent = t.moa + ' · ' + t.cancer + ' · ' + t.biomarker;
    $('dr-body').innerHTML =
      '<div class="verdict ' + res.verdict + '">' + VTEXT[res.verdict](res.counts) + (res.note ? '<br>' + esc(res.note) : '') + '</div>' +
      '<div class="panel"><h2>적용한 규칙</h2><div class="pb">' + profileBox(t) + '</div></div>' +
      '<div class="panel"><h2>약제별 판정 기록</h2>' + decisionTable(res) + '</div>' +
      window.DDIUI.adjustPanel(res) +
      '<div class="panel"><h2>리포트<button type="button" class="btn sm" id="dr-copy" style="margin-left:auto">복사</button></h2><div class="pb"><pre id="dr-report">' + esc(reportText(t, res, r)) + '</pre></div></div>';
    $('drawer').classList.add('on'); $('scrim').classList.add('on');
    renderCtx(true);
    $('dr-close').focus();
  }
  function closeDrawer() { $('drawer').classList.remove('on'); $('scrim').classList.remove('on'); renderCtx(); }
  $('dr-close').addEventListener('click', closeDrawer); $('scrim').addEventListener('click', closeDrawer);
  document.addEventListener('keydown', function (ev) { if (ev.key === 'Escape') closeDrawer(); });
  $('dr-body').addEventListener('click', function (ev) {
    if (ev.target.dataset && ev.target.dataset.gov) { $('drawer').classList.remove('on'); $('scrim').classList.remove('on'); go(ev.target.dataset.gov); return; }
    if (ev.target.dataset && ev.target.dataset.ddirep) { $('p-ddi').checked = true; pt = readForm(keepId()); runMatch(); openPatientReport(); var r2 = $('rep2'); if (r2) r2.scrollIntoView({ block: 'start' }); return; }
    if (ev.target.dataset && ev.target.dataset.copy) {
      var bb = ev.target, tx = $(bb.dataset.copy).textContent, dn = function (ok) { if (!ok) { var rg = document.createRange(); rg.selectNodeContents($(bb.dataset.copy)); var sl = getSelection(); sl.removeAllRanges(); sl.addRange(rg); } bb.textContent = ok ? '복사했습니다' : '글을 선택해 두었습니다 · Ctrl+C'; setTimeout(function () { bb.textContent = '복사'; }, 2200); };
      try { navigator.clipboard.writeText(tx).then(function () { dn(true); }, function () { dn(false); }); } catch (e) { dn(false); }
      return;
    }
    if (ev.target.id !== 'dr-copy') return;
    var b = ev.target, t = $('dr-report').textContent;
    var done = function (ok) { b.textContent = ok ? '복사했습니다' : '복사 실패 · 직접 선택하세요'; setTimeout(function () { b.textContent = '복사'; }, 1800); };
    try { navigator.clipboard.writeText(t).then(function () { done(true); }, function () { done(false); }); } catch (e) { done(false); }
  });

  // ---------------- 과제 레지스트리
  function renderRegistry() {
    var q = $('reg-q').value.trim().toLowerCase();
    $('reg-body').innerHTML = D.TRIALS.filter(function (t) { return !q || (t.id + t.name + t.alias + t.cancer + t.biomarker).toLowerCase().indexOf(q) >= 0; }).map(function (t) {
      return '<tr class="click ' + (t.id === regSel ? 'sel' : '') + '" data-id="' + t.id + '"><td class="mono">' + t.id + '</td><td>' + esc(t.alias) + '<div class="sub">' + esc(t.cancer) + ' · ' + esc(t.biomarker) + '</div></td><td>' + profChip(t) + '</td><td>' + (t.slots === null || t.slots === undefined ? '<span class="chip ask">대기</span>' : t.slots) + '</td></tr>';
    }).join('');
    renderRegDetail();
  }
  function renderRegDetail() {
    var t = trial(regSel); if (!t) { $('reg-detail').innerHTML = ''; return; }
    var c = t.crit, labs = E.LABDEF.filter(function (d) { return c.labs && c.labs[d[0]] !== null && c.labs[d[0]] !== undefined; }).map(function (d) { return d[1] + ' ' + (d[2] === 'min' ? '≥' : '≤') + ' ' + c.labs[d[0]]; }).join(' · ');
    var cs = D.COHORTS[t.id];
    var h = '<h2><span class="mono">' + t.id + '</span>' + esc(t.alias) + '<span class="chip na">' + (t.imported ? 'IRB 요약 등록 · ' + esc(t.source.version || '') : '가상 기준') + '</span></h2><div class="pb">';
    h += '<p>' + esc(t.name) + '<span class="sub"> · ' + esc(t.moa) + '</span></p>';
    h += '<div class="kv"><div><span>암종</span>' + esc(t.cancer) + '</div><div><span>바이오마커</span>' + esc(t.biomarker) + (t.bmAll ? ' (모두 충족)' : '') + '</div><div><span>치료선</span>' + esc(t.line) + '</div>' +
      '<div><span>나이</span>' + (c.ageMin || '?') + '세 이상' + (c.ageMax ? ' ' + c.ageMax + '세 이하' : '') + '</div><div><span>ECOG</span>' + (c.ecogMax === null || c.ecogMax === undefined ? '미기재' : '0–' + c.ecogMax) + '</div>' +
      '<div><span>뇌전이</span>' + (c.brain === 'none' ? '제외' : c.brain === 'treated' ? '치료 후 안정만 허용' : '미기재') + '</div><div><span>측정 병변</span>' + (c.measurable ? '필요' : '불요/미기재') + '</div>' +
      '<div><span>Washout</span>' + (c.washoutWeeks ? c.washoutWeeks + '주' : '해당 없음/미기재') + '</div><div><span>조직 요건</span>' + (c.tissue ? '있음' : '없음/미기재') + '</div></div>';
    h += '<p class="sub">검사수치 기준: ' + (labs || '미기재') + '</p>';
    h += '<div class="row"><b style="font-size:14.5px">운영</b>' + statusChip(t) + '<button type="button" class="btn sm" data-act="toggle">' + (t.status === 'open' ? '마감으로 변경' : '모집 재개') + '</button>';
    if (cs) h += cs.map(function (x, i) { return '<span class="stepper sub">코호트 ' + x.id + ' ' + x.cancer + ' <button type="button" class="btn sm" data-act="cdec" data-i="' + i + '" aria-label="슬롯 줄이기">−</button><b>' + x.slots + '</b><button type="button" class="btn sm" data-act="cinc" data-i="' + i + '" aria-label="슬롯 늘리기">+</button></span>'; }).join('');
    else h += '<span class="stepper sub">잔여 슬롯 <button type="button" class="btn sm" data-act="dec" aria-label="슬롯 줄이기">−</button><b>' + (t.slots === null || t.slots === undefined ? '미입력' : t.slots) + '</b><button type="button" class="btn sm" data-act="inc" aria-label="슬롯 늘리기">+</button></span>';
    h += '</div></div>';
    h += '<h2 style="border-top:1px solid var(--line)">DDI 프로파일</h2><div class="pb">' + profileBox(t) + '</div>';
    h += '<h2 style="border-top:1px solid var(--line)">이 과제 규칙으로 예시 실행</h2><div class="pb"><div class="row">' + E.SCEN.map(function (s) { return '<button type="button" class="btn sm ' + (scen.kind === s[0] ? 'on' : '') + '" data-scen="' + s[0] + '">' + s[1] + '</button>'; }).join('') + '</div>' +
      '<textarea id="scen-text" rows="6" spellcheck="false" aria-label="예시 복용약 목록" placeholder="예시를 고르거나 약 목록을 직접 입력하세요.">' + esc(scen.text) + '</textarea><div id="scen-out"></div>' +
      '<div class="row"><button type="button" class="btn pri" data-act="fit">이 과제에 맞는 환자 예시로 매칭 실행</button><span class="hint">환자 적합도 화면으로 이동합니다.</span></div></div>';
    $('reg-detail').innerHTML = h;
    renderScen();
  }
  function renderScen() {
    var t = trial(regSel), box = $('scen-out'); if (!box) return;
    if (!scen.text.trim()) { box.innerHTML = ''; return; }
    var res = E.screen(scen.text, E.profileOf(t), cfg);
    box.innerHTML = '<div class="verdict ' + res.verdict + '" style="margin-bottom:10px">' + VTEXT[res.verdict](res.counts) + (res.note ? '<br>' + esc(res.note) : '') + '</div>' + decisionTable(res);
  }
  $('reg-q').addEventListener('input', renderRegistry);
  $('reg-body').addEventListener('click', function (ev) { var tr = ev.target.closest('tr[data-id]'); if (tr) { regSel = tr.dataset.id; scen = { kind: null, text: '' }; renderRegistry(); } });
  $('reg-detail').addEventListener('input', function (ev) { if (ev.target.id === 'scen-text') { scen.text = ev.target.value; scen.kind = null; renderScen(); } });
  $('reg-detail').addEventListener('click', function (ev) {
    var t = trial(regSel), s = ev.target.closest('[data-scen]'), a = ev.target.closest('[data-act]');
    if (s) { scen.kind = s.dataset.scen; scen.text = E.scenario(t, scen.kind).text; renderRegDetail(); return; }
    if (!a) return;
    var act = a.dataset.act, cs = D.COHORTS[t.id];
    if (act === 'fit') { var p = E.patientFor(t); pinId = false; $('p-ex').value = ''; loadPatient(p); go('patient'); return; }
    if (act === 'toggle') t.status = t.status === 'open' ? 'closed' : 'open';
    if (act === 'inc') t.slots = (t.slots || 0) + 1;
    if (act === 'dec') t.slots = Math.max(0, (t.slots || 0) - 1);
    if (act === 'cinc' || act === 'cdec') { var x = cs[+a.dataset.i]; x.slots = Math.max(0, x.slots + (act === 'cinc' ? 1 : -1)); t.slots = cs.reduce(function (z, y) { return z + y.slots; }, 0); }
    renderRegistry(); if (pt && pt.cancer) runMatch();
  });

  // ---------------- 자체 점검
  // ---------------- 검증 · 엔진: ① 과제 매칭 엔진 (구조 + 그 자리 검증) → ② 병용약 엔진(DDIUI)
  var MV = null;
  var LAYERS = [
    ['L0 입력 정규화', '암종 계층(국가암등록 24개 구분 + 혈액암 세분, ICD-10 코드 자동 선택) · 바이오마커 토큰화(유전자/변이형, 양성·음성·야생형, CPS·TPS 수치, RAS 계열) · 치료선', '표기를 비교할 수 있는 형태로'],
    ['L1 핵심 기준 5종', '암종 10 · 바이오마커 40 · 치료선 20 · 나이 15 · ECOG 15 (합 100)', 'PASS / REVIEW / ASK / FAIL'],
    ['L2 Hard-stop 4종', '뇌전이(치료 후 안정·미치료·LMD) · 측정 병변 · HBV/HCV/HIV · 자가면역·이식', '점수 없음, 탈락 여부만'],
    ['L3 검사수치 8종', 'ANC · PLT · Hb · AST/ALT · Bilirubin · CrCl · LVEF · QTcF', '경계(허용폭 안)는 REVIEW(재검 확인)'],
    ['L4 시점 · 검체', 'Washout(마지막 치료 후 일수) · 보관 조직', '남은 일수 표시 · 조직 없음은 생검 필요(REVIEW)'],
    ['L5 운영 상태', '모집 상태 · 잔여 슬롯 · 코호트 슬롯', '적격성과 분리한 “운영상 등록 불가”'],
    ['L6 종합 · 정렬', '그룹 = FAIL 있음 → 기준 불충족 / 운영 사유 → 운영상 불가 / REVIEW·ASK → 확인 후 가능 / 그 외 → 매칭 적합', '점수는 그룹 안의 순서에만 사용'],
    ['L7 병용약 (선택)', 'DDI v2.6.1 — 기준 불충족 시험은 판정하지 않음', '아래 ② 참조'],
    ['L8 IRB 요약 추출', '결정적 규칙(LLM 없음) — 번호·단계·암종·바이오마커·치료선·나이·ECOG·검사수치·washout·병용금지', '못 찾으면 “미기재”, 애매하면 “확인 필요”, 개인정보 줄은 버림']
  ];
  function pct(a, b) { return b ? (a === b ? '100' : (100 * a / b).toFixed(1)) : '-'; }
  function matchCheckHtml() {
    if (!MV || MV.nt !== D.TRIALS.length) { MV = window.MatchVal.run(); MV.nt = D.TRIALS.length; }
    var R = MV, inv = R.v3.inv, invBad = inv.reduce(function (s, x) { return s + x.bad; }, 0);
    var cls = function (a, b) { return a === b ? 'ok' : 'bad'; };
    var tolRows = E.LABDEF.map(function (d) { var t = E.LABTOL[d[0]]; return '<tr><td>' + d[1] + '</td><td>' + (d[2] === 'min' ? '하한(≥)' : '상한(≤)') + '</td><td>' + (t ? '<b>' + esc(t.note) + '</b>' : '기준값의 ±10%') + '</td></tr>'; }).join('');
    return '<h2 class="sect">① 과제 매칭 엔진</h2>' +
      '<div class="stats"><div class="stat ' + cls(R.v1.ok, R.v1.n) + '"><b>' + R.v1.ok + '/' + R.v1.n + '</b><span>V1 자기 매칭</span></div>' +
      '<div class="stat ' + cls(R.v2.ok, R.v2.n) + '"><b>' + R.v2.ok.toLocaleString() + '/' + R.v2.n.toLocaleString() + '</b><span>V2 기준 변형 시험</span></div>' +
      '<div class="stat ' + (invBad ? 'bad' : 'ok') + '"><b>' + invBad + '</b><span>V3 불변식 위반 (' + inv.length + '종)</span></div>' +
      '<div class="stat ' + cls(R.v4.ok, R.v4.n) + '"><b>' + R.v4.ok + '/' + R.v4.n + '</b><span>V4 IRB 추출 항목</span></div>' +
      '<div class="stat ' + (R.v5.diff.length ? 'warn' : 'ok') + '"><b>' + R.v5.diff.length + '</b><span>V5 예시 환자 결과 변화</span></div></div>' +
      '<div class="panel"><h2>매칭 엔진 구조 (기술 층)<button type="button" class="btn sm" data-mv="rerun" style="margin-left:auto">검증 다시 실행</button></h2><div class="tbl"><table><thead><tr><th>층</th><th>내용</th><th>판정 방식</th></tr></thead><tbody>' +
      LAYERS.map(function (l) { return '<tr><td><b>' + l[0] + '</b></td><td>' + esc(l[1]) + '</td><td>' + esc(l[2]) + '</td></tr>'; }).join('') + '</tbody></table></div>' +
      '<div class="pb"><p class="hint">상태 5종 — PASS 충족 · REVIEW 경계·애매(사람 확인) · ASK 핵심 기준 미입력 · FAIL 불충족 · NA 선택 항목 미확인(스크리닝에서 확인, 그룹 판정에 쓰지 않음). 검증 ' + R.ms + ' ms.</p></div></div>' +
      '<div class="panel"><h2>V2 기준 변형 시험 — 맞춤 환자의 기준 하나만 바꿨을 때 예상대로 바뀌는가</h2><div class="tbl"><table><thead><tr><th>변형</th><th>검사</th><th>일치</th></tr></thead><tbody>' +
      R.v2.cat.map(function (c) { return '<tr><td>' + esc(c.name) + '</td><td>' + c.n + '</td><td' + (c.ok < c.n ? ' style="color:var(--ink);font-weight:700"' : '') + '>' + c.ok + ' (' + pct(c.ok, c.n) + '%)</td></tr>'; }).join('') + '</tbody></table></div>' +
      (R.v2.fails.length ? '<div class="pb"><p class="hint" style="color:var(--ink)">' + R.v2.fails.map(esc).join('<br>') + '</p></div>' : '') + '</div>' +
      '<div class="panel"><h2>V3 불변식 — 설계 원칙이 모든 경우에 지켜지는가 (환자 ' + R.v3.patients + '명)</h2><div class="tbl"><table><thead><tr><th></th><th>원칙</th><th>검사</th><th>위반</th></tr></thead><tbody>' +
      inv.map(function (i) { return '<tr><td class="mono">' + i.id + '</td><td>' + esc(i.name) + '</td><td>' + i.n + '</td><td' + (i.bad ? ' style="color:var(--ink);font-weight:700"' : '') + '>' + i.bad + '</td></tr>'; }).join('') + '</tbody></table></div>' +
      (R.v3.ex.length ? '<div class="pb"><p class="hint" style="color:var(--ink)">' + R.v3.ex.map(esc).join('<br>') + '</p></div>' : '') + '</div>' +
      '<div class="panel"><h2>V4 IRB 요약 추출 — 원문을 읽고 만든 정답표 대비</h2><div class="tbl"><table><thead><tr><th>예시</th><th>항목</th><th>일치</th><th>틀린 항목</th></tr></thead><tbody>' +
      R.v4.rows.map(function (r) { return '<tr><td>' + esc(r.label) + '</td><td>' + r.n + '</td><td>' + r.ok + '</td><td>' + (r.miss.length ? '<span style="color:var(--ink)">' + esc(r.miss.join(', ')) + '</span>' : '-') + '</td></tr>'; }).join('') + '</tbody></table></div>' +
      '<div class="pb"><p class="hint">개인정보(연구자·연락처·연구비·기간) 미보관 ' + R.v4.pii + '/' + R.v4.piiN + ' · 원문에 없는 값을 추정해 채운 경우 ' + R.v4.guess + '/' + R.v4.guessN + '. 정답표는 예시 원문에서 사람이 작성했으나 예시 자체가 이 파서와 함께 만들어진 합성 문서라 실제 IRB 문서 정확도를 뜻하지 않습니다.</p></div></div>' +
      '<div class="panel"><h2>검사수치 경계 허용폭</h2><div class="tbl"><table><thead><tr><th>검사</th><th>방향</th><th>경계(REVIEW) 범위</th></tr></thead><tbody>' + tolRows + '</tbody></table></div>' +
      '<div class="pb"><p class="hint">기준값을 넘었지만 허용폭 안이면 “경계 · 재검 확인”(REVIEW), 밖이면 FAIL. QTcF·LVEF 는 절대값이 임상 의미를 가져 별도 허용폭을 둡니다(잠정값 — 기관 기준으로 확정 필요).</p></div></div>' +
      '<div class="panel"><h2>V5 예시 환자 회귀</h2><div class="pb"><p class="hint">예시 환자 ' + R.v5.patients + '명 × 후보 과제 ' + R.v5.pairs + '쌍의 그룹을 고정해 두고 비교합니다. ' + (R.v5.diff.length ? '<b style="color:var(--ink)">달라진 판정: ' + esc(R.v5.diff.join(' · ')) + '</b> — 의도한 변경이면 기준을 갱신하세요.' : '변화 없음.') + (R.v5.added ? ' IRB 로 새로 등록한 과제가 후보에 ' + R.v5.added + '건 추가되었습니다(변화로 세지 않음).' : '') + '</p></div></div>' +
      '<div class="panel"><div class="pb"><p class="hint"><b>해석 주의</b> — V1–V5 는 엔진이 정한 규칙(명세)대로 동작하는지 보는 시험입니다. 합성 과제 40개 · 합성 환자 기준이며 임상 정확도(실제 환자에서 연구자 판단과 일치하는 정도)는 아직 측정하지 않았습니다. 그 검증은 실제 스크리닝 기록(가명처리)과 연구자·약사 판정을 비교하는 후향 연구가 필요합니다.</p></div></div>' +
      '<h2 class="sect">② 병용약 판정 엔진</h2>';
  }
  function renderCheck() {
    window.DDIUI.renderCheck();
    var el = $('v-check'), vh = el.querySelector('.vh');
    vh.querySelector('h1').textContent = '검증 · 엔진';
    vh.querySelector('p').textContent = '과제 매칭 엔진과 병용약 판정 엔진의 구조와 검증 결과입니다. 검증은 이 화면을 열 때 그 자리에서 다시 실행됩니다. 병용약 설정을 바꾸면 환자 적합도 판정이 바로 다시 계산됩니다.';
    vh.insertAdjacentHTML('afterend', matchCheckHtml());
  }
  $('v-check').addEventListener('click', function (ev) {
    if (ev.target.closest('[data-mv]')) { MV = null; renderCheck(); return; }
    var b = ev.target.closest('[data-eng]'); if (!b) return;
    var X = window.DDIX, k = b.dataset.eng;
    if (b.dataset.val) X.ENG[k] = b.dataset.val; else X.ENG[k] = !X.ENG[k];
    renderCheck(); if (pt && pt.cancer) runMatch();
  });

  // ---------------- 근거와 한계
  $('about').innerHTML =
    '<h3>이 플랫폼이 하는 일</h3><ul>' +
    '<li>환자 정보를 한 번 입력하면 40개 합성 시험에서 등록 가능한 시험을 찾고, 기준마다 충족·확인·불충족 사유를 보여 줍니다. 모집 마감·슬롯 소진은 「운영상 등록 불가」로 따로 표시합니다(ARTCMS 원고의 operational ineligibility).</li>' +
    '<li>후보 시험마다 같은 복용약 목록을 그 과제의 DDI 프로파일로 판정합니다. 판정 엔진은 DDI v2.6.1(논문 J1–J4 구현 + 식약처 DUR 품목정보 + FDA 예시표)입니다.</li>' +
    '<li>처방전 캡처를 넣으면 이 기기 안에서 글씨를 읽어 복용약 칸에 넣습니다(사람 확인 후).</li>' +
    '<li>금지·주의 약은 대체 후보를 같은 과제 규칙으로 다시 검사하고, 등가 환산 용량을 보여 줍니다.</li>' +
    '<li>IRB 계획서 요약을 붙여넣어 과제를 만들거나 변경 승인을 반영할 수 있습니다.</li></ul>' +
    '<h3>과제 매칭 판정 원칙</h3><ul>' +
    '<li><b>모르면 탈락시키지 않습니다.</b> 입력하지 않은 선택 항목(검사수치·hard-stop·washout)은 NA(스크리닝에서 확인)로 두고 FAIL을 만들지 않습니다. 핵심 기준(바이오마커·치료선·나이·ECOG)이 비어 있으면 ASK로 두어 「확인 후 가능」에 넣습니다. 종양 불문 과제도 바이오마커를 아직 모르면 목록에 남깁니다.</li>' +
    '<li><b>경계와 애매함은 사람에게 넘깁니다.</b> 검사수치가 기준 근처(기본 ±10%, QTcF ±10 ms, LVEF ±5 %p — 잠정값)이거나, 유전자명 오타가 의심되거나, 환자가 암종 세부 유형만 모르거나, 「재발/불응」처럼 치료 차수가 숫자로 정해지지 않으면 REVIEW 입니다.</li>' +
    '<li><b>적격성과 운영을 나눕니다.</b> 모집 마감·슬롯 소진은 기준 불충족이 아니라 「운영상 등록 불가」입니다(ARTCMS 원고의 operational ineligibility).</li>' +
    '<li><b>점수는 판정이 아닙니다.</b> 그룹은 FAIL·운영 사유·REVIEW/ASK 유무로만 정하고, 100점 점수(암종 10 · 바이오마커 40 · 치료선 20 · 나이 15 · ECOG 15)는 같은 그룹 안의 순서에만 씁니다.</li>' +
    '<li><b>결정적이고 설명 가능합니다.</b> 같은 입력은 항상 같은 결과이며 모든 판정에 이유 문장이 붙습니다. LLM 을 실행 중에 쓰지 않습니다.</li>' +
    '<li><b>암종은 계층으로 봅니다.</b> 시험 조건이 상위 분류(예: 혈액암)면 하위 유형(AML·DLBCL 등) 환자도 후보입니다. 반대로 시험은 세부 유형인데 환자가 상위 분류만 알면 REVIEW 입니다.</li>' +
    '<li>이 원칙들은 「검증 · 엔진」 화면의 불변식 시험(V3)과 기준 변형 시험(V2)으로 매번 다시 확인합니다.</li></ul>' +
    '<h3>과제 매칭의 한계</h3><ul>' +
    '<li>과제 40개와 환자는 합성 자료입니다. 실제 스크리닝 기록과 연구자 판정을 비교한 임상 정확도는 측정하지 않았습니다.</li>' +
    '<li>계획서 원문의 자유 서술 기준(「연구자 판단상 적절한 장기 기능」, 이전 치료 약제 계열 제한 등)은 일부만 다룹니다. IRB 요약 추출에서 잡히지 않은 줄은 「추가 확인 항목」으로 남깁니다.</li>' +
    '<li>치료선은 「1차 / 2차 / 2차 이상 / 재발·불응」 표기에 의존합니다. 계획서마다 정의(이전 치료 횟수 vs 현재 차수)가 달라 REVIEW가 생길 수 있습니다.</li>' +
    '<li>바이오마커 동의어·변이 표기는 내장 사전 범위 안에서만 인식합니다. 처음 보는 유전자명은 오타 의심(REVIEW) 또는 불일치로 처리합니다.</li>' +
    '<li>QTcF·LVEF 경계 허용폭은 잠정값입니다(QTcF는 ICH E14 의 약 10 ms 규제 우려 역치를 차용). 기관 기준으로 확정이 필요합니다.</li></ul>' +
    '<h3>환자 풀 · Ongoing · Archive</h3><ul>' +
    '<li>세 화면의 환자·과제·반응·이상사례는 모두 <b>합성 자료</b>입니다(고정된 규칙으로 만들어 매번 같은 값). 실제 환자 정보를 넣지 않습니다.</li>' +
    '<li><b>환자 풀</b>의 “대기 시험 · 현재 판정”은 저장된 값이 아니라 지금 과제 기준으로 매칭 엔진이 다시 계산한 결과입니다. 기준이 바뀌어 더 이상 맞지 않는 대기는 「기준 불충족」으로 드러납니다.</li>' +
    '<li><b>Ongoing</b>은 진행 과제 10개, <b>Archive</b>는 종료 과제 20개의 예시입니다. 종료 과제는 매칭 대상이 아닙니다.</li>' +
    '<li>무진행 기간은 1st dose 부터 PD 확인일까지이며, PD 가 없으면 마지막 평가일에서 중도절단합니다(Kaplan–Meier). 과제 안에서만 계산하고 과제끼리 합산하지 않습니다. 운영 요약이며 유효성 결과가 아닙니다.</li>' +
    '<li>화면에서 추가한 대기 등록·환자 추가는 저장되지 않으며 화면을 닫으면 사라집니다.</li></ul>' +
    '<h3>병용약 판정 원칙</h3><ul>' +
    '<li>인식하지 못했거나(J1 미채택) 근거가 없는 약은 PASS가 아니라 검토로 보냅니다. 채택 임계값 0.85, 마진 0.10, 한글 표기 0.90.</li>' +
    '<li>약 이름은 DUR 제품명·한글 성분명·영문 성분명·상품명·오타·라틴→한글 음차로 인식합니다. 점안·연고·크림 등 국소 제형은 전신 규칙으로 자동 판정하지 않고 검토로 보냅니다.</li>' +
    '<li>CYP·수송체 기전은 FDA 예시표 등급과 시연 CYP 표를 함께 보고, 다르면 엄격한 쪽을 적용하며 차이를 표시합니다.</li>' +
    '<li>DUR에만 있는 성분은 기전 근거가 없으므로, 이 과제에서 문제된 약효분류에 속하면 검토로 보냅니다. 약효분류 추론은 [245]·[142] 분류와 성분명 어간이 함께 맞을 때만 등급을 올립니다.</li>' +
    '<li>프로파일이 없거나 지식베이스로 판정할 수 없는 계획서 규칙이 있는 과제는 자동 PASS를 내지 않습니다.</li></ul>' +
    '<h3>대체약 용량</h3><ul>' +
    '<li>등가 환산은 기준 문헌이 있는 계열만 계산합니다: 항우울제(Hayasaka Y, et al. J Affect Disord 2015;180:179–184, fluoxetine 40 mg 등가), PPI(Kirchheiner J, et al. Eur J Clin Pharmacol 2009;65:19–31, omeprazole 대비 상대 역가). 두 문헌 모두 저자가 참고용이며 임상 판단이 필요하다고 밝힙니다.</li>' +
    '<li>그 밖의 대체 조합은 “전문가 확인 필요”로 표시하고 일반 성인 용량 범위(원 시연본 대체약표, 시연용)만 보여 줍니다. 환산값이 일반 범위를 벗어나면 함께 표시합니다. 현재 1일 용량(1회량 × 횟수)을 읽지 못하면 환산하지 않습니다.</li>' +
    '<li>QT 주의 표시는 CredibleMeds 추출본(Known/Possible/Conditional Risk)에 따른 참고이며 판정에 쓰지 않습니다. 이용 조건 확인 전이므로 배포본에서는 뺍니다. QT 규칙 판정은 가안의 14개 성분 표시만 씁니다(전체 목록 연결은 다음 단계).</li></ul>' +
    '<h3>들어 있지 않은 것</h3><ul>' +
    '<li>40개 시험의 선정 기준과 DDI 프로파일은 모두 가상이며 실제 허가사항·계획서와 다를 수 있습니다.</li>' +
    '<li>DUR 병용금기 쌍(시판약끼리)은 시험약에 적용되지 않아 범위에서 뺐습니다. 용량 기준 금기(예: 프레드니손 10 mg/일 초과)는 아직 판정에 쓰지 않습니다.</li>' +
    '<li>처방전 글씨 읽기는 합성 이미지로만 시험했습니다. 실제 촬영본·손글씨는 검증하지 않았습니다.</li>' +
    '<li>모든 수치는 합성 목록 기준이며 실제 처방 데이터로 검증하지 않았습니다. 슬롯과 등록 내용은 화면을 닫으면 사라지고, 병원 시스템과 연결되어 있지 않습니다.</li></ul>';

  // ---------------- IRB 요약 등록
  var IG = [
    { title: '과제 식별', keys: [['irbNo', 'IRB 과제번호'], ['protocolNo', '계획서 번호'], ['version', '계획서 버전'], ['title', '과제명'], ['phase', '단계'], ['sponsor', '의뢰자'], ['drug', '시험약'], ['moa', 'MoA 분류'], ['target', '본원 목표 인원']] },
    { title: '매칭 기준', keys: [['cancer', '암종'], ['biomarker', '바이오마커'], ['line', '치료선'], ['age', '나이'], ['ecog', 'ECOG']] },
    { title: 'Hard-stop과 일정', keys: [['brain', '뇌전이'], ['measurable', '측정 병변'], ['viral', '바이러스'], ['immune', '자가면역·이식'], ['washout', '이전 치료 washout'], ['tissue', '조직 요건']] }
  ];
  var ILABEL = {}; IG.forEach(function (g) { g.keys.forEach(function (k) { ILABEL[k[0]] = k[1]; }); });
  var IREQ = ['title', 'cancer', 'line'];
  var ip = null, iedit = {}, iconf = {}, iddi = false, iafter = '';
  function icur(k) { return iedit[k] !== undefined ? iedit[k] : ip.fields[k].v; }
  function istat(k) { var f = ip.fields[k]; if (iedit[k] !== undefined) return iedit[k].trim() ? 'manual' : 'missing'; if (f.st === 'review') return iconf[k] ? 'confirmed' : 'review'; return f.st; }
  var ICHIP = { ok: ['ok', '추출'], review: ['warn', '확인 필요'], confirmed: ['ok', '확인함'], manual: ['ask', '직접 입력'], missing: ['ask', '미기재'] };
  function ichip(k) {
    var st = istat(k); if (IREQ.indexOf(k) >= 0 && st === 'missing') return '<span class="chip bad">필수 · 입력 필요</span>';
    var c = ICHIP[st];
    return (st === 'review' || st === 'confirmed') ? '<button type="button" class="chip ' + c[0] + ' act" data-confirm="' + k + '">' + c[1] + '</button>' : '<span class="chip ' + c[0] + '">' + c[1] + '</span>';
  }
  function iexisting() {
    var pn = icur('protocolNo').trim(), irb = icur('irbNo').trim(), hit = null;
    D.TRIALS.forEach(function (t) { if (t.source && ((pn && t.source.protocolNo === pn) || (irb && t.source.irbNo === irb))) hit = t; });
    return hit;
  }
  function irbRun() { ip = P.parse($('irb-src').value); iedit = {}; iconf = {}; iddi = false; irbRenderAll(); }
  function irbRenderAll() {
    if (!ip) return;
    $('irb-lines').innerHTML = ip.lines.map(function (L) {
      if (L.role === 'blank') return '<div class="ln blank"></div>';
      var tag = L.role === 'used' ? '반영' : L.role === 'dropped' ? '제외 · ' + L.reason : L.role === 'uncaptured' ? '원문 보관' : '';
      return '<div class="ln ' + L.role + '" id="iln-' + L.i + '"><span class="no">' + (L.i + 1) + '</span><span class="tx">' + esc(L.text) + '</span>' + (tag ? '<span class="tg">' + tag + '</span>' : '') + '</div>';
    }).join('');
    var c = ip.counts;
    $('irb-legend').textContent = '반영 ' + c.used + '줄 · 원문 보관 ' + c.uncaptured + '줄 · 제외 ' + c.dropped + '줄 (연구자 인적사항·연락처·연구비 등은 저장하지 않음)';
    var h = '';
    IG.forEach(function (g) {
      h += '<section class="grp"><h3>' + g.title + '</h3>' + g.keys.map(function (k) {
        var f = ip.fields[k[0]], note = '';
        if (f.i !== null) { var src = ip.lines[f.i].text.trim(); note = '<button type="button" class="ev" data-line="' + f.i + '">근거 ' + (f.i + 1) + '행 · ' + esc(src.length > 56 ? src.slice(0, 56) + '…' : src) + '</button>'; }
        if (f.why) note += '<span class="why">' + esc(f.why) + '</span>';
        return '<div class="frow"><label for="if-' + k[0] + '">' + k[1] + '</label><div><input type="text" id="if-' + k[0] + '" data-key="' + k[0] + '" value="' + esc(icur(k[0])) + '" placeholder="' + (IREQ.indexOf(k[0]) >= 0 ? '직접 입력' : '기재 없음') + '" autocomplete="off">' + (note ? '<div class="note">' + note + '</div>' : '') + '</div><div class="st" id="ist-' + k[0] + '">' + ichip(k[0]) + '</div></div>';
      }).join('') + '</section>';
    });
    h += '<section class="grp"><h3>검사수치 기준</h3>' + (ip.labs.length ? '<div class="labs">' + ip.labs.map(function (l) { return '<button type="button" class="lab" data-line="' + l.i + '"><b>' + l.name + '</b>' + esc(l.v) + '</button>'; }).join('') + '</div>' : '<p class="hint">요약에 검사수치 기준이 없습니다.</p>') + '</section>';
    var d = ip.ddi, gc = function (g) { return g === '금지' ? 'bad' : g === '주의' ? 'warn' : 'ask'; };
    h += '<section class="grp"><h3>병용약 규칙과 DDI 프로파일</h3>' + (d.types.length ? '<div class="row" style="margin-bottom:8px">' + d.types.map(function (t) { return '<span class="type">' + esc(t) + '</span>'; }).join('') + '</div>' : '');
    if (d.rules.length) h += '<div class="rules">' + d.rules.map(function (r) { return '<div><span class="chip ' + gc(r.grade) + '">' + r.grade + '</span><span>' + esc(r.label) + '</span><button type="button" class="ev" data-line="' + r.i + '">근거 ' + (r.i + 1) + '행</button></div>'; }).join('') + '</div>';
    if (d.status === 'missing') h += '<div class="callout bad" style="margin-top:8px"><b>프로파일 미배정</b> ' + (d.pointer ? '요약에는 계획서 본문을 참조하라고만 적혀 있습니다.' : '요약에 병용약 항목이 없습니다.') + ' 이 상태로 등록하면 병용약 단계에서 PASS를 내지 않습니다.' + (d.candidate ? ' 유형 후보(MoA로 추정, 규칙 미확인): ' + esc(d.candidate) : '') + '</div>';
    else if (d.status === 'review') h += '<div class="callout warn" style="margin-top:8px">분류하지 못했거나 등급이 불분명한 규칙이 있습니다. <button type="button" class="chip ' + (iddi ? 'ok' : 'warn') + ' act" id="iddi">' + (iddi ? '확인함' : '확인 필요') + '</button></div>';
    h += '</section>';
    $('irb-draft').innerHTML = h;
    irbGate();
  }
  function iproblems() {
    var out = [];
    if (!icur('irbNo').trim() && !icur('protocolNo').trim()) out.push('IRB 과제번호 또는 계획서 번호');
    IREQ.forEach(function (k) { if (!icur(k).trim()) out.push(ILABEL[k] + ' 입력'); });
    Object.keys(ILABEL).forEach(function (k) { if (istat(k) === 'review') out.push(ILABEL[k] + ' 확인'); });
    if (ip.ddi.status === 'review' && !iddi) out.push('병용약 규칙 확인');
    return out;
  }
  function irbGate() {
    var n = { ok: 0, review: 0, missing: 0 };
    Object.keys(ILABEL).forEach(function (k) { var s = istat(k); if (s === 'review') n.review++; else if (s === 'missing') n.missing++; else n.ok++; });
    $('irb-sum').textContent = '추출·확정 ' + n.ok + ' · 확인 필요 ' + n.review + ' · 미기재 ' + n.missing;
    var btn = $('irb-reg'), msg = $('irb-gate');
    if (!$('irb-src').value.trim()) { btn.disabled = true; btn.textContent = '등록'; msg.textContent = '요약 글을 붙여넣거나 예시를 불러오세요.'; return; }
    var pr = iproblems(), ex = iexisting(), ver = icur('version').trim();
    if (ex && ex.source.version === ver) { btn.disabled = true; btn.textContent = '이미 등록된 버전'; msg.innerHTML = '<b>' + ex.id + '</b>에 같은 계획서 버전이 등록돼 있습니다.'; return; }
    btn.textContent = ex ? ex.id + ' 갱신 (' + (ex.source.version || '?') + ' → ' + (ver || '?') + ')' : 'T' + String(nextNo).padStart(3, '0') + '로 신규 등록';
    btn.disabled = pr.length > 0;
    msg.innerHTML = pr.length ? '등록 전 남은 일 ' + pr.length + '건: ' + pr.map(esc).join(' · ') : (ex ? '변경 승인으로 인식했습니다.' : '등록할 수 있습니다.') + ' 슬롯은 등록 후 레지스트리에서 입력합니다.';
  }
  var RMAP = { cyp3a_inh_s: ['S3I'], cyp3a_ind_s: ['S3D'], cyp3a_inh_m: ['M3I'], cyp3a_ind_m: ['M3D'], ppi: ['PPI'], h2: ['H2'], qt: ['QT'], transporter: ['PGP'], steroid: ['STER'], immunosupp: ['CNI', 'MTOR', 'AMI'], anticoag: ['COAG'] };
  function num(s) { var m = String(s || '').replace(/,/g, '').match(/\d+(\.\d+)?/); return m ? parseFloat(m[0]) : null; }
  function fromIRB(id) {
    var d = ip.ddi, labs = {};
    ip.labs.forEach(function (l) {
      var v = num(l.v); if (v === null) return;
      if (l.name === 'ANC') labs.anc = v > 100 ? v / 1000 : v;
      else if (l.name === 'Platelet') labs.plt = v >= 1000 ? v / 1000 : v;
      else if (l.name === 'Hb') labs.hb = v; else if (l.name === 'AST/ALT') labs.ast = v; else if (l.name === 'Bilirubin') labs.bili = v;
      else if (l.name === 'CrCl') labs.crcl = v; else if (l.name === 'LVEF') labs.lvef = v; else if (l.name === 'QTc') labs.qtc = v;
    });
    var age = icur('age').match(/\d+/g) || [], ecog = icur('ecog').match(/\d/g), wo = icur('washout').match(/(\d+)\s*(주|일)/), brain = icur('brain');
    var bm = icur('biomarker'), all = bm.indexOf(' + ') >= 0, cat = { 'Cell therapy': 'Cell' }[icur('moa')] || icur('moa') || 'Targeted';
    var profile = null;
    if (d.status !== 'missing') {
      var rules = [], unmapped = [];
      d.rules.forEach(function (r) {
        var keys = RMAP[r.key];
        if (!keys) { unmapped.push(r.label.length > 26 ? r.label.slice(0, 26) + '…' : r.label); return; }
        var lv = r.grade === '금지' ? 'prohibited' : r.grade === '주의' ? 'caution' : 'review';
        keys.forEach(function (k) { var R = D.RULES[k]; rules.push({ id: R.id, label: R.label, test: R.test, level: lv }); });
      });
      profile = { name: d.types.join(' + ') || 'IRB 추출 규칙', desc: '', rules: rules, unmapped: unmapped, fromIRB: true };
    }
    return {
      id: id, name: icur('title'), alias: icur('protocolNo') || icur('irbNo'), cancer: icur('cancer'), biomarker: all ? bm.replace(/ \+ /g, '/') : bm, bmAll: all, line: icur('line'),
      slots: null, status: 'open', moa: icur('drug'), enrolled: 0, target: num(icur('target')) || 0, moaCat: cat, imported: true, profile: profile,
      crit: { ageMin: age[0] ? +age[0] : 19, ageMax: age[1] ? +age[1] : null, ecogMax: ecog ? Math.max.apply(null, ecog.map(Number)) : null, labs: labs,
        washoutWeeks: wo ? (wo[2] === '주' ? +wo[1] : Math.ceil(+wo[1] / 7)) : null, tissue: !!icur('tissue').trim(), brain: /허용/.test(brain) ? 'treated' : /제외/.test(brain) ? 'none' : 'unknown',
        measurable: /필요/.test(icur('measurable')), io: cat === 'IO' || cat === 'Cell', hepTox: cat === 'Targeted' || cat === 'ADC' || cat === 'Chemo' },
      source: { irbNo: icur('irbNo'), protocolNo: icur('protocolNo'), version: icur('version') },
      memo: ip.lines.filter(function (L) { return L.role === 'uncaptured'; }).map(function (L) { return L.text.trim(); })
    };
  }
  function idiff(a, b) {
    var pr = function (t) { var p = E.profileOf(t); return p ? p.rules.map(function (r) { return r.label + '(' + (r.level === 'prohibited' ? '금지' : r.level === 'caution' ? '주의' : '확인') + ')'; }).join(', ') : '미배정'; };
    var lb = function (t) { return E.LABDEF.filter(function (d) { return t.crit.labs[d[0]] !== undefined && t.crit.labs[d[0]] !== null; }).map(function (d) { return d[1] + ' ' + t.crit.labs[d[0]]; }).join(', '); };
    var g = [['계획서 버전', function (t) { return t.source.version; }], ['암종', function (t) { return t.cancer; }], ['바이오마커', function (t) { return t.biomarker; }], ['치료선', function (t) { return t.line; }],
      ['나이', function (t) { return t.crit.ageMin + '–' + (t.crit.ageMax || '상한 없음'); }], ['ECOG', function (t) { return '0–' + t.crit.ecogMax; }], ['본원 목표 인원', function (t) { return String(t.target); }], ['검사수치', lb], ['병용약 규칙', pr]];
    return g.map(function (x) { return { label: x[0], from: x[1](a), to: x[1](b) }; }).filter(function (x) { return x.from !== x.to; });
  }
  $('irb-ex').innerHTML = IEX.map(function (e) { return '<button type="button" class="btn sm" data-ex="' + e.id + '">' + e.label + '</button>'; }).join('');
  $('irb-ex').addEventListener('click', function (ev) {
    var b = ev.target.closest('[data-ex]'); if (!b) return;
    IEX.forEach(function (e) { if (e.id === b.dataset.ex) $('irb-src').value = e.text; });
    Array.prototype.forEach.call($('irb-ex').children, function (x) { x.classList.toggle('on', x === b); });
    irbRun();
  });
  var it = null;
  $('irb-src').addEventListener('input', function () { clearTimeout(it); it = setTimeout(irbRun, 180); });
  $('irb-draft').addEventListener('input', function (ev) { var k = ev.target.dataset.key; if (!k) return; iedit[k] = ev.target.value; $('ist-' + k).innerHTML = ichip(k); irbGate(); });
  $('irb-draft').addEventListener('click', function (ev) {
    var c = ev.target.closest('[data-confirm]');
    if (c) { var k = c.dataset.confirm; iconf[k] = !iconf[k]; $('ist-' + k).innerHTML = ichip(k); irbGate(); return; }
    if (ev.target.id === 'iddi') { iddi = !iddi; ev.target.className = 'chip ' + (iddi ? 'ok' : 'warn') + ' act'; ev.target.textContent = iddi ? '확인함' : '확인 필요'; irbGate(); return; }
    var l = ev.target.closest('[data-line]');
    if (l) { var old = document.querySelector('.ln.focus'); if (old) old.classList.remove('focus'); var el = $('iln-' + l.dataset.line); if (el) { el.classList.add('focus'); $('irb-lines').scrollTop = Math.max(0, el.offsetTop - $('irb-lines').offsetTop - 60); } }
  });
  $('irb-reg').addEventListener('click', function () {
    if (iproblems().length) return;
    var ex = iexisting(), t, html;
    if (ex) {
      t = fromIRB(ex.id); t.slots = ex.slots; t.status = ex.status;
      var ch = idiff(ex, t); D.TRIALS[D.TRIALS.indexOf(ex)] = t;
      html = '<div class="callout ok"><b>' + t.id + '</b>을(를) ' + esc(t.source.version) + '로 갱신했습니다. 바뀐 항목 ' + ch.length + '건. 기준이 바뀌었으므로 대기 환자를 다시 매칭해야 합니다.</div>' +
        ch.map(function (c) { return '<div class="chg"><span>' + c.label + '</span><del>' + esc(c.from || '없음') + '</del><ins>' + esc(c.to || '없음') + '</ins></div>'; }).join('');
    } else {
      t = fromIRB('T' + String(nextNo++).padStart(3, '0')); D.TRIALS.push(t);
      html = '<div class="callout ok"><b>' + t.id + '</b>을(를) 등록했습니다. 슬롯을 입력하기 전에는 「운영상 등록 불가 · 슬롯 미입력」으로 표시됩니다.</div>';
    }
    regSel = t.id; scen = { kind: null, text: '' };
    html += '<div class="row"><button type="button" class="btn" data-go="registry">레지스트리에서 보기 · 슬롯 입력</button><button type="button" class="btn pri" data-go="fit">이 과제에 맞는 환자 예시로 매칭 실행</button></div>';
    $('irb-after').hidden = false; $('irb-after').innerHTML = html;
    fillFilters(); irbGate(); if (pt && pt.cancer) runMatch();
  });
  $('irb-after').addEventListener('click', function (ev) {
    var b = ev.target.closest('[data-go]'); if (!b) return;
    if (b.dataset.go === 'fit') { pinId = false; $('p-ex').value = ''; loadPatient(E.patientFor(trial(regSel))); go('patient'); } else go('registry');
  });

  // ---------------- 리포트 출력 (사이드바) : 서식 있는 문서 미리보기 → 인쇄·PDF / HTML / Word / 텍스트 저장
  var ROPT = { scope: 'cand', crit: true, ddi: true, alt: true, sign: true, note: '', author: '' };
  var DOC_CSS = '.rdoc{font-family:"Pretendard","Noto Sans KR","Malgun Gothic",system-ui,sans-serif;color:#000;background:#fff;font-size:10.5pt;line-height:1.5}' +
    '.rdoc h1{font-size:16pt;margin:0 0 2px}.rdoc .sub{color:#000;font-size:9pt}.rdoc h2{font-size:12pt;margin:18px 0 6px;padding-bottom:3px;border-bottom:2px solid #1f5f57;color:#000;break-after:avoid}' +
    '.rdoc h3{font-size:10.5pt;margin:12px 0 4px;break-after:avoid}.rdoc table{border-collapse:collapse;width:100%;margin:4px 0 8px;break-inside:auto}.rdoc th,.rdoc td{border:1px solid #bbb;padding:4px 6px;vertical-align:top;text-align:left;font-size:9.5pt}' +
    '.rdoc th{background:#eef3f2;font-weight:700}.rdoc tr{break-inside:avoid}.rdoc .meta td{border:none;padding:1px 10px 1px 0}.rdoc .meta td:first-child{color:#000;white-space:nowrap}' +
    '.rdoc .sum{display:flex;gap:6px;flex-wrap:wrap;margin:8px 0}.rdoc .sum div{border:1px solid #bbb;border-radius:4px;padding:4px 10px;font-size:9pt}.rdoc .sum b{font-size:12pt;display:block}' +
    '.rdoc .v{display:inline-block;padding:0 6px;border-radius:3px;font-weight:700;font-size:9pt;border:1px solid}.rdoc .v.bad{color:#000;border-color:#a11d1d}.rdoc .v.warn{color:#000;border-color:#8a5300}.rdoc .v.ask{color:#000;border-color:#3e4a9a}.rdoc .v.ok{color:#000;border-color:#1d6b3a}.rdoc .v.na{color:#000;border-color:#999}' +
    '.rdoc ul{margin:2px 0;padding-left:18px}.rdoc .note{border:1px solid #bbb;background:#f7f7f5;padding:6px 10px;font-size:9pt;margin-top:8px}.rdoc .sign{display:flex;gap:18px;margin-top:20px;flex-wrap:wrap}.rdoc .sign div{flex:1 1 150px;border-top:1px solid #333;padding-top:4px;font-size:9pt}' +
    '.rdoc .mono{font-family:ui-monospace,Consolas,monospace;font-size:8.5pt}.rdoc .pgbrk{break-before:page}';
  (function () { var st = document.createElement('style'); st.textContent = DOC_CSS; document.head.appendChild(st); })();
  var STC = { FAIL: ['bad', '✗'], REVIEW: ['warn', '△'], ASK: ['ask', '?'], PASS: ['ok', '✓'], NA: ['na', '·'] };
  var VC = { FAIL: 'bad', REVIEW: 'warn', CONDITIONAL: 'ask', PASS: 'ok', EMPTY: 'na', SKIP: 'na' };
  function vtag(cls, t) { return '<span class="v ' + cls + '">' + esc(t) + '</span>'; }
  function reportScope() {
    return results.filter(function (r) { return ROPT.scope === 'all' ? true : ROPT.scope === 'cand' ? r.grp !== 2 : r.trial.id === ROPT.scope; });
  }
  function docHTML() {
    if (!pt || !pt.cancer) return '';
    var X = window.DDIX, rs = reportScope(), cands = rs.filter(function (r) { return r.grp !== 2; }), H = [];
    var by = { go: 0, adj: 0, op: 0, stop: 0 }; results.forEach(function (r) { by[r.grp === 2 ? 'stop' : r.grp === 3 ? 'op' : r.grp === 1 ? 'adj' : 'go']++; });
    var meds = String(pt.meds || '').split('\n').map(function (x) { return x.trim(); }).filter(Boolean);
    H.push('<div class="rdoc"><h1>임상시험 적합도 리포트</h1><div class="sub">프로토타입 · 합성 자료 · 1차 과제 적합도' + (pt.ddi && ROPT.ddi ? ' + 2차 병용약 적합도' : '') + '</div>');
    H.push('<table class="meta"><tr><td>환자</td><td><b>' + esc(pt.id || '입력 환자') + '</b> · ' + esc(cancerTxt()) + ' · ' + esc(pt.biomarker || '바이오마커 미입력') + ' · ' + esc(pt.line || '치료선 미입력') + ' · ' + esc(pt.age || '?') + '세 · ECOG ' + esc(pt.ecog === '' ? '?' : pt.ecog) + '</td></tr>' +
      '<tr><td>작성</td><td>' + stamp() + (ROPT.author ? ' · ' + esc(ROPT.author) : '') + '</td></tr><tr><td>범위</td><td>' + (ROPT.scope === 'all' ? '전체 시험 ' + results.length + '개' : ROPT.scope === 'cand' ? '후보 시험 ' + cands.length + '개 (기준 불충족 ' + by.stop + '개는 요약표만)' : '선택 시험 ' + esc(ROPT.scope)) + '</td></tr>' +
      '<tr><td>병용약</td><td>' + (pt.ddi ? '확인함 · DDI v2.6.1 · 근거 ' + ({ both: '시연 CYP 표 + FDA 등급(엄격한 쪽)', fda: 'FDA 등급', orig: '시연 CYP 표' })[X.ENG.evidence] : '<b>확인하지 않음</b> — 아래 “매칭 적합”은 병용약 확인 전 결과') + '</td></tr></table>');
    H.push('<div class="sum"><div><b>' + results.length + '</b>검토 시험</div><div><b>' + by.go + '</b>매칭 적합</div><div><b>' + by.adj + '</b>확인·조정 후 가능</div><div><b>' + by.op + '</b>운영상 등록 불가</div><div><b>' + by.stop + '</b>기준 불충족</div>' +
      (pt.ddi ? '<div><b>' + results.filter(function (r) { return r.grp !== 2 && r.ddi.verdict === 'FAIL'; }).length + '</b>병용약 FAIL</div><div><b>' + results.filter(function (r) { return r.grp !== 2 && r.ddi.verdict === 'PASS'; }).length + '</b>병용약 PASS</div>' : '') + '</div>');
    // 1차 요약표 (항상 전체)
    H.push('<h2>1. 과제 적합도 (1차)</h2><table><thead><tr><th>시험</th><th>대상</th><th>점수</th><th>1차 판정</th><th>불충족 · 확인 필요</th>' + (pt.ddi ? '<th>병용약</th>' : '') + '<th>종합</th></tr></thead><tbody>');
    var list = ROPT.scope === 'all' || ROPT.scope === 'cand' ? results : rs;
    list.forEach(function (r) {
      var t = r.trial, all = r.crit.concat(r.hard, r.labs, r.timing), bad = all.filter(function (x) { return x.st === 'FAIL' || x.st === 'REVIEW' || x.st === 'ASK'; });
      var g = r.grp === 2 ? ['bad', '기준 불충족'] : r.grp === 3 ? ['na', '운영상 불가'] : r.grp === 1 ? ['warn', '확인 후 가능'] : ['ok', '매칭 적합'];
      H.push('<tr><td><b class="mono">' + t.id + '</b><br>' + esc(t.alias) + '</td><td>' + esc(t.biomarker) + '<br><span class="sub">' + esc(t.line) + ' · 슬롯 ' + (t.slots == null ? '미입력' : t.slots) + (r.op ? ' · ' + esc(r.op) : '') + '</span></td><td>' + r.score + '</td><td>' + vtag(g[0], g[1]) + '</td><td>' +
        (bad.length ? bad.map(function (x) { return STC[x.st][1] + ' ' + esc(x.k) + ' <span class="sub">(' + esc(x.why) + ')</span>'; }).join('<br>') : '✓ 입력된 기준 충족') + '</td>' +
        (pt.ddi ? '<td>' + (r.grp === 2 ? '<span class="sub">해당 없음</span>' : vtag(VC[r.ddi.verdict], r.ddi.verdict) + '<br><span class="sub">금지 ' + r.ddi.counts.prohibited + ' · 주의 ' + r.ddi.counts.caution + ' · 검토 ' + r.ddi.counts.review + '</span>') + '</td>' : '') +
        '<td>' + esc(fin(r).label) + '</td></tr>');
    });
    H.push('</tbody></table>');
    if (ROPT.crit) {
      var det = rs.filter(function (r) { return r.grp !== 2 || ROPT.scope !== 'cand'; });
      if (det.length) H.push('<h3>기준별 상세</h3>');
      det.forEach(function (r) {
        var all = r.crit.concat(r.hard, r.labs, r.timing);
        H.push('<table><thead><tr><th colspan="3">' + r.trial.id + ' ' + esc(r.trial.alias) + ' · ' + esc(r.trial.name || '') + '</th></tr><tr><th style="width:26%">기준</th><th style="width:12%">결과</th><th>근거</th></tr></thead><tbody>' +
          all.map(function (x) { var s = STC[x.st]; return '<tr><td>' + esc(x.k) + '</td><td>' + vtag(s[0], s[1] + ' ' + (x.st === 'NA' ? '스크리닝 확인' : x.st)) + '</td><td>' + esc(x.why) + '</td></tr>'; }).join('') + '</tbody></table>');
      });
    }
    // 2차
    if (ROPT.ddi) {
      H.push('<h2 class="' + (ROPT.crit ? 'pgbrk' : '') + '">2. 병용약 적합도 (2차)</h2>');
      if (!pt.ddi) H.push('<p>병용약을 확인하지 않았습니다. ' + (meds.length ? '입력된 복용약 ' + meds.length + '개 — 화면 위 “병용약 확인하고 다시 작성”을 누르면 이 절이 채워집니다.' : '복용약이 입력되지 않았습니다.') + '</p>');
      else {
        H.push('<h3>복용약 (입력 원문)</h3><ul>' + meds.map(function (m) { return '<li>' + esc(m) + '</li>'; }).join('') + '</ul>');
        cands.forEach(function (r) {
          var d = r.ddi, p = d.profile;
          H.push('<h3>' + r.trial.id + ' ' + esc(r.trial.alias) + ' — ' + vtag(VC[d.verdict], d.verdict) + ' <span class="sub">' + esc(profName(r.trial) || 'DDI 프로파일 미배정') + ' · 종합: ' + esc(fin(r).label) + '</span></h3>' + (d.note ? '<div class="sub">' + esc(d.note) + '</div>' : ''));
          if (!d.items || !d.items.length) { H.push('<p class="sub">판정할 복용약 없음</p>'); return; }
          H.push('<table><thead><tr><th>입력</th><th>인식 성분 (방법)</th><th>판정</th><th>규칙 · 근거</th></tr></thead><tbody>');
          var alts = [];
          d.items.forEach(function (it) {
            var j = it.j1, nm, vv, why;
            if (!j.accepted) { nm = '<span class="sub">채택 안 함</span>'; vv = vtag('ask', '사람 검토'); why = (E.REASON_KO[j.reason] || j.reason) + (j.id && j.reason !== 'ambiguous' ? ' · 후보 ' + E.node(j.id).en + ' ' + j.conf.toFixed(3) : ''); }
            else {
              nm = esc(E.node(j.id).en) + '<br><span class="sub">' + esc(j.methodLabel || j.method) + '</span>';
              if (it.review) { vv = vtag('ask', '사람 검토'); why = E.REASON_KO[it.review] || it.review; }
              else { vv = vtag(REL[it.rel][0], REL[it.rel][1]); why = (it.rules.length ? '<span class="mono">' + it.rules.map(function (x) { return esc(x.id); }).join(', ') + '</span> ' : ''); }
              if (!it.review && (it.rel === 'prohibited' || it.rel === 'caution')) alts.push(it);
            }
            H.push('<tr><td>' + esc(it.raw) + '</td><td>' + nm + '</td><td>' + vv + '</td><td>' + why + (it.note ? '<div class="sub">' + esc(it.note) + '</div>' : '') + '</td></tr>');
          });
          H.push('</tbody></table>');
          if (ROPT.alt && alts.length) {
            H.push('<table><thead><tr><th>조정 대상 (현재 1일 용량)</th><th>대체 후보</th><th>이 과제 재검사</th><th>등가 환산 용량</th><th>일반 성인 범위 · 참고</th></tr></thead><tbody>');
            alts.forEach(function (it) {
              var dose = X.parseDose(it.raw), cur = dose && dose.daily != null ? dose.daily + ' mg/day' : (dose && dose.why ? dose.why : '용량 미기재'), all = E.alternatives(it.node.id, p) || [];
              // 재검사에서 허용·주의로 나온 후보만 싣는다. 금지·미평가는 빼고 사유를 적는다.
              var al = all.filter(function (a) { return a.rel === 'permitted' || a.rel === 'caution'; }), cut = all.filter(function (a) { return a.rel !== 'permitted' && a.rel !== 'caution'; });
              var cutTxt = cut.length ? '<div class="sub">이 과제에서 쓸 수 없어 뺀 후보 ' + cut.length + '개: ' + esc(cut.map(function (a) { return a.id + '(' + (REL[a.rel] || REL.unassessed)[1] + ')'; }).join(', ')) + '</div>' : '';
              if (!al.length) { H.push('<tr><td>' + esc(it.node.en) + '<br><span class="sub">' + esc(cur) + '</span></td><td colspan="4">' + (cut.length ? '이 과제에서 쓸 수 있는 대체 후보 없음' : '계열 내 대체 후보 없음') + ' → 처방의·약사 협진' + cutTxt + '</td></tr>'); return; }
              al.forEach(function (a, k) {
                var q = X.equiv(it.node.id, a.id, dose ? dose.daily : null, a.range), rr = REL[a.rel] || REL.unassessed;
                H.push('<tr>' + (k ? '' : '<td rowspan="' + al.length + '"><b>' + esc(it.node.en) + '</b><br><span class="sub">' + esc(cur) + '</span>' + cutTxt + '</td>') + '<td>' + esc(a.id) + '</td><td>' + vtag(rr[0], rr[1]) + '</td><td>' +
                  (q.value != null ? '≈ <b>' + q.value + ' mg/day</b><div class="sub">' + esc(q.ref || '') + '</div>' + (q.out ? '<div>' + vtag('warn', '범위 밖 · 전문가 확인') + '</div>' : '') : vtag('warn', '전문가 확인 필요') + '<div class="sub">' + esc(q.why || '') + '</div>') +
                  '</td><td>' + esc(a.range || '정보 없음') + (a.qt ? '<div class="sub">QT 주의(참고 ' + esc(a.qt) + ')</div>' : '') + '</td></tr>');
              });
            });
            H.push('</tbody></table>');
          }
        });
      }
    }
    H.push('<div class="note">본 리포트는 연구자·약사의 판단을 돕는 참고 자료이며 최종 적격성 및 처방 판단을 대신하지 않습니다. 등가 환산 기준: 항우울제 Hayasaka 2015, PPI Kirchheiner 2009 — 그 밖에는 전문가 확인 필요. QT 표시는 CredibleMeds 추출본에 따른 참고. 매칭은 입력된 정보 기준이며 입력되지 않은 기준은 스크리닝에서 확인합니다.' + (ROPT.note ? '<br><b>메모:</b> ' + esc(ROPT.note) : '') + '</div>');
    if (ROPT.sign) H.push('<div class="sign"><div>담당 CRC</div><div>연구자</div>' + (pt.ddi && ROPT.ddi ? '<div>약사</div>' : '') + '<div>확인일</div></div>');
    H.push('</div>');
    return H.join('');
  }
  function docText() { var d = document.createElement('div'); d.innerHTML = docHTML().replace(/<\/(tr|h1|h2|h3|li|p|div)>/g, '</$1>\n').replace(/<\/t[dh]>/g, ' | </td>').replace(/<br>/g, ' '); return d.textContent.replace(/\n{3,}/g, '\n\n').trim(); }
  function docTitle() { return '적합도리포트_' + (pt.id || '환자') + '_' + stamp().slice(0, 10); }
  function docStandalone() { return '<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>' + esc(docTitle()) + '</title><style>@page{size:A4;margin:15mm}body{margin:0;padding:12mm;background:#fff}' + DOC_CSS + '</style></head><body>' + docHTML() + '</body></html>'; }
  // ── 저장 경로: 아티팩트 화면은 downloads 기능(확인 창), 그 밖(브라우저에서 직접 연 파일)은 내려받기 링크
  var DL = null;
  function dlCap() {
    if (DL) return DL;
    DL = (window.claude && window.claude.use) ? Promise.race([window.claude.use('downloads'), new Promise(function (r) { setTimeout(function () { r(null); }, 4000); })]).catch(function () { return null; }) : Promise.resolve(null);
    return DL;
  }
  function anchorSave(name, data) {
    var url = URL.createObjectURL(data instanceof Blob ? data : new Blob([data])), a = document.createElement('a');
    a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
  }
  function saveOut(name, data) {
    var msg = $('rp-msg');
    return dlCap().then(function (dl) {
      if (!dl) { anchorSave(name, data); msg.innerHTML = '<b>' + esc(name) + '</b> 내려받기를 요청했습니다.'; return; }
      msg.innerHTML = '<b>' + esc(name) + '</b> — 화면에 뜨는 저장 확인 창에서 “저장”을 누르세요.';
      return dl.save({ filename: name, data: data }).then(function () { msg.innerHTML = '<b>' + esc(name) + '</b> 을(를) 저장했습니다.'; }, function (e) {
        var c = e && e.code;
        msg.textContent = c === 'declined' ? '저장을 취소했습니다.' : c === 'rate_limited' ? '이미 열린 저장 창이 있습니다. 잠시 뒤 다시 누르세요.' : '이 화면에서는 파일 저장을 쓸 수 없습니다(' + (c || 'unavailable') + '). “본문 선택” 후 복사해 Word·한글에 붙여 넣으세요.';
      });
    });
  }
  // ── 라이브러리(같은 아티팩트 안 파일)는 PDF 저장을 누를 때만 읽는다
  function loadScript(src) { return new Promise(function (ok, no) { var s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = function () { no(new Error(src + ' 를 읽지 못함')); }; document.head.appendChild(s); }); }
  var LIBS = null;
  function pdfLibs() { if (!LIBS) LIBS = (window.html2canvas ? Promise.resolve() : loadScript('vendor-html2canvas.js')).then(function () { return window.jspdf ? null : loadScript('vendor-jspdf.js'); }); return LIBS; }
  // ── PDF: 리포트를 A4 폭으로 그린 뒤, 표 행·제목 경계에서만 쪽을 나눈다(행이 잘리지 않게)
  function makePdf() {
    return pdfLibs().then(function () {
      var host = document.createElement('div'), W = 720;
      host.style.cssText = 'position:fixed;left:-10000px;top:0;width:' + W + 'px;background:#fff;padding:0';
      host.innerHTML = docHTML(); document.body.appendChild(host);
      var top0 = host.getBoundingClientRect().top, pageH = Math.floor(W * 273 / 186), cuts = [], forced = [];
      Array.prototype.forEach.call(host.querySelectorAll('tr, h1, h2, h3, li, p, .sum, .sign, .note, table.meta, .sub'), function (e) { var r = e.getBoundingClientRect(); cuts.push(Math.round(r.top - top0)); cuts.push(Math.round(r.bottom - top0)); });
      Array.prototype.forEach.call(host.querySelectorAll('.pgbrk'), function (e) { forced.push(Math.round(e.getBoundingClientRect().top - top0) - 4); });
      var total = Math.ceil(host.scrollHeight); cuts = cuts.filter(function (x) { return x > 0 && x < total; }).sort(function (a, b) { return a - b; });
      var pages = [], y = 0;
      while (y < total - 2) {
        var lim = y + pageH, f = forced.filter(function (x) { return x > y + 40 && x <= lim; })[0];
        var end = f !== undefined ? f : (lim >= total ? total : (cuts.filter(function (x) { return x > y + pageH * 0.5 && x <= lim; }).pop() || lim));
        pages.push([y, end]); y = end;
      }
      return window.html2canvas(host, { scale: 2, backgroundColor: '#ffffff', logging: false, width: W, windowWidth: W }).then(function (cv) {
        host.remove();
        var J = window.jspdf.jsPDF, pdf = new J({ unit: 'mm', format: 'a4', orientation: 'p' }), k = cv.width / W;
        pages.forEach(function (p, i) {
          var h = p[1] - p[0], c = document.createElement('canvas'); c.width = cv.width; c.height = Math.ceil(h * k);
          var g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(cv, 0, Math.floor(p[0] * k), cv.width, c.height, 0, 0, c.width, c.height);
          if (i) pdf.addPage();
          pdf.addImage(c.toDataURL('image/jpeg', 0.92), 'JPEG', 12, 12, 186, h * 186 / W);
          pdf.setFontSize(8); pdf.setTextColor(120); pdf.text((i + 1) + ' / ' + pages.length, 198, 290, { align: 'right' });
        });
        return pdf.output('blob');
      }, function (e) { host.remove(); throw e; });
    });
  }
  // ── zip(저장 방식, 압축 없음)
  var CRC = (function () { var t = []; for (var n = 0; n < 256; n++) { var c = n; for (var k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  function crc32(u) { var c = 0xFFFFFFFF; for (var i = 0; i < u.length; i++) c = CRC[(c ^ u[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
  function zip(files) {
    var enc = new TextEncoder(), parts = [], central = [], off = 0;
    files.forEach(function (f) {
      var name = enc.encode(f[0]), data = typeof f[1] === 'string' ? enc.encode(f[1]) : f[1], crc = crc32(data);
      var h = new DataView(new ArrayBuffer(30)); h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint32(14, crc, true); h.setUint32(18, data.length, true); h.setUint32(22, data.length, true); h.setUint16(26, name.length, true);
      parts.push(new Uint8Array(h.buffer), name, data);
      var c = new DataView(new ArrayBuffer(46)); c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true); c.setUint32(16, crc, true); c.setUint32(20, data.length, true); c.setUint32(24, data.length, true); c.setUint16(28, name.length, true); c.setUint32(42, off, true);
      central.push(new Uint8Array(c.buffer), name); off += 30 + name.length + data.length;
    });
    var csize = central.reduce(function (s, x) { return s + x.length; }, 0), e = new DataView(new ArrayBuffer(22));
    e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, csize, true); e.setUint32(16, off, true);
    return new Blob(parts.concat(central, [new Uint8Array(e.buffer)]), { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
  }
  // ── Word(.docx): 리포트 화면(DOM)을 WordprocessingML 로 직접 옮긴다(표·제목·색 유지, Word·한글·LibreOffice 호환)
  function xe(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  var VCOL = { bad: 'A11D1D', warn: '8A5300', ask: '3E4A9A', ok: '1D6B3A', na: '666666' };
  function wRun(text, p) {
    var pr = (p.b ? '<w:b/>' : '') + (p.color ? '<w:color w:val="' + p.color + '"/>' : '') + (p.sz ? '<w:sz w:val="' + p.sz + '"/><w:szCs w:val="' + p.sz + '"/>' : '') + (p.mono ? '<w:rFonts w:ascii="Consolas" w:hAnsi="Consolas"/>' : '');
    return text.split('\n').map(function (t, i) { return (i ? '<w:r><w:br/></w:r>' : '') + (t ? '<w:r>' + (pr ? '<w:rPr>' + pr + '</w:rPr>' : '') + '<w:t xml:space="preserve">' + xe(t) + '</w:t></w:r>' : ''); }).join('');
  }
  function inlineRuns(node, p) {
    var out = '';
    Array.prototype.forEach.call(node.childNodes, function (n) {
      if (n.nodeType === 3) { var t = n.nodeValue.replace(/\s+/g, ' '); if (t.trim() || out) out += wRun(t, p); return; }
      if (n.nodeType !== 1) return;
      var tg = n.tagName, q = Object.assign({}, p), cl = n.classList;
      if (tg === 'BR') { out += '<w:r><w:br/></w:r>'; return; }
      if (tg === 'B' || tg === 'STRONG') q.b = true;
      if (cl.contains('v')) { q.b = true; ['bad', 'warn', 'ask', 'ok', 'na'].forEach(function (k) { if (cl.contains(k)) q.color = VCOL[k]; }); }
      if (cl.contains('sub')) { q.color = q.color || '666666'; q.sz = 16; }
      if (cl.contains('mono')) { q.mono = true; q.sz = 16; }
      if (tg === 'DIV' || tg === 'P') { out += '<w:r><w:br/></w:r>' + inlineRuns(n, q); return; }
      out += inlineRuns(n, q);
    });
    return out;
  }
  function wPara(runs, o) {
    o = o || {};
    var pp = (o.pageBreak ? '<w:pageBreakBefore/>' : '') + (o.keep ? '<w:keepNext/>' : '') + (o.border ? '<w:pBdr><w:bottom w:val="single" w:sz="12" w:space="1" w:color="1F5F57"/></w:pBdr>' : '') + (o.box ? '<w:pBdr><w:top w:val="single" w:sz="4" w:space="4" w:color="BBBBBB"/><w:left w:val="single" w:sz="4" w:space="4" w:color="BBBBBB"/><w:bottom w:val="single" w:sz="4" w:space="4" w:color="BBBBBB"/><w:right w:val="single" w:sz="4" w:space="4" w:color="BBBBBB"/></w:pBdr><w:shd w:val="clear" w:color="auto" w:fill="F7F7F5"/>' : '') + '<w:spacing w:before="' + (o.before || 0) + '" w:after="' + (o.after === undefined ? 60 : o.after) + '"/>';
    return '<w:p><w:pPr>' + pp + '</w:pPr>' + runs + '</w:p>';
  }
  function wTable(tb, plain) {
    var rows = Array.prototype.slice.call(tb.rows), ncol = 0;
    rows.forEach(function (r) { var n = 0; Array.prototype.forEach.call(r.cells, function (c) { n += c.colSpan || 1; }); ncol = Math.max(ncol, n); });
    // rowspan 은 아래 행에 vMerge 칸을 끼워 넣어 맞춘다
    var pend = {}, body = '';
    rows.forEach(function (r) {
      var cells = [], col = 0, src = Array.prototype.slice.call(r.cells);
      var take = function () { while (pend[col] && pend[col] > 0) { cells.push({ cont: true }); pend[col]--; col++; } };
      take();
      src.forEach(function (c) { cells.push({ el: c, span: c.colSpan || 1, rs: c.rowSpan || 1 }); if ((c.rowSpan || 1) > 1) pend[col] = c.rowSpan - 1; col += c.colSpan || 1; take(); });
      var head = src.length && src.every(function (c) { return c.tagName === 'TH'; });
      body += '<w:tr>' + (head ? '<w:trPr><w:tblHeader/><w:cantSplit/></w:trPr>' : '<w:trPr><w:cantSplit/></w:trPr>') + cells.map(function (c) {
        if (c.cont) return '<w:tc><w:tcPr><w:vMerge/></w:tcPr><w:p/></w:tc>';
        var th = c.el.tagName === 'TH', pr = (c.span > 1 ? '<w:gridSpan w:val="' + c.span + '"/>' : '') + (c.rs > 1 ? '<w:vMerge w:val="restart"/>' : '') + (th && !plain ? '<w:shd w:val="clear" w:color="auto" w:fill="EEF3F2"/>' : '');
        return '<w:tc>' + (pr ? '<w:tcPr>' + pr + '</w:tcPr>' : '') + wPara(inlineRuns(c.el, { b: th, sz: 18, color: plain && !th && c.el.cellIndex === 0 ? '555555' : null }), { after: 0 }) + '</w:tc>';
      }).join('') + '</w:tr>';
    });
    var bd = plain ? '<w:tblBorders><w:top w:val="nil"/><w:left w:val="nil"/><w:bottom w:val="nil"/><w:right w:val="nil"/><w:insideH w:val="nil"/><w:insideV w:val="nil"/></w:tblBorders>' : '<w:tblBorders>' + ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(function (k) { return '<w:' + k + ' w:val="single" w:sz="4" w:space="0" w:color="BBBBBB"/>'; }).join('') + '</w:tblBorders>';
    var grid = ''; for (var i = 0; i < ncol; i++) grid += '<w:gridCol w:w="' + Math.floor(10200 / ncol) + '"/>';
    return '<w:tbl><w:tblPr><w:tblW w:w="5000" w:type="pct"/>' + bd + '<w:tblCellMar><w:top w:w="40" w:type="dxa"/><w:left w:w="80" w:type="dxa"/><w:bottom w:w="40" w:type="dxa"/><w:right w:w="80" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>' + grid + '</w:tblGrid>' + body + '</w:tbl>' + wPara('', { after: 80 });
  }
  function docxBody() {
    var host = document.createElement('div'); host.innerHTML = docHTML();
    var root = host.querySelector('.rdoc'), out = '';
    Array.prototype.forEach.call(root.children, function (n) {
      var tg = n.tagName, cl = n.classList;
      if (tg === 'H1') out += wPara(inlineRuns(n, { b: true, sz: 32 }), { after: 40 });
      else if (tg === 'H2') out += wPara(inlineRuns(n, { b: true, sz: 24, color: '1F5F57' }), { border: true, keep: true, before: 240, after: 100, pageBreak: cl.contains('pgbrk') });
      else if (tg === 'H3') out += wPara(inlineRuns(n, { b: true, sz: 21 }), { keep: true, before: 160, after: 60 });
      else if (tg === 'TABLE') out += wTable(n, cl.contains('meta'));
      else if (tg === 'UL') Array.prototype.forEach.call(n.children, function (li) { out += wPara(wRun('•  ', {}) + inlineRuns(li, {}), { after: 20 }); });
      else if (cl.contains('sum')) out += wPara(Array.prototype.map.call(n.children, function (d) { var bb = d.querySelector('b'); return wRun(d.textContent.replace(bb ? bb.textContent : '', '').trim() + ' ', { sz: 18, color: '555555' }) + wRun((bb ? bb.textContent : '') + '    ', { b: true, sz: 22 }); }).join(''), { after: 120 });
      else if (cl.contains('note')) out += wPara(inlineRuns(n, { sz: 17 }), { box: true, before: 160 });
      else if (cl.contains('sign')) {
        var cs = Array.prototype.map.call(n.children, function (d) { return '<w:tc><w:tcPr><w:tcBorders><w:top w:val="single" w:sz="6" w:color="333333"/></w:tcBorders></w:tcPr>' + wPara(wRun(d.textContent, { sz: 18 }), { after: 0 }) + '</w:tc>'; }).join('<w:tc><w:p/></w:tc>');
        out += wPara('', { before: 400 }) + '<w:tbl><w:tblPr><w:tblW w:w="5000" w:type="pct"/></w:tblPr>' + cs.replace(/^/, '<w:tr>') + '</w:tr></w:tbl>';
      }
      else out += wPara(inlineRuns(n, cl.contains('sub') ? { sz: 18, color: '555555' } : {}));
    });
    return out;
  }
  function makeDocx() {
    var W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main', R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', X = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
    return zip([
      ['[Content_Types].xml', X + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>'],
      ['_rels/.rels', X + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="' + R + '/officeDocument" Target="word/document.xml"/></Relationships>'],
      ['word/_rels/document.xml.rels', X + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="' + R + '/styles" Target="styles.xml"/></Relationships>'],
      ['word/styles.xml', X + '<w:styles xmlns:w="' + W + '"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Malgun Gothic" w:hAnsi="Malgun Gothic" w:eastAsia="맑은 고딕" w:cs="Malgun Gothic"/><w:sz w:val="20"/><w:szCs w:val="20"/><w:lang w:val="ko-KR" w:eastAsia="ko-KR"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="60" w:line="264" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults></w:styles>'],
      ['word/document.xml', X + '<w:document xmlns:w="' + W + '" xmlns:r="' + R + '"><w:body>' + docxBody() + '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="850" w:right="850" w:bottom="850" w:left="850" w:header="425" w:footer="425" w:gutter="0"/></w:sectPr></w:body></w:document>']
    ]);
  }
  function saveFile(kind) {
    var msg = $('rp-msg'), name = docTitle();
    if (kind === 'txt') return saveOut(name + '.txt', '﻿' + docText());
    if (kind === 'html') return saveOut(name + '.html', docStandalone());
    if (kind === 'docx') return saveOut(name + '.docx', makeDocx());
    if (kind === 'pdf') {
      msg.textContent = 'PDF를 만드는 중… (몇 초 걸립니다)';
      return makePdf().then(function (b) { return saveOut(name + '.pdf', b); }, function (e) { msg.textContent = 'PDF를 만들지 못했습니다: ' + (e && e.message || e) + ' — “HTML 저장” 후 브라우저에서 열어 인쇄하세요.'; });
    }
  }
  function renderReport() {
    var el = $('v-report');
    if (!pt || !pt.cancer) { el.innerHTML = '<div class="panel"><h2>리포트 출력</h2><div class="pb"><p class="hint">환자가 선택되지 않았습니다. 환자 적합도에서 예시를 불러오거나 직접 입력한 뒤 다시 오세요.</p><div class="row"><button type="button" class="btn pri" data-gov="patient">환자 적합도로 가기</button></div></div></div>'; return; }
    var nm = E.parseList(pt.meds).length;
    var opts = '<option value="cand"' + (ROPT.scope === 'cand' ? ' selected' : '') + '>후보 시험(기준 불충족 제외) 상세</option><option value="all"' + (ROPT.scope === 'all' ? ' selected' : '') + '>전체 시험 상세</option>' +
      results.map(function (r) { return '<option value="' + r.trial.id + '"' + (ROPT.scope === r.trial.id ? ' selected' : '') + '>' + r.trial.id + ' ' + esc(r.trial.alias) + ' 만</option>'; }).join('');
    var ck = function (k, l) { return '<label style="flex-direction:row;align-items:center;gap:5px;display:inline-flex;font-size:14.5px"><input type="checkbox" data-ro="' + k + '"' + (ROPT[k] ? ' checked' : '') + '> ' + l + '</label>'; };
    el.innerHTML = '<div class="panel rp-ctl"><h2>리포트 출력 <span class="hint" style="font-weight:500">' + esc(patientLine()) + '</span></h2><div class="pb" style="display:flex;flex-direction:column;gap:10px">' +
      '<div class="row"><label style="display:inline-flex;gap:6px;align-items:center;font-size:14.5px">상세 범위 <select id="rp-scope">' + opts + '</select></label>' + ck('crit', '기준별 상세') + ck('ddi', '2차 병용약 적합도') + ck('alt', '대체약 · 등가 환산') + ck('sign', '서명란') + '</div>' +
      '<div class="row"><label style="display:inline-flex;gap:6px;align-items:center;font-size:14.5px;flex:1 1 220px">작성자 <input id="rp-author" value="' + esc(ROPT.author) + '" placeholder="예: CRC 박서윤" style="flex:1"></label><label style="display:inline-flex;gap:6px;align-items:center;font-size:14.5px;flex:2 1 300px">메모 <input id="rp-note" value="' + esc(ROPT.note) + '" placeholder="리포트 끝에 들어갈 메모" style="flex:1"></label></div>' +
      (!pt.ddi ? '<div class="row" style="background:var(--sunk);border:1px solid var(--line);border-radius:6px;padding:8px 10px"><span>병용약을 아직 확인하지 않아 2차 절이 비어 있습니다.</span>' + (nm ? '<button type="button" class="btn sm pri" data-rpddi="1" style="margin-left:auto">복용약 ' + nm + '개 병용약 확인하고 다시 작성</button>' : '<span class="hint">환자 적합도에서 복용약을 입력하세요.</span>') + '</div>' : '') +
      '<div class="row"><button type="button" class="btn pri" data-rp="pdf">PDF 저장</button><button type="button" class="btn" data-rp="docx">Word(.docx) 저장</button><button type="button" class="btn" data-rp="html">HTML 저장</button><button type="button" class="btn" data-rp="txt">텍스트 저장</button><button type="button" class="btn" data-rp="sel">본문 선택(복사용)</button><button type="button" class="btn" data-rp="print">인쇄</button></div>' +
      '<div id="rp-msg" class="hint"></div></div></div>' +
      '<div class="rp-paper" id="rp-paper">' + docHTML() + '</div>';
  }
  $('v-report').addEventListener('change', function (ev) {
    var t = ev.target;
    if (t.id === 'rp-scope') ROPT.scope = t.value; else if (t.dataset.ro) ROPT[t.dataset.ro] = t.checked; else return;
    $('rp-paper').innerHTML = docHTML();
  });
  $('v-report').addEventListener('input', function (ev) {
    var t = ev.target; if (t.id === 'rp-author') ROPT.author = t.value; else if (t.id === 'rp-note') ROPT.note = t.value; else return;
    clearTimeout(t._tm); t._tm = setTimeout(function () { $('rp-paper').innerHTML = docHTML(); }, 250);
  });
  $('v-report').addEventListener('click', function (ev) {
    var g = ev.target.closest('[data-gov]'); if (g) { go(g.dataset.gov); return; }
    if (ev.target.closest('[data-rpddi]')) { $('p-ddi').checked = true; pt = readForm(keepId()); runMatch(); renderReport(); $('rp-msg').textContent = '병용약을 확인해 2차 절을 채웠습니다.'; return; }
    var b = ev.target.closest('[data-rp]'); if (!b) return;
    var k = b.dataset.rp, msg = $('rp-msg');
    if (k === 'print') {
      msg.textContent = '인쇄 창이 뜨지 않으면(Claude 화면은 인쇄 창을 막습니다) “PDF 저장”으로 PDF를 받아 인쇄하세요.';
      try { window.print(); } catch (e) { msg.textContent = '이 화면에서는 인쇄가 막혀 있습니다. “HTML 파일 저장” 후 브라우저에서 열어 인쇄하세요.'; }
    } else if (k === 'sel') {
      var rg = document.createRange(); rg.selectNodeContents($('rp-paper')); var sl = getSelection(); sl.removeAllRanges(); sl.addRange(rg);
      msg.textContent = '본문을 선택했습니다. Ctrl+C 로 복사해 Word·한글·메일에 붙여 넣으면 표 서식이 유지됩니다.';
    } else saveFile(k);
  });

  // ---------------- 시작 상태
  fillFilters(); fillExamples(); window.DDIUI.bindRx();
  window.FU.bind({ loadPatient: function (p) { pinId = true; $('p-ex').value = ''; loadPatient(Object.assign({ labs: {}, meds: '' }, p)); go('patient'); } });
  // 처음 열 때는 환자 정보를 비워 둔다(예시는 사용자가 직접 고른다)
  $('p-ex').value = ''; fillForm({ labs: {} }); pt = null; runMatch();
  $('irb-src').value = IEX[0].text; $('irb-ex').children[0].classList.add('on'); ip = P.parse(IEX[0].text);
  show(location.hash.replace('#', '') || 'patient');
})();
