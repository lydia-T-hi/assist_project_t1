/* 과제 매칭 엔진 검증 (window.MatchVal)
 * 화면(검증 · 엔진)에서 그 자리에서 다시 돌리는 결정적 시험. 합성 과제 40개 기준이며 임상 정확도를 뜻하지 않는다.
 *  V1 자기 매칭      : 과제마다 만든 맞춤 환자가 자기 과제에서 '기준 충족'(매칭 적합 또는 운영상 불가)으로 나오는가
 *  V2 기준 변형 시험 : 맞춤 환자의 기준 하나만 바꿨을 때 판정이 예상대로 바뀌는가(metamorphic test)
 *  V3 불변식         : 원칙(모르면 탈락 없음 · FAIL↔기준 불충족 · 운영과 적격성 분리 · 점수는 그룹 불변 · 계층 단조 · 결정성)
 *  V4 IRB 요약 추출  : 예시 5건의 정답표(원문에서 사람이 작성) 대비 항목 정확도, 개인정보 미보관, 없는 값 미추정
 *  V5 예시 환자 회귀 : 예시 환자 8명 × 후보 과제의 그룹을 고정해 두고 달라지면 표시
 */
(function (root) {
  'use strict';
  var E = root.CTEngine, D = root.CTData, CT = root.CT;
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function own(t, pt) { return E.matchAll(Object.assign({}, pt, { ddi: false }), E.CFG).filter(function (x) { return x.trial.id === t.id; })[0] || null; }
  function stOf(r, k) { if (!r) return '목록 없음'; var x = r.crit.concat(r.hard, r.labs, r.timing).filter(function (c) { return c.k === k; })[0]; return x ? x.st : '항목 없음'; }
  var LAB = {}; E.LABDEF.forEach(function (d) { LAB[d[0]] = d; });
  var GRP = { 0: '매칭 적합', 1: '확인 후 가능', 2: '기준 불충족', 3: '운영상 불가' };

  // ---------- V1
  function v1() {
    var miss = [];
    D.TRIALS.forEach(function (t) { var r = own(t, E.patientFor(t)); if (!r || (r.grp !== 0 && r.grp !== 3)) miss.push(t.id + (r ? ' → ' + GRP[r.grp] : ' → 목록 없음')); });
    return { n: D.TRIALS.length, ok: D.TRIALS.length - miss.length, miss: miss };
  }

  // ---------- V2
  function v2() {
    var cat = {}, fails = [];
    function chk(name, exp, got, where) { var c = cat[name] || (cat[name] = { n: 0, ok: 0 }); c.n++; if (exp.indexOf(got) >= 0) c.ok++; else if (fails.length < 30) fails.push(name + ' · ' + where + ' · 예상 ' + exp.join('/') + ' · 결과 ' + got); }
    D.TRIALS.forEach(function (t) {
      var base = E.patientFor(t), c = t.crit;
      var w = function (ch) { var p = clone(base); Object.keys(ch).forEach(function (k) { p[k] = ch[k]; }); return own(t, p); };
      if (c.ageMin) chk('나이 하한 미달 → FAIL', ['FAIL'], stOf(w({ age: c.ageMin - 1 }), '나이'), t.id);
      if (c.ageMax) chk('나이 상한 초과 → FAIL', ['FAIL'], stOf(w({ age: c.ageMax + 1 }), '나이'), t.id);
      var mx = c.ecogMax === null || c.ecogMax === undefined ? 1 : c.ecogMax;
      if (mx < 4) chk('ECOG 초과 → FAIL', ['FAIL'], stOf(w({ ecog: String(mx + 1) }), 'ECOG'), t.id);
      chk('ECOG 미입력 → ASK', ['ASK'], stOf(w({ ecog: '' }), 'ECOG'), t.id);
      Object.keys(c.labs || {}).forEach(function (k) {
        var th = c.labs[k]; if (th === null || th === undefined) return;
        var d = LAB[k], min = d[2] === 'min', nm = d[1], tol = E.LABTOL[k], half = tol ? tol.abs / 2 : th * 0.05;
        var setLab = function (v) { var l = clone(base.labs || {}); l[k] = v; return w({ labs: l }); };
        var far = min ? th - Math.max(th * 0.3, tol ? tol.abs * 3 : 0) : th + Math.max(th * 0.3, tol ? tol.abs * 3 : 0);
        chk('검사수치 크게 벗어남 → FAIL', ['FAIL'], stOf(setLab(+far.toFixed(2)), nm), t.id + ' ' + nm);
        chk('검사수치 경계(허용폭 안) → REVIEW', ['REVIEW'], stOf(setLab(+(min ? th - half : th + half).toFixed(2)), nm), t.id + ' ' + nm);
        chk('검사수치 정상 → PASS', ['PASS'], stOf(setLab(+(min ? th * 1.2 : th * 0.8).toFixed(2)), nm), t.id + ' ' + nm);
        chk('검사수치 미입력 → NA(스크리닝 확인)', ['NA'], stOf(setLab(null), nm), t.id + ' ' + nm);
        if (k === 'qtc') chk('QTcF 기준 +20 ms → FAIL (10% 일괄 경계 회귀 방지)', ['FAIL'], stOf(setLab(th + 20), nm), t.id);
        if (k === 'lvef') chk('LVEF 기준 −7 %p → FAIL (10% 일괄 경계 회귀 방지)', ['FAIL'], stOf(setLab(th - 7), nm), t.id);
      });
      chk('바이오마커 미입력 → ASK(목록 유지)', ['ASK', 'PASS'], stOf(w({ biomarker: '' }), '바이오마커'), t.id);
      if (c.washoutWeeks) {
        chk('washout 미충족 → REVIEW(남은 일수)', ['REVIEW'], stOf(w({ lastTx: c.washoutWeeks * 7 - 3 }), 'Washout'), t.id);
        chk('washout 미입력 → NA', ['NA'], stOf(w({ lastTx: null }), 'Washout'), t.id);
      }
      if (c.measurable) chk('측정 병변 없음 → FAIL', ['FAIL'], stOf(w({ meas: 'no' }), '측정병변'), t.id);
      chk('미치료 뇌전이 → FAIL', ['FAIL'], stOf(w({ brain: 'untreated' }), '뇌전이'), t.id);
      if (/^\d차$/.test(t.line) && parseInt(t.line, 10) >= 2) chk('치료선: 재발/불응 환자 vs 숫자 기준 → REVIEW', ['REVIEW'], stOf(w({ line: '재발/불응' }), '치료선'), t.id);
    });
    // 종양 불문 · 바이오마커 오타
    D.TRIALS.filter(function (t) { return /^고형암/.test(t.cancer); }).forEach(function (t) {
      var p = clone(E.patientFor(t)); p.cancer = '갑상선암'; p.biomarker = '';
      var r = own(t, p); chk('종양 불문 과제 · 바이오마커 미상 → 목록 유지 + ASK', ['ASK'], stOf(r, '바이오마커'), t.id);
      p.biomarker = 'EGFR L858R'; chk('종양 불문 과제 · 다른 바이오마커 → 제외', ['목록 없음'], stOf(own(t, p), '바이오마커'), t.id);
    });
    var kr = D.TRIALS.filter(function (t) { return /^KRAS G12C$/.test(t.biomarker); })[0];
    if (kr) { var p = clone(E.patientFor(kr)); p.biomarker = 'KRAD G12C'; chk('유전자명 오타(KRAD) → REVIEW', ['REVIEW'], stOf(own(kr, p), '바이오마커'), kr.id); }
    var names = Object.keys(cat), n = 0, ok = 0; names.forEach(function (k) { n += cat[k].n; ok += cat[k].ok; });
    return { n: n, ok: ok, cat: names.map(function (k) { return { name: k, n: cat[k].n, ok: cat[k].ok }; }), fails: fails };
  }

  // ---------- V3
  function strip(p) { var q = clone(p); q.labs = {}; q.brain = ''; q.meas = ''; q.viral = ''; q.imm = ''; q.tissue = ''; q.lastTx = null; return q; }
  function v3() {
    var pts = D.PATIENTS.map(clone).concat(D.TRIALS.map(function (t) { return E.patientFor(t); }));
    var inv = [
      { id: 'I1', name: '선택 정보를 지워도 새 FAIL 이 생기지 않는다 (모르면 탈락 없음)', n: 0, bad: 0 },
      { id: 'I2', name: 'FAIL 이 하나라도 있으면 기준 불충족, 없으면 아니다', n: 0, bad: 0 },
      { id: 'I3', name: '운영상 불가는 FAIL 이 없고 운영 사유가 있을 때만', n: 0, bad: 0 },
      { id: 'I4', name: '그룹은 상태로만 정해진다 (점수를 바꿔도 그룹 불변)', n: 0, bad: 0 },
      { id: 'I5', name: '암종 계층: 시험 조건이 상위 분류면 하위 유형 환자도 후보', n: 0, bad: 0 },
      { id: 'I6', name: '결정성: 같은 입력을 두 번 넣으면 같은 결과', n: 0, bad: 0 }
    ], ex = [];
    var bad = function (i, msg) { inv[i].bad++; if (ex.length < 12) ex.push(inv[i].id + ' ' + msg); };
    pts.forEach(function (p) {
      var full = E.matchAll(Object.assign({}, p, { ddi: false }), E.CFG), part = E.matchAll(Object.assign(strip(p), { ddi: false }), E.CFG);
      part.forEach(function (r) {
        var f = full.filter(function (x) { return x.trial.id === r.trial.id; })[0]; inv[0].n++;
        var ff = f ? f.fail.map(function (x) { return x.k; }) : [];
        r.fail.forEach(function (x) { if (ff.indexOf(x.k) < 0) bad(0, (p.id || '') + ' ' + r.trial.id + ' ' + x.k); });
      });
      full.forEach(function (r) {
        inv[1].n++; if ((r.fail.length > 0) !== (r.grp === 2)) bad(1, r.trial.id);
        inv[2].n++; if (r.grp === 3 && (r.fail.length || !r.op)) bad(2, r.trial.id);
        inv[3].n++; var g = r.fail.length ? 2 : r.op ? 3 : r.pend.length ? 1 : 0; if (g !== r.grp) bad(3, r.trial.id);
      });
      inv[5].n++; var a = JSON.stringify(full.map(function (r) { return [r.trial.id, r.grp, r.score]; })), b = JSON.stringify(E.matchAll(Object.assign({}, p, { ddi: false }), E.CFG).map(function (r) { return [r.trial.id, r.grp, r.score]; }));
      if (a !== b) bad(5, p.id || '');
    });
    D.TRIALS.forEach(function (t) {
      CT.terms(t.cancer).forEach(function (term) {
        if (term === '고형암') return;
        CT.LIST.filter(function (o) { return o.id !== term && CT.chain(o.id).indexOf(term) >= 0; }).forEach(function (o) {
          inv[4].n++; if (!E.cancerFit(t, o.id, t.biomarker)) bad(4, t.id + ' ' + term + ' ⊃ ' + o.id);
        });
      });
    });
    return { inv: inv, ex: ex, patients: pts.length };
  }

  // ---------- V4  정답표: 각 예시 원문(irb-examples.js)을 사람이 읽고 작성. 파서 출력에서 만들지 않았다.
  var GOLD = {
    ex1: { irbNo: '2026-1187', protocolNo: 'AMX-2210-201', phase: '2상', target: '18', cancer: '폐암', biomarker: 'KRAS G12C', line: '2차 이상', ageMin: 19, ecog: '0–1', washout: '3주', immune: null,
      labs: { ANC: 1500, Platelet: 100000, Hb: 9, 'AST/ALT': 2.5, Bilirubin: 1.5, CrCl: 50, QTc: 470 }, dropped: 4 },
    ex2: { irbNo: '2026-1342', protocolNo: 'AMX-7701-301', phase: '3상', target: '12', cancer: '위암', biomarker: 'CPS', line: '1차', ageMin: 19, ecog: '0–1', washout: null, immune: '자가면역',
      labs: { ANC: 1.5, Platelet: 100, Hb: 9, 'AST/ALT': 2.5, Bilirubin: 1.5, CrCl: 60 }, dropped: 3 },
    ex3: { irbNo: '2026-1420', protocolNo: 'AMX-1901-101', phase: '1/2상', target: '9', cancer: '미만성거대B세포림프종', biomarker: 'CD19', line: '재발/불응', ageMin: 19, ecog: '0–1', washout: '2주', immune: '이식',
      labs: { ANC: 1000, Platelet: 50000, 'AST/ALT': 3, CrCl: 60, LVEF: 45 }, dropped: 1 },
    ex4: { irbNo: '2026-1187', protocolNo: 'AMX-2210-201', phase: '2상', target: '24', cancer: '폐암', biomarker: 'KRAS G12C', line: '2차 이상', ageMin: 19, ecog: '0–2', washout: '3주', immune: null,
      labs: { ANC: 1500, Platelet: 100000, Hb: 9, 'AST/ALT': 2.5, Bilirubin: 1.5, CrCl: 50, QTc: 470 }, dropped: 4 },
    ex5: { irbNo: '2026-1509', protocolNo: 'AMX-3310-202', phase: '2상', target: '10', cancer: '유방암', biomarker: 'HER2-low', line: '2차 이상', ageMin: 19, ecog: '0–1', washout: '3주', immune: null,
      labs: { ANC: 1500, Platelet: 100000, Hb: 9, 'AST/ALT': 3, Bilirubin: 1.5, CrCl: 30, LVEF: 50 }, dropped: 1 }
  };
  function num(s) { var m = String(s).replace(/,/g, '').match(/(\d+(?:\.\d+)?)/); return m ? +m[1] : null; }
  function v4() {
    var rows = [], n = 0, ok = 0, pii = 0, piiN = 0, guess = 0, guessN = 0;
    (root.IRB_EXAMPLES || []).forEach(function (x) {
      var g = GOLD[x.id]; if (!g) return;
      var r = root.IRBParser.parse(x.text), F = r.fields, res = [];
      var test = function (k, good) { n++; if (good) ok++; res.push([k, good]); };
      ['irbNo', 'protocolNo', 'phase', 'target', 'cancer', 'line', 'ecog'].forEach(function (k) { test(k, F[k] && F[k].v === g[k]); });
      test('biomarker', F.biomarker && String(F.biomarker.v).indexOf(g.biomarker) >= 0);
      test('age', F.age && num(F.age.v) === g.ageMin);
      if (g.washout === null) { guessN++; var gw = !F.washout || F.washout.st === 'missing'; if (!gw) guess++; test('washout(없음)', gw); } else test('washout', F.washout && String(F.washout.v).indexOf(g.washout) >= 0);
      if (g.immune === null) { guessN++; var gi = !F.immune || F.immune.st === 'missing'; if (!gi) guess++; test('immune(없음)', gi); } else test('immune', F.immune && String(F.immune.v).indexOf(g.immune) >= 0);
      Object.keys(g.labs).forEach(function (k) { var l = r.labs.filter(function (y) { return y.name === k; })[0]; test('lab ' + k, !!l && num(l.v) === g.labs[k]); });
      // 개인정보: 버린 줄 수와, 어느 필드 값에도 연구자 표기·연락처가 남지 않았는지
      piiN++; var leak = Object.keys(F).some(function (k) { return F[k] && /○○○|02-0000|천원/.test(String(F[k].v)); }), dropOk = r.counts.dropped === g.dropped && !leak; if (dropOk) pii++;
      test('개인정보 ' + g.dropped + '줄 미보관', dropOk);
      rows.push({ id: x.id, label: x.label, n: res.length, ok: res.filter(function (y) { return y[1]; }).length, miss: res.filter(function (y) { return !y[1]; }).map(function (y) { return y[0]; }) });
    });
    return { n: n, ok: ok, rows: rows, pii: pii, piiN: piiN, guess: guess, guessN: guessN };
  }

  // ---------- V5  (예시 환자 8명의 기대 그룹 · 2026-11-20 엔진 기준으로 고정)
  var SNAP = {"PT-A":"T001:2,T004:0,T007:2,T008:2,T009:2,T010:0,T011:2,T012:2,T013:2",
    "PT-B":"T001:2,T010:3,T014:2,T015:2,T016:2,T017:2,T018:2",
    "PT-C":"T005:1,T025:2,T026:2,T027:2,T028:2",
    "PT-D":"T039:2,T040:0",
    "PT-E":"T019:2,T029:1,T030:1,T032:2",
    "PT-F":"T020:0,T021:2,T022:2,T024:2",
    "PT-G":"T037:0,T038:0",
    "PT-H":"T023:1,T034:2"};
  function snapNow() { var o = {}; D.PATIENTS.forEach(function (p) { o[p.id] = E.matchAll(Object.assign(clone(p), { ddi: false }), E.CFG).map(function (r) { return r.trial.id + ':' + r.grp; }).sort().join(','); }); return o; }
  function v5() {
    var now = snapNow(), diff = [], added = 0, cnt = 0;
    Object.keys(SNAP).forEach(function (k) {
      var a = {}, b = {}; (SNAP[k] ? SNAP[k].split(',') : []).forEach(function (x) { var q = x.split(':'); a[q[0]] = q[1]; cnt++; });
      (now[k] ? now[k].split(',') : []).forEach(function (x) { var q = x.split(':'); b[q[0]] = q[1]; });
      var base = {}; D.TRIALS.forEach(function (t) { if (!t.imported) base[t.id] = 1; });
      Object.keys(a).concat(Object.keys(b)).forEach(function (id) {
        if (!base[id]) { if (b[id] !== undefined && a[id] === undefined) added++; return; }  // IRB 로 새로 등록한 과제는 변화가 아니라 추가로 센다
        if (a[id] !== b[id]) diff.push(k + ' ' + id + ' ' + (a[id] === undefined ? '없음' : GRP[a[id]]) + '→' + (b[id] === undefined ? '없음' : GRP[b[id]]));
      });
    });
    return { patients: Object.keys(SNAP).length, pairs: cnt, diff: diff, added: added };
  }
  function run() { var t0 = Date.now(); var o = { v1: v1(), v2: v2(), v3: v3(), v4: v4(), v5: v5() }; o.ms = Date.now() - t0; return o; }
  root.MatchVal = { run: run, snapNow: snapNow, GOLD: GOLD };
})(typeof window !== 'undefined' ? window : globalThis);
