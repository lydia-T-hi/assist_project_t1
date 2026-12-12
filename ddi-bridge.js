/* ddi-bridge.js — 매칭 플랫폼(CTEngine)의 병용약 판정을 DDI v2.6.1 엔진으로 교체한다.
   - 매칭 화면이 기대하는 결과 형식(items/counts/verdict/note/profile)은 그대로 유지한다.
   - 지식: 식약처 DUR 품목정보 + 큐레이션 154성분(논문 105 + 시연 13 + FDA 예시표 36) + FDA 예시표 등급 + 원 시연 CYP 표(병행 레이어)
   - 대체약: 원 시연본 대체약표(용량 범위 포함) + 가안 대체 목록. 등가 환산은 기준 문헌이 있는 경우만(Hayasaka 2015, Kirchheiner 2009). */
(function (root) {
  'use strict';
  var E = root.CTEngine, D = root.CTData, DDI = root.DDI;
  // ── 가안 지식베이스(70 + 등록부 표본 + 보류 성분)의 상품명·한글명·동의어를 DUR 엔진 KB 에 합친다
  (function mergePlatformKB(spec) {
    var byId = {}; spec.curated.forEach(function (g) { byId[g.id] = g; });
    var ALIAS = { stjohnswort: "st. john's wort", ursodeoxycholicacid: 'ursodiol' };
    var regIdx = {}; spec.register.ing.forEach(function (x, i) { regIdx[x.n] = i; });
    var log = { merged: 0, added: [], brandToRegister: [] };
    D.KB.concat(D.GOLD_ONLY || [], D.REGISTER).forEach(function (n) {
      var terms = [n.en].concat(n.brandsEn || [], n.brandsKo || [], n.syn || []).filter(Boolean);
      var id = ALIAS[n.id] || n.id, g = byId[id];
      if (n.reg) {                                   // 등록부 표본: 성분은 DUR 그대로(미평가), 상품명만 DUR 성분에 연결
        var ix = regIdx[n.ko];
        if (ix !== undefined) (n.brandsKo || []).forEach(function (b) { if (!spec.register.prod[b]) { spec.register.prod[b] = [ix]; log.brandToRegister.push(b + '→' + n.ko); } });
        if (!g) return;
      }
      if (g) { g.heldBrand = (g.heldBrand || []).concat(terms.filter(function (t) { return t.toLowerCase() !== g.id; })); if (n.ko && (g.ko || []).indexOf(n.ko) < 0) g.koDemo = (g.koDemo || []).concat([n.ko]); log.merged++; return; }
      g = { id: id, cls: n.cls, mech: [], syn: n.syn || [], brand: [], heldBrand: terms.filter(function (t) { return t.toLowerCase() !== id; }), ko: [], koDemo: n.ko ? [n.ko] : [], demoOnly: true, platform: true, mechDemo: [],
        mechOrig: (n.mech || []).map(function (m) { return { e: m[0], r: m[1] === 'inh' ? 'inhibitor' : 'inducer', s: m[2] }; }) };
      spec.curated.push(g); byId[id] = g; log.added.push(id);
    });
    root.DDI_MERGE_LOG = log;
  })(root.DDI_SPEC);
  var KB = DDI.buildKB(root.DDI_SPEC, { mode: 'demo', useRegister: true, useProducts: true });
  var ENG = { policy: 'guarded', evidence: 'both', bridge: true, classNo: true, tauHangul: true };
  function opts() {
    return { bridge: ENG.bridge, hangulNorm: true, latinSalt: true, tauAcceptHangul: ENG.tauHangul ? 0.90 : null, unassessedPolicy: ENG.policy, classNoPolicy: ENG.classNo,
      classNoStem: true, routeAware: true, splitLines: true, guardMode: 'member', evidence: ENG.evidence };
  }
  var cap = function (s) { return s ? s.charAt(0).toUpperCase() + s.slice(1) : s; };

  // ── 가안 지식베이스의 표시(tag)는 QT 규칙에만 쓴다(QT 전체 목록 연결은 to-be)
  var QT_TAGGED = D.KB.filter(function (n) { return (n.tags || []).indexOf('qt') >= 0; }).map(function (n) { return n.id; });
  var QTREF = root.QT_REF ? root.QT_REF.map : {};
  var QTCAT = { KR: 'Known Risk', PR: 'Possible Risk', CR: 'Conditional Risk' };
  function qtRef(nd) {
    if (!nd) return null;
    var names = [nd.id].concat(nd.syn || [], nd.regNames || []).map(function (x) { return String(x).toLowerCase(); });
    for (var i = 0; i < names.length; i++) if (QTREF[names[i]]) return QTREF[names[i]];
    return null;
  }

  // ── 표시용 노드 (매칭 화면은 en/ko/cls/mech[[e,inh|ind,s]]/tags 를 읽는다)
  var VIEW = {};
  function view(nd) {
    if (!nd) return null;
    if (VIEW[nd.id]) return VIEW[nd.id];
    var old = null; D.KB.concat(D.REGISTER).forEach(function (n) { if (n.id === nd.id) old = n; });
    var v = { id: nd.id, en: nd.curated ? nd.id : nd.id, ko: nd.curated ? (nd.ko || (nd.koDemo || [])[0] || (nd.regNames || [])[0] || '') : '',
      cls: nd.curated ? (nd.cls || '') : 'DUR 등재 성분 · 기전 미평가', reg: !nd.curated,
      mech: (nd.mech || []).filter(function (m) { return m.s !== 'weak'; }).map(function (m) { return [m.e, m.r === 'inhibitor' ? 'inh' : 'ind', m.s, m.src || '']; }),
      mechOrig: (nd.mechOrig || []).map(function (m) { return [m.e, m.r === 'inhibitor' ? 'inh' : 'ind', m.s]; }),
      tags: old ? (old.tags || []) : [], brandsKo: old ? old.brandsKo : [], brandsEn: old ? old.brandsEn : [], qt: qtRef(nd), dur: DDI.durSummary(KB, nd), _n: nd };
    VIEW[nd.id] = v; return v;
  }

  // ── 과제 프로파일 → 엔진 규칙
  function toEngine(profile) {
    var rules = [], unmapped = [];
    (profile.rules || []).forEach(function (R) {
      var t = R.test || {}, lv = R.level === 'prohibited' ? 'prohibited' : 'caution', base = { id: R.id, level: lv, label: R.label, gradeReview: R.level === 'review' };
      if (t.mech) rules.push(Object.assign({}, base, { mech: { e: t.mech[0], r: t.mech[1] === 'inh' ? 'inhibitor' : 'inducer', s: t.mech[2] } }));
      else if (t.tag === 'pgp') rules.push(Object.assign({}, base, { mech: { e: 'P-gp', r: 'inhibitor', s: '*' } }));
      else if (t.tag === 'ppi') rules.push(Object.assign({}, base, { group: 'acid', sub: 'PPI·P-CAB' }));
      else if (t.tag === 'h2ra') rules.push(Object.assign({}, base, { group: 'acid', sub: 'H2 차단제' }));
      else if (t.tag === 'qt') QT_TAGGED.forEach(function (id) { rules.push(Object.assign({}, base, { ing: id, qtRule: true })); });
      else if (t.cls === 'anticoagulant') rules.push(Object.assign({}, base, { group: 'antithrombotic', sub: '항응고제' }));
      else if (t.cls) rules.push(Object.assign({}, base, { cls: t.cls }));
      else unmapped.push(R.label);
    });
    return { id: profile.name, name: profile.name, rules: rules, unmappedExtra: unmapped };
  }

  var J1REASON = { 'low-confidence-prefix': 1, 'low-confidence-fuzzy': 1, ambiguous: 1, unrecognized: 1 };
  function methodLabel(j) {
    var m = j.method || '';
    if (m.indexOf('exact:') === 0) return { ingredient: '성분명 일치', brand: '상품명 일치', korean: '한글 성분명 일치', synonym: '동의어 일치', register: 'DUR 성분 일치', product: 'DUR 제품명 → 성분', 'product-stem': 'DUR 제품명(제형 제거) → 성분', 'salt-stripped': '염 제거 후 일치', normalized: '정규화 후 일치' }[m.slice(6)] || '사전 일치';
    return { prefix: '약어(고유 접두어)', fuzzy: '유사 표기(오타 보정)', bridge: '라틴→한글 음차', 'paren-mismatch': '괄호 안팎 불일치' }[m] || m;
  }
  function j1map(j, mention, tau) {
    var ok = !!(j.choice && !j.review);
    var reason = ok ? null : (j.method === 'paren-mismatch' || /ambiguous/.test(j.method || '') ? 'ambiguous' : (!j.choice && j.method !== 'prefix' && j.method !== 'fuzzy') ? 'unrecognized' : j.method === 'prefix' ? 'low-confidence-prefix' : j.method === 'fuzzy' ? 'low-confidence-fuzzy' : 'ambiguous');
    var cands = (j.candidates || []).filter(function (c) { return c.node; });
    return { mention: mention, accepted: ok, id: j.choice ? j.choice.id : (cands[0] ? cands[0].node.id : null), ids: (j.choices || (j.choice ? [j.choice] : [])).map(function (n) { return n.id; }),
      method: (j.method || '').split(':')[0], methodLabel: methodLabel(j), conf: j.confidence || (cands[0] && cands[0].score) || 0, reason: reason,
      candidates: cands.map(function (c) { return c.node.id; }), tau: tau, note: j.note || '' };
  }

  // ── 목록 판정 (가안 screen 과 같은 모양을 돌려준다)
  function screen(text, profile, cfg) {
    var o = opts(), ep = profile ? toEngine(profile) : { rules: [], unmappedExtra: [] };
    var R = DDI.analyze(KB, text || '', ep, o);
    var byRule = {}; ep.rules.forEach(function (r) { byRule[r.id] = r; });
    var items = R.items.map(function (it) {
      var j = j1map(it.j1, it.mention, /[가-힣]/.test(it.mention) && o.tauAcceptHangul ? o.tauAcceptHangul : 0.85);
      var out = { raw: it.line.trim(), mention: it.mention, j1: j, node: view(it.ings[0]), nodes: it.ings.map(view), rel: null, rules: [], note: '', review: null, dup: false, inferred: it.inferred, route: it.route, layers: null, unassessedPass: false };
      var seen = {};
      it.rels.forEach(function (rel) {
        (rel.via || []).forEach(function (v) {
          if (v.basis === 'classSuspect' || !v.rule) return;
          var r = byRule[v.rule.id] || v.rule, key = r.id;
          if (seen[key]) return; seen[key] = 1;
          out.rules.push({ id: r.id, label: (r.label || r.id) + (v.basis === 'classNo' ? ' (DUR 약효분류 추론)' : ''), level: r.level, gradeReview: !!r.gradeReview, basis: v.basis, fda: v.fda, orig: v.orig });
        });
        if (rel.layers && (rel.layers.fda !== 'none' || rel.layers.orig !== 'none')) out.layers = rel.layers;
      });
      if (!j.accepted) { out.review = j.reason; }
      else if (!profile) { out.review = 'no-profile'; }
      else if (it.action === 'review') {
        out.review = it.reason;
        out.rel = it.reason === 'route-local' ? it.rel : 'unassessed';
        if (it.reason === 'route-local') out.note = '국소 제형으로 보여 전신 규칙으로 자동 판정하지 않음 — 전신이었다면 ' + (it.rel === 'prohibited' ? '금지' : '주의');
        if (it.reason === 'class-suspect') out.note = '프로토콜이 금지하는 계열과 같은 DUR 약효분류이나 성분명으로 확인되지 않음';
      } else if (it.action === 'prohibited' || it.action === 'caution') {
        out.rel = it.action;
        if (out.rules.length && out.rules.every(function (r) { return r.gradeReview; })) { out.rel = 'review'; out.review = 'rule-grade'; }
      } else { out.rel = 'permitted'; out.unassessedPass = !!it.unassessed; if (it.unassessed) out.note = 'DUR 등재 성분 · 이 과제 기전 근거 없음(위험 약효분류 아님)'; }
      if (it.inferred) out.note = (out.note ? out.note + ' · ' : '') + 'DUR 약효분류 + 성분명 어간으로 분류 추론(올리는 방향만)';
      if (out.layers && out.layers.fda !== out.layers.orig) out.note = (out.note ? out.note + ' · ' : '') + '과제 CYP 표 ' + LV[out.layers.orig] + ' / FDA 등급 ' + LV[out.layers.fda] + (ENG.evidence === 'both' ? ' → 엄격한 쪽 적용' : '');
      return out;
    });
    var dupIds = {}; R.duplicates.forEach(function (id) { dupIds[id] = 0; });
    items.forEach(function (it) { if (it.node && dupIds[it.node.id] !== undefined) { if (dupIds[it.node.id]++ > 0) it.dup = true; } });
    var n = { prohibited: 0, caution: 0, review: 0, permitted: 0 };
    items.forEach(function (it) { if (it.review) n.review++; else n[it.rel]++; });
    var verdict = !items.length ? 'EMPTY' : n.prohibited ? 'FAIL' : n.review ? 'REVIEW' : n.caution ? 'CONDITIONAL' : 'PASS', note = '';
    var unm = profile ? (profile.unmapped || []).concat(ep.unmappedExtra || []) : [];
    if (profile && unm.length && (verdict === 'PASS' || verdict === 'CONDITIONAL')) { verdict = 'REVIEW'; note = '지식베이스로 판정할 수 없는 계획서 규칙 ' + unm.length + '건(' + unm.join(', ') + ')은 사람이 확인해야 합니다.'; }
    if (!profile && items.length) note = 'DDI 프로파일이 배정되지 않은 과제입니다. 약 이름만 정규화했고 판정은 하지 않았습니다.';
    var unPass = items.filter(function (it) { return it.unassessedPass; }).length;
    if (verdict === 'PASS' && unPass) note = (note ? note + ' ' : '') + unPass + '건은 DUR에만 있고 기전 근거가 없는 상태로 통과했습니다(회색 “미평가”).';
    return { items: items, counts: n, verdict: verdict, note: note, profile: profile, engine: R };
  }
  var LV = { prohibited: '금지', caution: '주의', none: '해당 없음' };

  function normalize(mention, cfg) { var j = DDI.J1(KB, mention, opts()); return j1map(j, mention, 0.85); }
  function parseList(text) { var out = []; String(text || '').split('\n').forEach(function (l) { if (l.trim() && DDI.extractMention(l)) out.push({ raw: l.trim(), mention: DDI.extractMention(l) }); }); return out; }
  function node(id) { var n = KB.byId.get(id); return n ? view(n) : { id: id, en: id, ko: '', cls: '', mech: [], tags: [] }; }

  // ── 단일 약 판정(대체약 재검사용)
  function relate1(name, profile) {
    if (!profile) return { rel: 'unassessed', rules: [], node: null };
    var r = screen(name + ' 1mg', profile, null), it = r.items[0];
    if (!it) return { rel: 'unassessed', rules: [], node: null };
    return { rel: it.review ? (it.review === 'route-local' ? it.rel : 'unassessed') : it.rel, rules: it.rules, node: it.node, review: it.review };
  }

  // ── 용량 인식: 1회량 × 횟수 → 1일 용량(mg). 확실하지 않으면 null
  function parseDose(raw) {
    var s = String(raw || '').replace(/,/g, '');
    var m = /(\d+(?:\.\d+)?)\s*(mg|밀리\s*그[램람]|mcg|µg|ug|마이크로\s*그[램람]|g)(?![a-z가-힣])/i.exec(s);
    if (!m) return null;
    var v = parseFloat(m[1]), u = m[2].toLowerCase(), mg = /mcg|µg|ug|마이크로/.test(u) ? v / 1000 : (u === 'g' ? v * 1000 : v);
    var rest = s.slice(m.index + m[0].length);
    var cnt = /(?:^|\s)(\d+(?:\.\d+)?)\s*(t|tab|tabs|정|캡슐|c|cap|caps|포|알)(?![a-z])/i.exec(rest), count = cnt ? parseFloat(cnt[1]) : 1;
    var f = null, low = rest.toLowerCase();
    if (/\bprn\b|필요\s*시/.test(low)) return { unit: mg, count: count, freq: null, daily: null, why: '필요시 복용 — 1일 용량을 정할 수 없음' };
    if (/\bqid\b|1일\s*4회|하루\s*4번|\bq6h\b/.test(low)) f = 4; else if (/\btid\b|1일\s*3회|하루\s*3번|\bq8h\b/.test(low)) f = 3;
    else if (/\bbid\b|1일\s*2회|하루\s*2번|\bq12h\b/.test(low)) f = 2; else if (/\bqd\b|\bqhs\b|\bqn\b|\bhs\b|\bdaily\b|1일\s*1회|하루\s*1번|취침/.test(low)) f = 1;
    if (f === null) return { unit: mg, count: count, freq: null, daily: null, why: '복용 횟수를 읽지 못함' };
    return { unit: mg, count: count, freq: f, daily: +(mg * count * f).toFixed(3), why: '' };
  }

  // ── 등가 환산 기준
  var AD = { ref: 'Hayasaka Y, et al. J Affect Disord 2015;180:179–184 (fluoxetine 40 mg/day 등가, RCT 기반)',
    eq: { fluoxetine: [40, '기준'], escitalopram: [18.0, 'Low'], sertraline: [98.5, 'High'], paroxetine: [34.0, 'High'], mirtazapine: [50.9, 'Moderate'], bupropion: [348.5, 'Moderate'], fluvoxamine: [143.3, 'Moderate'] },
    na: { citalopram: 1 } };
  var PPI = { ref: 'Kirchheiner J, et al. Eur J Clin Pharmacol 2009;65:19–31 (위 내 pH 기준 omeprazole 대비 상대 역가)',
    pot: { omeprazole: 1.00, pantoprazole: 0.23, lansoprazole: 0.90, esomeprazole: 1.60, rabeprazole: 1.82 } };
  function rangeOf(str) { var m = /(\d+(?:\.\d+)?)\s*[–~-]\s*(\d+(?:\.\d+)?)\s*mg/.exec(str || ''); if (m) return [+m[1], +m[2]]; m = /(\d+(?:\.\d+)?)\s*mg/.exec(str || ''); return m ? [+m[1], +m[1]] : null; }
  function equiv(fromId, toId, daily, rangeStr) {
    var res = { value: null, basis: null, ref: null, grade: null, expert: true, out: false, why: '' };
    var inAD = AD.eq[fromId] && AD.eq[toId], inPPI = PPI.pot[fromId] && PPI.pot[toId];
    if (!inAD && !inPPI) { res.why = (AD.na[toId] || AD.na[fromId]) ? 'Hayasaka 2015 에 citalopram 등가 자료가 없음' : '두 약 사이의 등가 환산 기준 없음'; return res; }
    res.ref = inAD ? AD.ref : PPI.ref; res.basis = inAD ? 'antidepressant' : 'ppi';
    if (inAD) res.grade = AD.eq[toId][1] === '기준' ? AD.eq[fromId][1] : AD.eq[toId][1];
    if (daily == null) { res.why = '현재 1일 용량을 읽지 못해 환산하지 않음'; return res; }
    var v = inAD ? daily * AD.eq[toId][0] / AD.eq[fromId][0] : daily * PPI.pot[fromId] / PPI.pot[toId];
    res.value = Math.round(v * 10) / 10; res.expert = false;
    var rg = rangeOf(rangeStr); if (rg && (res.value < rg[0] * 0.999 || res.value > rg[1] * 1.001)) { res.out = true; res.expert = true; res.why = '환산값이 일반 성인 용량 범위를 벗어남'; }
    return res;
  }

  // ── 대체약: 원 시연본 대체약표(용량 범위) + 가안 대체 목록 → 같은 과제 규칙으로 재검사
  var ALTX = root.ALT_MAP_ORIG || {};
  var EXTRA_ALT = { omeprazole: ['famotidine'], esomeprazole: ['famotidine'], lansoprazole: ['famotidine'] };
  // 대체약표에 없는 후보의 일반 성인 용량 범위(허가사항 기준 통상 범위)
  var RANGE_X = { sertraline: '50–200 mg/day' };
  function alternatives(id, profile) {
    var list = [], info = ALTX[id];
    if (info && info.alt) list.push(info.alt.toLowerCase());
    (D.ALT[id] || []).concat(EXTRA_ALT[id] || []).forEach(function (a) { if (list.indexOf(a) < 0) list.push(a); });
    if (!list.length) return info ? [] : null;
    return list.map(function (a) {
      var r = relate1(a, profile), nd = r.node || node(a);
      var fromTable = info && info.alt && info.alt.toLowerCase() === a;
      return { id: a, node: nd, rel: r.rel, rules: r.rules || [], review: r.review, range: fromTable ? info.altDose : (RANGE_X[a] || ''), mech: fromTable ? info.mech : '', why: fromTable ? info.why : '', qt: nd && nd.qt };
    });
  }

  // ── 엔진이 실제로 붙었는지 화면에 표시(왼쪽 메뉴 아래)
  function badge() { var f = document.querySelector('nav .foot'); if (!f || document.getElementById('ddi-badge')) return; var d = document.createElement('div'); d.id = 'ddi-badge'; d.style.cssText = 'margin-top:8px;opacity:1;color:#9fe3d8'; d.textContent = '병용약 엔진 DDI v2.6.1 작동 중 · DUR ' + KB.reg.meta.items.toLocaleString() + '품목 · 성분 ' + KB.nodes.length.toLocaleString(); f.appendChild(d); }
  if (typeof document !== 'undefined') { if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', badge); else badge(); }
  // ── 매칭 엔진 안의 기존 함수 교체
  E.screen = screen; E.normalize = normalize; E.parseList = parseList; E.node = node; E.alternatives = alternatives;
  E.relate = function (n, profile) { var r = relate1(n.en || n.id, profile); return { rel: r.rel === 'unassessed' ? 'unassessed' : r.rel, rules: r.rules, note: '', inferred: null }; };
  root.DDIX = { KB: KB, ENG: ENG, opts: opts, screen: screen, view: view, parseDose: parseDose, equiv: equiv, alternatives: alternatives, qtRef: qtRef, QTCAT: QTCAT,
    methodLabel: methodLabel, rebuild: function (mode) { KB = DDI.buildKB(root.DDI_SPEC, { mode: mode || 'demo', useRegister: true, useProducts: true }); VIEW = {}; this.KB = KB; }, AD: AD, PPI: PPI };
})(typeof window !== 'undefined' ? window : globalThis);
