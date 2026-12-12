/* 판정 엔진: 환자–시험 매칭 + 병용금기 스크리닝(J1~J4).
   논문 원고와 프로젝트 가이드의 기술을 따라 다시 구현한 것이며, 공표된 pipeline.js가 아니다.
   불변식: J1이 채택하지 않은 표기는 PASS에 도달할 수 없다. 미평가(unassessed)는 안전으로 접지 않는다. */
(function (root) {
  'use strict';
  var D = root.CTData || require('./data.js');

  var CFG = { tau: 0.85, tauHangul: 0.90, margin: 0.10, floor: 0.60, EPS: 1e-9 };

  // ================= J1 정규화 =================
  function isHangul(s) { return /[가-힣]/.test(s); }
  function normTerm(s) { return String(s || '').toLowerCase().replace(/[^a-z0-9가-힣]/g, ''); }
  function osa(a, b) {
    var la = a.length, lb = b.length, i, j;
    if (!la) return lb; if (!lb) return la;
    var d = [];
    for (i = 0; i <= la; i++) { d[i] = [i]; }
    for (j = 0; j <= lb; j++) { d[0][j] = j; }
    for (i = 1; i <= la; i++) for (j = 1; j <= lb; j++) {
      var c = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + c);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
    return d[la][lb];
  }
  function sim(a, b) { return 1 - osa(a, b) / Math.max(a.length, b.length); }

  var NODES = {}, TERMS = [], DICT = {};
  function buildDict() {
    NODES = {}; TERMS = []; DICT = {};
    D.KB.concat(D.REGISTER).forEach(function (n) {
      NODES[n.id] = n;
      [n.en, n.ko].concat(n.brandsEn || [], n.brandsKo || [], n.syn || []).forEach(function (t) {
        var k = normTerm(t); if (!k) return;
        if (!DICT[k]) { DICT[k] = []; TERMS.push(k); }
        if (DICT[k].indexOf(n.id) < 0) DICT[k].push(n.id);
      });
    });
  }
  buildDict();

  var FORM_KO = /(서방정|장용정|연질캡슐|캡슐|정|주사액|주사|시럽|현탁액|과립)$/;
  var FORM_EN = /^(tab|tabs|tablet|tablets|cap|caps|capsule|capsules|inj|injection|sr|er|xr|cr|xl|po|iv|oral|gel|cream|syrup)$/i;
  var STOP = /^(qd|bid|tid|qid|qhs|qn|hs|prn|qod|daily|once|twice|하루|1일|매일|아침|저녁|취침|식후|식전|필요시|복용|중)$/i;

  function extractMention(part) {
    var toks = part.replace(/^[\s\-•·*□■▶]+/, '').replace(/^\(?\d{1,2}[\.\)]\s+/, '').trim().split(/\s+/);
    var out = [];
    for (var i = 0; i < toks.length; i++) {
      var t = toks[i];
      if (/\d/.test(t) || STOP.test(t)) break;
      if (FORM_EN.test(t)) continue;
      out.push(t);
    }
    return out.join(' ');
  }
  function parseList(text) {
    var items = [];
    String(text || '').split('\n').forEach(function (line) {
      if (!line.trim()) return;
      line.split(/\s*[,;]\s*|\s+\+\s+/).forEach(function (part) {
        if (!part.trim()) return;
        var m = extractMention(part);
        if (m) items.push({ raw: part.trim(), mention: m });
      });
    });
    return items;
  }

  function normalize(mention, cfg) {
    cfg = cfg || CFG;
    var m0 = normTerm(mention);
    var res = { mention: mention, method: null, id: null, conf: 0, accepted: false, reason: null, candidates: [], tau: null };
    if (!m0) { res.reason = 'unrecognized'; return res; }
    var variants = [m0];
    if (isHangul(m0)) { var s = m0.replace(FORM_KO, ''); if (s !== m0 && s.length >= 2) variants.push(s); }
    // 1) exact
    for (var v = 0; v < variants.length; v++) {
      var ids = DICT[variants[v]];
      if (ids) {
        if (ids.length === 1) { res.method = 'exact'; res.id = ids[0]; res.conf = 1; res.accepted = true; return res; }
        res.method = 'exact'; res.reason = 'ambiguous'; res.candidates = ids.slice(); return res;
      }
    }
    var m = variants[variants.length - 1];
    var hangul = isHangul(m);
    var tau = hangul && cfg.tauHangul ? cfg.tauHangul : cfg.tau;
    res.tau = tau;
    // 2) prefix (라틴 표기, 5자 이상)
    if (!hangul && m.length >= 5) {
      var byId = {};
      TERMS.forEach(function (t) {
        if (!isHangul(t) && t.length > m.length && t.indexOf(m) === 0) {
          DICT[t].forEach(function (id) { var sc = 0.70 + 0.30 * (m.length / t.length); if (!byId[id] || sc > byId[id]) byId[id] = sc; });
        }
      });
      var pid = Object.keys(byId);
      if (pid.length > 1) { res.method = 'prefix'; res.reason = 'ambiguous'; res.candidates = pid; return res; }
      if (pid.length === 1) {
        res.method = 'prefix'; res.id = pid[0]; res.conf = byId[pid[0]]; res.candidates = pid;
        if (res.conf >= cfg.tau - cfg.EPS) res.accepted = true; else res.reason = 'low-confidence-prefix';
        return res;
      }
    }
    // 3) fuzzy (같은 문자 체계끼리만 비교)
    var best = {};
    TERMS.forEach(function (t) {
      if (isHangul(t) !== hangul) return;
      var mx = Math.max(t.length, m.length);
      if (Math.abs(t.length - m.length) > (1 - cfg.floor) * mx + cfg.EPS) return;
      var sc = sim(m, t);
      DICT[t].forEach(function (id) { if (!(id in best) || sc > best[id]) best[id] = sc; });
    });
    var ranked = Object.keys(best).map(function (id) { return [id, best[id]]; }).sort(function (a, b) { return b[1] - a[1]; });
    if (!ranked.length || ranked[0][1] < cfg.floor - cfg.EPS) { res.reason = 'unrecognized'; return res; }
    res.method = 'fuzzy'; res.id = ranked[0][0]; res.conf = ranked[0][1];
    res.candidates = ranked.slice(0, 3).filter(function (r) { return r[1] >= cfg.floor - cfg.EPS; }).map(function (r) { return r[0]; });
    var second = ranked.length > 1 ? ranked[1][1] : 0;
    if (res.conf >= tau - cfg.EPS) {
      if (res.conf - second >= cfg.margin - cfg.EPS) res.accepted = true; else res.reason = 'ambiguous';
    } else res.reason = 'low-confidence-fuzzy';
    return res;
  }

  // ================= J2~J3 규칙 판정 =================
  var RANK = { permitted: 0, caution: 1, review: 2, prohibited: 3 };
  function profileOf(trial) {
    if (!trial) return null;
    if (trial.profile !== undefined) return trial.profile; // IRB에서 만든 과제: 직접 규칙 또는 null
    var pt = D.PROFILE_TYPES[trial.profileType];
    if (!pt) return null;
    return { name: pt.name, desc: pt.desc, virtual: true, rules: pt.rules.map(function (r) { var R = D.RULES[r[0]]; return { id: R.id, label: R.label, test: R.test, level: r[1] }; }), unmapped: [] };
  }
  function ruleHits(node, clsList, profile) {
    var hits = [];
    profile.rules.forEach(function (R) {
      var t = R.test, ok = false;
      if (t.mech) ok = (node.mech || []).some(function (x) { return x[0] === t.mech[0] && x[1] === t.mech[1] && x[2] === t.mech[2]; });
      else if (t.cls) ok = clsList.indexOf(t.cls) >= 0;
      else if (t.tag) ok = (node.tags || []).indexOf(t.tag) >= 0;
      if (ok) hits.push(R);
    });
    return hits;
  }
  function relate(node, profile) {
    var out = { rel: 'permitted', rules: [], note: '', inferred: null };
    var clsList = [node.cls];
    if (node.reg) {
      var cm = node.classNo ? D.CLASS_MAP[node.classNo] : null;
      clsList = cm ? cm.cls : [];
      var h = ruleHits(node, clsList, profile);
      if (h.length) {
        h.sort(function (a, b) { return RANK[b.level] - RANK[a.level]; });
        out.rel = h[0].level; out.rules = h; out.inferred = cm.label;
        out.note = '등록부 약효분류 ' + cm.label + '로 분류를 추론(올리는 방향만 적용)';
      } else { out.rel = 'unassessed'; out.note = cm ? '약효분류 ' + cm.label + '에 걸리는 규칙 없음 · 상호작용 미평가' : '등록부에 이름만 있음 · 상호작용 미평가'; }
      return out;
    }
    var hits = ruleHits(node, clsList, profile);
    if (hits.length) { hits.sort(function (a, b) { return RANK[b.level] - RANK[a.level]; }); out.rel = hits[0].level; out.rules = hits; }
    return out;
  }

  var REASON_KO = {
    'unrecognized': '모르는 약', 'unassessed': '아는 약 · 상호작용 미평가', 'low-confidence-prefix': '약어 · 확신 부족',
    'low-confidence-fuzzy': '유사 표기 · 확신 부족', 'ambiguous': '후보가 여러 개', 'rule-grade': '규칙 등급 미확정', 'no-profile': 'DDI 프로파일 미배정'
  };

  // ================= J4 목록 판정 =================
  function screen(text, profile, cfg) {
    var items = parseList(text), seen = {};
    items.forEach(function (it) {
      var j1 = normalize(it.mention, cfg);
      it.j1 = j1; it.node = j1.accepted ? NODES[j1.id] : null;
      it.rel = null; it.rules = []; it.note = ''; it.review = null; it.dup = false;
      if (!j1.accepted) { it.review = j1.reason; return; }
      if (seen[j1.id]) it.dup = true; seen[j1.id] = true;
      if (!profile) { it.review = 'no-profile'; return; }
      var r = relate(it.node, profile);
      it.rules = r.rules; it.note = r.note; it.inferred = r.inferred;
      if (r.rel === 'unassessed') { it.rel = 'unassessed'; it.review = 'unassessed'; }
      else if (r.rel === 'review') { it.rel = 'review'; it.review = 'rule-grade'; }
      else it.rel = r.rel;
    });
    var n = { prohibited: 0, caution: 0, review: 0, permitted: 0 };
    items.forEach(function (it) { if (it.review) n.review++; else n[it.rel]++; });
    var verdict = !items.length ? 'EMPTY' : n.prohibited ? 'FAIL' : n.review ? 'REVIEW' : n.caution ? 'CONDITIONAL' : 'PASS';
    var listNote = '';
    if (profile && profile.unmapped && profile.unmapped.length && (verdict === 'PASS' || verdict === 'CONDITIONAL')) {
      verdict = 'REVIEW'; listNote = '지식베이스로 판정할 수 없는 계획서 규칙 ' + profile.unmapped.length + '건(' + profile.unmapped.join(', ') + ')은 사람이 확인해야 합니다.';
    }
    if (!profile && items.length) listNote = 'DDI 프로파일이 배정되지 않은 과제입니다. 약 이름만 정규화했고 판정은 하지 않았습니다.';
    return { items: items, counts: n, verdict: verdict, note: listNote, profile: profile };
  }

  function alternatives(id, profile) {
    var list = D.ALT[id];
    if (!list || !profile) return null;
    return list.map(function (a) { var r = relate(NODES[a], profile); return { id: a, node: NODES[a], rel: r.rel, rules: r.rules }; });
  }

  // 기존 방식 재현: 라틴 성분명 부분 문자열 일치, 못 찾은 약은 안전 처리
  function legacy(text, profile) {
    var low = String(text || '').toLowerCase(), n = { prohibited: 0, caution: 0 };
    if (profile) D.KB.forEach(function (node) {
      if (low.indexOf(node.en.toLowerCase()) >= 0) { var r = relate(node, profile); if (r.rel === 'prohibited') n.prohibited++; else if (r.rel === 'caution') n.caution++; }
    });
    return n.prohibited ? 'FAIL' : n.caution ? 'CONDITIONAL' : 'PASS';
  }

  // ================= 매칭 =================
  var BM_POS = /^(\+|3\+|2\+|양성|POSITIVE|POS|증폭|AMP|AMPLIFICATION|과발현|OVEREXPRESSION|HIGH|H)$/;
  function bmTokens(raw) {
    var s = String(raw || '').toUpperCase().replace(/TNBC/g, '').trim(); if (!s) return [];
    if (/없음|ALL|전체/.test(s)) return [{ g: '*', v: '' }];
    var out = [], lastG = '';
    s.split('/').map(function (x) { return x.trim(); }).filter(Boolean).forEach(function (part) {
      var m = part.match(/^([A-Z][A-Z0-9.\-]*?)(\+|-)?(?:\s+(.*))?$/), g = '', v = '';
      var hy = part.match(/^(FLT3|HER2)[\s\-]+(ITD|TKD.*|LOW)$/);
      if (hy) { m = [part, hy[1], '', hy[2]]; }
      if (m) { g = m[1]; v = ((m[2] || '') + ' ' + (m[3] || '')).trim(); }
      if (/^(변이|융합|재배열|MUTATION|FUSION)$/.test(v)) v = '';
      var isVar = function (x) { return /^[A-Z]\d+[A-Z]?$/.test(x) || /^EX(ON)?\d+/.test(x) || /(DEL|INS|DUP)$/.test(x); };
      if (/^[0-9]$/.test(part) && lastG) { g = lastG.replace(/[0-9]$/, '') + part; v = ''; }
      else if (lastG && isVar(part.replace(/\s+/g, ''))) { g = lastG; v = part; }
      else if (!m) { g = lastG; v = part; }
      g = g.replace(/-$/, ''); if (g === 'MSI' || g === 'MSI-H') { g = 'MSI'; v = 'H'; } if (g === 'TMB-H') { g = 'TMB'; v = 'H'; } if (g === 'DMMR') { g = 'MSI'; v = 'H'; }
      v = v.replace(/\s+/g, '').replace(/^-$/, 'NEG');
      if (v === '-' || /야생형|WT|WILD/.test(v)) v = 'WT';
      if (BM_POS.test(v) || v === '') v = v === '' ? '' : 'POS';
      out.push({ g: g, v: v }); lastG = g;
    });
    return out;
  }
  var GENE_BASE = ['KRAS', 'NRAS', 'HRAS', 'RAS', 'EGFR', 'ALK', 'ROS1', 'RET', 'MET', 'BRAF', 'HER2', 'ERBB2', 'BRCA1', 'BRCA2', 'PIK3CA', 'FGFR1', 'FGFR2', 'FGFR3', 'FGFR4', 'FGFR2B', 'NTRK', 'IDH1', 'IDH2', 'FLT3', 'CD19', 'CD20', 'BCMA', 'PD-L1', 'MSI', 'TMB', 'HRD', 'CLDN18.2', 'GPC3', 'HR', 'ER', 'PR', 'KIT', 'PDGFRA', 'TP53', 'KMT2A', 'NPM1', 'BCR-ABL', 'ESR1', 'AKT1', 'PTEN', 'STK11', 'KEAP1', 'NRG1', 'DLL3', 'TROP2', 'CEA', 'MUC16'];
  function knownGenes() { var k = {}; GENE_BASE.forEach(function (g) { k[g] = 1; }); D.TRIALS.forEach(function (t) { bmTokens(t.biomarker).forEach(function (x) { if (x.g) k[x.g] = 1; }); }); return k; }
  function bmMatch(trial, patientRaw) {
    var trialBm = trial.biomarker;
    var T = bmTokens(trialBm);
    if (T.length && T[0].g === '*') return { st: 'PASS', pts: 40, why: '바이오마커 제한 없음' };
    var P = String(patientRaw || '').split(/[,;，]/).reduce(function (a, x) { return a.concat(bmTokens(x)); }, []);
    if (!P.length) return { st: 'ASK', pts: 0, why: '미입력 → 확인 필요' };
    var all = trial.bmAll || String(trialBm).indexOf('HR+/HER2-') >= 0;
    // 알려지지 않은 유전자명(예: KRAD)은 오타일 수 있으므로 비슷한 기준 유전자와 만나면 '불충족'이 아니라 '확인 필요'로 둔다
    var KNOWN = knownGenes(), unk = P.filter(function (p) { return p.g && p.g !== '*' && !KNOWN[p.g]; });
    var near = function (tg) { for (var i = 0; i < unk.length; i++) { var u = unk[i]; if (Math.abs(u.g.length - tg.length) <= 1 && osa(u.g, tg) <= 1) return u; } return null; };
    var fam = function (a, b) { return a === b || (a === 'RAS' && /^(K|N)RAS$/.test(b)) || (b === 'RAS' && /^(K|N)RAS$/.test(a)); };
    var one = function (t) {
      var best = null;
      for (var i = 0; i < P.length; i++) {
        var p = P[i];
        if (!fam(t.g, p.g)) continue;
        var tn = t.v.match(/^(CPS|TPS)[≥>=]*(\d+)/), pn = p.v.match(/^(?:CPS|TPS)?[≥>=]*(\d+)/);
        if (tn) { if (pn) return +pn[1] >= +tn[2] ? { st: 'PASS' } : { st: 'FAIL', why: t.g + ' ' + pn[1] + ' < 기준 ' + tn[2] }; best = best || { st: 'REVIEW', why: t.g + ' 수치 확인 필요' }; continue; }
        if (t.v === 'WT') return p.v === 'WT' ? { st: 'PASS' } : { st: 'FAIL', why: p.g + ' 변이 → ' + t.g + ' 야생형 기준 불충족' };
        if (t.v === 'NEG') { if (p.v === 'NEG') return { st: 'PASS' }; best = { st: 'FAIL', why: t.g + ' 음성 기준 불충족' }; continue; }
        if (!t.v || t.v === 'POS') { if (p.v === 'NEG') { best = { st: 'FAIL', why: t.g + ' 음성' }; continue; } return { st: 'PASS' }; }
        if (!p.v || p.v === 'POS') { best = best || { st: 'REVIEW', why: t.g + ' 변이형(' + t.v + ') 확인 필요' }; continue; }
        if (p.v === t.v || p.v.indexOf(t.v) === 0 || t.v.indexOf(p.v) === 0) return { st: 'PASS' };
        best = { st: 'FAIL', why: p.g + ' ' + p.v + ' ≠ 기준 ' + t.v };
      }
      if (!best) { var u = near(t.g); if (u) {
        P.push({ g: t.g, v: u.v }); var rr = one(t); P.pop();
        return rr.st === 'PASS' ? { st: 'REVIEW', why: '「' + u.g + '」는 알려진 유전자명이 아님 → ' + t.g + ' 오타로 보면 기준 충족 · 유전자명 확인' } : { st: rr.st, why: (rr.why || '') + ' (「' + u.g + '」를 ' + t.g + ' 오타로 본 경우)' };
      } }
      return best || { st: 'FAIL', why: '기준 ' + trialBm };
    };
    var rs = T.map(one), r;
    var pick = function (st) { for (var i = 0; i < rs.length; i++) if (rs[i].st === st) return rs[i]; return null; };
    if (all) r = pick('FAIL') || pick('REVIEW') || { st: 'PASS' };
    else r = pick('PASS') || pick('REVIEW') || rs[0];
    return { st: r.st, pts: r.st === 'PASS' ? 40 : r.st === 'REVIEW' ? 20 : 0, why: r.st === 'PASS' ? trialBm + ' 일치' : r.why };
  }
  function lineMatch(tl, pl) {
    if (!pl) return { st: 'ASK', pts: 0, why: '미입력' };
    var pR = /재발|불응/.test(pl), pN = pR ? 9 : parseInt(pl, 10) || 0, pPlus = /이상/.test(pl), tN = parseInt(tl, 10) || 0;
    var st = 'FAIL', why = '기준 ' + tl + ' · 환자 ' + pl;
    if (tl === pl) st = 'PASS';
    else if (/^유지/.test(tl)) { st = 'REVIEW'; why = '유지요법 대상 여부 확인'; }
    else if (/재발/.test(tl)) { st = pR ? 'PASS' : pN >= 2 ? 'REVIEW' : 'FAIL'; if (st === 'REVIEW') why = '재발/불응 여부 확인'; }
    else if (/이상/.test(tl)) st = pN >= tN ? 'PASS' : 'FAIL';
    else if (tN && pPlus && pN <= tN) { st = 'REVIEW'; why = '정확한 치료 차수 확인 (기준 ' + tl + ')'; }
    else if (tN && pR && tN >= 2) { st = 'REVIEW'; why = '재발/불응 → 실제 이전 치료 횟수 확인 (기준 ' + tl + ')'; }
    else if (tN && pN === tN) st = 'PASS';
    return { st: st, pts: st === 'PASS' ? 20 : st === 'REVIEW' ? 10 : 0, why: st === 'PASS' ? tl + ' 충족' : why };
  }
  function ageMatch(c, a) {
    if (!a) return { st: 'ASK', pts: 0, why: '미입력' };
    var rng = c.ageMin + '세 이상' + (c.ageMax ? ' ' + c.ageMax + '세 이하' : '');
    return (a >= c.ageMin && (!c.ageMax || a <= c.ageMax)) ? { st: 'PASS', pts: 15, why: a + '세 (' + rng + ')' } : { st: 'FAIL', pts: 0, why: a + '세 → 기준 ' + rng + ' 밖' };
  }
  function ecogMatch(c, e) {
    if (e === '' || e === null || e === undefined) return { st: 'ASK', pts: 0, why: '미입력' };
    e = +e; var mx = c.ecogMax === null || c.ecogMax === undefined ? 1 : c.ecogMax;
    return e <= mx ? { st: 'PASS', pts: 15, why: e + ' (기준 0–' + mx + ')' } : { st: 'FAIL', pts: 0, why: e + ' → 기준 0–' + mx + ' 밖' };
  }
  function hsBrain(c, v) {
    if (!v) return { st: 'NA', why: '미확인' };
    if (c.brain === 'unknown' || !c.brain) return v === 'none' ? { st: 'PASS', why: '없음' } : { st: 'REVIEW', why: '과제 기준 미기재 → 확인' };
    if (v === 'none') return { st: 'PASS', why: '없음' };
    if (v === 'lmd') return { st: 'FAIL', why: 'LMD → 제외' };
    if (v === 'untreated') return { st: 'FAIL', why: '미치료/증상 뇌전이 → 제외' };
    return c.brain === 'none' ? { st: 'FAIL', why: '뇌전이 이력 → 제외' } : { st: 'PASS', why: '치료 후 안정 → 허용' };
  }
  function hsMeasurable(c, v) {
    if (!v) return { st: 'NA', why: '미확인' };
    if (!c.measurable) return { st: 'PASS', why: '측정 병변 불요' };
    return v === 'yes' ? { st: 'PASS', why: '있음' } : { st: 'FAIL', why: '측정 병변 없음 → 제외' };
  }
  function hsViral(c, v) {
    if (!v) return { st: 'NA', why: '미확인' };
    if (v === 'neg') return { st: 'PASS', why: '음성' };
    if (v === 'hbv_act') return c.hepTox ? { st: 'FAIL', why: '활동성 HBV → 항바이러스 치료 후 재평가' } : { st: 'REVIEW', why: '활동성 HBV → 연구자 확인' };
    if (v === 'hbv_ctrl') return { st: 'REVIEW', why: 'HBV 조절 중 → HBV DNA 확인' };
    if (v === 'hcv') return { st: 'REVIEW', why: 'HCV → 간기능·치료력 확인' };
    return { st: 'REVIEW', why: 'HIV 조절 중 → CD4·ART 상호작용 확인' };
  }
  function hsImmune(c, v) {
    if (!v) return { st: 'NA', why: '미확인' };
    if (v === 'none') return { st: 'PASS', why: '해당 없음' };
    if (!c.io) return { st: 'REVIEW', why: '비면역 요법 → 연구자 확인' };
    return { st: 'FAIL', why: (v === 'tx' ? '이식 이력' : v === 'ai' ? '자가면역(전신치료)' : '자가면역+이식') + ' → 면역요법 제외' };
  }
  var LABDEF = [
    ['anc', 'ANC', 'min', '×10³/μL'], ['plt', 'Platelet', 'min', '×10³/μL'], ['hb', 'Hb', 'min', 'g/dL'], ['ast', 'AST/ALT', 'max', '×ULN'],
    ['bili', 'Bilirubin', 'max', '×ULN'], ['crcl', 'CrCl', 'min', 'mL/min'], ['lvef', 'LVEF', 'min', '%'], ['qtc', 'QTcF', 'max', 'ms']
  ];
  // 경계(재검 확인) 허용폭: 기본은 기준값의 10%. 측정 단위의 절대 차이가 임상 의미를 갖는 항목은 절대값으로 둔다(잠정값 · 임상 확인 필요)
  //  QTcF ±10 ms: ICH E14 의 '규제상 우려 역치'(평균 증가 상한 약 10 ms)를 차용. 10% 를 쓰면 470 ms 기준에서 517 ms 까지 '경계'가 되는 문제를 막는다
  //  LVEF ±5 %p: 절대 백분율 포인트
  var LABTOL = { qtc: { abs: 10, note: '±10 ms (ICH E14 차용 · 잠정)' }, lvef: { abs: 5, note: '±5 %p (잠정)' } };
  function labNear(k, v, th) { var t = LABTOL[k]; return t ? Math.abs(v - th) <= t.abs : Math.abs(v - th) / th <= 0.10; }
  function labChecks(c, labs) {
    var out = [];
    LABDEF.forEach(function (d) {
      var th = c.labs ? c.labs[d[0]] : null;
      if (th === null || th === undefined) return;
      var v = labs ? labs[d[0]] : null, sym = d[2] === 'min' ? '≥' : '≤', lim = sym + ' ' + th + ' ' + d[3];
      if (v === null || v === undefined || v === '' || isNaN(v)) { out.push({ k: d[1], st: 'NA', why: '미확인 (기준 ' + lim + ')' }); return; }
      v = +v;
      var ok = d[2] === 'min' ? v >= th : v <= th;
      var near = labNear(d[0], v, th);
      if (ok) out.push({ k: d[1], st: 'PASS', why: v + ' (기준 ' + lim + ')' });
      else if (near) out.push({ k: d[1], st: 'REVIEW', why: v + ' → 기준 ' + lim + ' 경계 · 재검 확인' });
      else out.push({ k: d[1], st: 'FAIL', why: v + ' → 기준 ' + lim + ' 불충족' });
    });
    return out;
  }
  function cancerFit(t, cancer, biomarker) {
    // 암종 계층 판정(cancer-tax.js): 같음 · 시험이 상위 분류 · 환자 세부 미상(확인) · 종양 불문(바이오마커 필요)
    var f = root.CT.fit(t.cancer, cancer);
    if (!f) return false;
    // 종양 불문 과제: 바이오마커가 맞지 않으면 제외, 아직 모르면(미입력) 후보로 남기고 '확인 필요'(모르면 탈락시키지 않는다)
    if (f.rel === 'agnostic') return !biomarker || bmMatch(t, biomarker).st !== 'FAIL';
    return true;
  }
  function cancerCrit(t, pt) {
    var CT = root.CT, f = CT.fit(t.cancer, pt.cancer) || { rel: 'agnostic', term: '고형암' }, L = CT.label, pl = L(pt.cancer) + (pt.cancerNote ? ' · ' + pt.cancerNote : '');
    if (f.rel === 'agnostic') return { k: '암종', st: 'PASS', pts: 10, why: '종양 불문(tumor-agnostic) · ' + pl + (pt.biomarker ? '' : ' · 바이오마커 ' + t.biomarker + ' 확인 시 대상') };
    if (f.rel === 'exact') return { k: '암종', st: 'PASS', pts: 10, why: pl + ' 포함' };
    if (f.rel === 'parent') return { k: '암종', st: 'PASS', pts: 10, why: pl + ' ⊂ 시험 기준 ' + f.term };
    return { k: '암종', st: 'REVIEW', pts: 5, why: '시험은 ' + L(f.term) + ' · 환자 세부 유형(' + pl + ') 확인 필요' };
  }
  function matchTrial(t, pt) {
    var c = t.crit;
    var crit = [
      cancerCrit(t, pt),
      Object.assign({ k: '바이오마커' }, bmMatch(t, pt.biomarker)),
      Object.assign({ k: '치료선' }, lineMatch(t.line, pt.line)),
      Object.assign({ k: '나이' }, ageMatch(c, pt.age)),
      Object.assign({ k: 'ECOG' }, ecogMatch(c, pt.ecog))
    ];
    var hard = [Object.assign({ k: '뇌전이' }, hsBrain(c, pt.brain)), Object.assign({ k: '측정병변' }, hsMeasurable(c, pt.meas)), Object.assign({ k: '바이러스' }, hsViral(c, pt.viral)), Object.assign({ k: '면역·이식' }, hsImmune(c, pt.imm))];
    var labs = labChecks(c, pt.labs);
    var timing = [];
    if (c.washoutWeeks) {
      if (pt.lastTx === null || pt.lastTx === undefined || pt.lastTx === '') timing.push({ k: 'Washout', st: 'NA', why: '마지막 치료일 미확인 (기준 ' + c.washoutWeeks + '주)' });
      else { var need = c.washoutWeeks * 7 - pt.lastTx; timing.push(need <= 0 ? { k: 'Washout', st: 'PASS', why: pt.lastTx + '일 경과 (기준 ' + c.washoutWeeks + '주)' } : { k: 'Washout', st: 'REVIEW', why: need + '일 뒤 충족 (기준 ' + c.washoutWeeks + '주)' }); }
    }
    if (c.tissue) timing.push(pt.tissue === 'yes' ? { k: '조직', st: 'PASS', why: '보관 조직 있음' } : pt.tissue === 'no' ? { k: '조직', st: 'REVIEW', why: '보관 조직 없음 → 생검 필요' } : { k: '조직', st: 'NA', why: '조직 요건 있음 · 미확인' });

    // 운영 상태: 코호트 단위 슬롯
    var slots = t.slots, cohort = null, op = null;
    var cs = D.COHORTS[t.id];
    if (cs) {
      cohort = null;
      cs.forEach(function (x) { var f = root.CT.fit(x.cancer, pt.cancer); if (!cohort && f && (f.rel === 'exact' || f.rel === 'parent')) cohort = x; });
      if (cohort) slots = cohort.slots; else { crit[0] = { k: '암종', st: 'FAIL', pts: 0, why: root.CT.label(pt.cancer) + ' 코호트 없음' }; }
    }
    if (t.status !== 'open') op = '모집 마감';
    else if (slots === null || slots === undefined) op = '슬롯 미입력 · CRC 입력 대기';
    else if (slots <= 0) op = cohort ? '코호트 ' + cohort.id + '(' + cohort.cancer + ') 슬롯 0' : '잔여 슬롯 0';

    var known = crit.concat(hard, labs, timing).filter(function (x) { return x.st !== 'NA'; });
    var fail = known.filter(function (x) { return x.st === 'FAIL'; });
    var pend = known.filter(function (x) { return x.st === 'REVIEW' || x.st === 'ASK'; });
    var grp = fail.length ? 2 : op ? 3 : pend.length ? 1 : 0;
    var score = crit.reduce(function (s, x) { return s + (x.pts || 0); }, 0);
    return { trial: t, crit: crit, hard: hard, labs: labs, timing: timing, grp: grp, score: score, slots: slots, cohort: cohort, op: op, fail: fail, pend: pend };
  }
  var BURDEN = { PASS: 0, CONDITIONAL: 1, REVIEW: 2, FAIL: 3, EMPTY: 0, SKIP: 0 };
  function matchAll(pt, cfg) {
    var res = D.TRIALS.filter(function (t) { return cancerFit(t, pt.cancer, pt.biomarker); }).map(function (t) {
      var r = matchTrial(t, pt);
      // 병용약 판정은 선택 사항(과제 매칭 먼저, 병용약은 켰을 때만). 판정은 ddi-bridge.js 가 교체한 엔진을 쓴다
      r.ddi = (r.grp === 2) ? null : (pt.ddi ? API.screen(pt.meds, profileOf(t), cfg) : { verdict: 'SKIP', counts: { prohibited: 0, caution: 0, review: 0, permitted: 0 }, items: [], note: '', profile: profileOf(t) });
      return r;
    });
    res.sort(function (a, b) {
      if (a.grp !== b.grp) return a.grp - b.grp;
      var da = a.ddi ? BURDEN[a.ddi.verdict] * 100 + a.ddi.counts.prohibited * 10 + a.ddi.counts.review + a.ddi.counts.caution : 0;
      var db = b.ddi ? BURDEN[b.ddi.verdict] * 100 + b.ddi.counts.prohibited * 10 + b.ddi.counts.review + b.ddi.counts.caution : 0;
      return da - db || b.score - a.score || (b.slots || 0) - (a.slots || 0);
    });
    return res;
  }

  // ================= 과제별 예시 생성 =================
  function poolsFor(profile) {
    var P = [], C = [], U = [];
    D.KB.forEach(function (n) { var r = profile ? relate(n, profile).rel : 'permitted'; (r === 'prohibited' ? P : r === 'caution' ? C : U).push(n); });
    U.reverse(); // 흔한 비해당 약을 먼저 고른다
    return { P: P, C: C, U: U };
  }
  function pick(arr, k, off) { var out = []; for (var i = 0; i < k && arr.length; i++) out.push(arr[(off + i * 3) % arr.length]); return out.filter(function (x, i, a) { return a.indexOf(x) === i; }); }
  function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }
  var SCEN = [
    ['mix', '① 성분명 · 복합'], ['brand', '② 상품명 · 한글'], ['abbr', '③ 약어 · 오타'], ['edge', '④ 지식베이스 밖 · 미평가'], ['confus', '⑤ 한글 혼동 표기 단독'], ['clean', '⑥ 문제 없는 목록']
  ];
  function scenario(trial, kind) {
    var profile = profileOf(trial), po = poolsFor(profile), off = parseInt(trial.id.replace(/\D/g, ''), 10) || 0, rows = [];
    var add = function (text, node) { rows.push({ text: text, gold: node ? (profile ? relate(node, profile).rel : 'permitted') : 'permitted', goldId: node ? node.id : null }); };
    var U = pick(po.U, 4, off), P = pick(po.P, 2, off), C = pick(po.C, 1, off);
    if (kind === 'mix') {
      P.forEach(function (n) { add(cap(n.en) + ' 1T BID', n); }); C.forEach(function (n) { add(cap(n.en) + ' 1T QD', n); }); U.slice(0, 3).forEach(function (n) { add(cap(n.en) + ' 1T QD', n); });
    } else if (kind === 'brand') {
      P.slice(0, 1).forEach(function (n) { add((n.brandsKo[0] || n.ko) + ' 1정 1일 2회', n); });
      C.forEach(function (n) { add(n.ko + ' 1정 1일 1회', n); });
      U.slice(0, 3).forEach(function (n, i) { add((i % 2 ? (n.brandsEn[0] || cap(n.en)) : (n.brandsKo[0] || n.ko)) + ' 1정 1일 1회', n); });
    } else if (kind === 'abbr') {
      P.slice(0, 1).forEach(function (n) { add(cap(n.en.slice(0, Math.ceil(n.en.length * 0.62))) + ' 1T BID', n); });
      (P[1] ? [P[1]] : C).forEach(function (n) { add(cap(n.en.slice(0, 5)) + ' 1T QD', n); });
      U.slice(0, 1).forEach(function (n) { var e = n.en; add(cap(e.slice(0, 2) + e[3] + e[2] + e.slice(4)) + ' 1T QD', n); });
      U.slice(1, 3).forEach(function (n) { add(cap(n.en) + ' 1T QD', n); });
    } else if (kind === 'edge') {
      var g = null;
      D.GOLD_ONLY.forEach(function (x) { if (!g && profile && relate(x, profile).rel === 'prohibited') g = x; });
      if (g) add(g.ko + ' 1정 1일 1회', g);
      var reg = D.REGISTER[0], regGold = { cls: 'systemic corticosteroid', mech: [], tags: [] };
      add(reg.brandsKo[0] + ' 6mg QD', regGold); rows[rows.length - 1].goldId = reg.id;
      add(D.REGISTER[1].brandsKo[0] + ' 100mg TID', null);
      add('홍삼정 1포 QD', null);
      U.slice(0, 2).forEach(function (n) { add(n.ko + ' 1정 QD', n); });
    } else if (kind === 'confus') {
      var g2 = null;
      D.GOLD_ONLY.forEach(function (x) { if (!g2 && profile && relate(x, profile).rel === 'prohibited') g2 = x; });
      if (g2) add(g2.ko + ' 1정 1일 1회', g2);
      U.slice(0, 3).forEach(function (n) { add(cap(n.en) + ' 1T QD', n); });
    } else {
      pick(po.U, 5, off + 1).forEach(function (n, i) { add((i % 2 ? n.ko : cap(n.en)) + ' 1T QD', n); });
    }
    return { rows: rows, text: rows.map(function (r) { return r.text; }).join('\n'), hasProhibited: rows.some(function (r) { return r.gold === 'prohibited'; }) };
  }
  function patientFor(trial) {
    var c = trial.crit, cancer = trial.cancer.split('/')[0].replace(/\(.*\)/, '');
    if (/^고형암/.test(cancer)) cancer = '폐암';
    var bm = trial.biomarker;
    if (/없음/.test(bm)) bm = ''; else if (trial.bmAll) bm = bm.replace(/\//g, ', '); else if (bm.indexOf('HR+/HER2-') >= 0) bm = 'HR+, HER2-'; else bm = bm.split('/')[0];
    bm = bm.replace('CPS≥5', 'CPS 10').replace('RAS 야생형', 'KRAS 야생형').replace('BRCA1', 'BRCA1').replace('FLT3 변이', 'FLT3-ITD');
    var line = trial.line.replace(' 이상', '');
    var labs = {}; Object.keys(D.NORMAL).forEach(function (k) { labs[k] = D.NORMAL[k]; });
    return { id: 'EX-' + trial.id, label: trial.id + ' 맞춤 예시', cancer: cancer, biomarker: bm, line: line, age: 58, ecog: '1', brain: 'none', meas: 'yes', viral: 'neg', imm: 'none', labs: labs, lastTx: c.washoutWeeks ? c.washoutWeeks * 7 + 7 : null, tissue: 'yes', meds: scenario(trial, 'mix').text };
  }

  // ================= 자체 점검 =================
  function selfCheck(cfg) {
    var rows = [], tot = { lists: 0, withP: 0, legacyUnsafe: 0, newUnsafe: 0, reviewItems: 0, autoPass: 0, noP: 0, falseFail: 0 };
    SCEN.forEach(function (s) {
      var r = { kind: s[1], lists: 0, withP: 0, legacyUnsafe: 0, newUnsafe: 0, reviewItems: 0, autoPass: 0, noP: 0 };
      D.TRIALS.forEach(function (t) {
        var profile = profileOf(t); if (!profile) return;
        var sc = scenario(t, s[0]), res = screen(sc.text, profile, cfg), lg = legacy(sc.text, profile);
        r.lists++; r.reviewItems += res.counts.review;
        if (sc.hasProhibited) { r.withP++; if (lg !== 'FAIL') r.legacyUnsafe++; if (res.verdict === 'PASS' || res.verdict === 'CONDITIONAL') r.newUnsafe++; }
        else { r.noP++; if (res.verdict === 'PASS' || res.verdict === 'CONDITIONAL') r.autoPass++; if (res.verdict === 'FAIL') tot.falseFail++; }
      });
      Object.keys(r).forEach(function (k) { if (k !== 'kind') tot[k] += r[k]; });
      rows.push(r);
    });
    return { rows: rows, total: tot };
  }

  var API = {
    CFG: CFG, normalize: normalize, parseList: parseList, screen: screen, relate: relate, alternatives: alternatives, legacy: legacy,
    profileOf: profileOf, matchTrial: matchTrial, matchAll: matchAll, cancerFit: cancerFit, scenario: scenario, patientFor: patientFor,
    selfCheck: selfCheck, SCEN: SCEN, REASON_KO: REASON_KO, LABDEF: LABDEF, LABTOL: LABTOL, bmMatch: bmMatch, lineMatch: lineMatch, labChecks: labChecks, node: function (id) { return NODES[id]; }, sim: sim, rebuild: buildDict
  };
  root.CTEngine = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
})(typeof window !== 'undefined' ? window : globalThis);
