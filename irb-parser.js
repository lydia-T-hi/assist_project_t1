/* IRB 계획서 요약 → 과제 초안 추출기 (결정적 규칙, LLM 없음)
   원칙: 찾지 못한 값은 추정하지 않고 '미기재', 애매한 값은 '확인 필요'로 남긴다. */
(function (root) {
  'use strict';

  var HEADS = [
    ['protocolNo', /^(임상시험\s*)?(계획서|프로토콜)\s*번호|^Protocol\s*(No\.?|Number|ID)/i, 'one'],
    ['version', /^(임상시험\s*)?(계획서\s*)?버전|^(Protocol\s*)?Version/i, 'one'],
    ['irbNo', /^IRB\s*(과제\s*|승인\s*)?(번호|No\.?|Number)|^과제\s*번호|^승인\s*번호/i, 'one'],
    ['title', /^(연구\s*|임상시험\s*)?과제\s*명|^(연구|임상시험)\s*(제목|명)|^(Study\s*|Protocol\s*)?Title/i, 'one'],
    ['phase', /^(임상시험\s*)?단계|^(Study\s*)?Phase/i, 'one'],
    ['sponsor', /^(임상시험\s*)?의뢰(자|기관)|^Sponsor/i, 'one'],
    ['pi', /^(연구|시험)\s*책임자|^Principal Investigator|^PI\b/i, 'drop'],
    ['contact', /^(담당자|연락처|담당\s*CRC|Contact)(\s*연락처)?/i, 'drop'],
    ['budget', /^연구비|^Budget/i, 'drop'],
    ['period', /^연구\s*기간|^(Study\s*)?(Period|Duration)/i, 'drop'],
    ['purpose', /^연구\s*목적|^(Study\s*)?Objectives?/i, 'dropblock'],
    ['target', /^(목표\s*|예정\s*|총\s*)?(연구\s*)?대상자\s*수|^(Target\s*)?(Enrollment|Sample Size)|^Number of (subjects|participants)/i, 'one'],
    ['drug', /^(임상)?시험(용)?\s*(의)?약(품)?|^Investigational (Product|Drug)|^Study Drug/i, 'block'],
    ['inclusion', /^(주요\s*)?선정\s*기준|^(Key\s*)?Inclusion(\s*Criteria)?/i, 'block'],
    ['exclusion', /^(주요\s*)?제외\s*기준|^(Key\s*)?Exclusion(\s*Criteria)?/i, 'block'],
    ['conmed', /^병용\s*(금지|금기|제한|주의)\s*(약물|약제|요법|치료)?|^금지\s*(약물|병용)|^(Prohibited|Restricted|Concomitant)\s*(Concomitant\s*)?(Medications?|Therap(y|ies))/i, 'block']
  ];
  var DROP_REASON = {
    pi: '연구자 인적사항', contact: '연락처', budget: '연구비', period: '연구기간', purpose: '연구 목적'
  };

  // 암종 동의어는 공용 분류(cancer-tax.js)에서 가져온다
  var CANCERS = root.CT.LIST.filter(function (o) { return o.re; }).map(function (o) { return [o.id, o.re]; });

  var BIOMARKERS = [
    [/KRAS\s*(p\.)?G12([CDVR])/i, function (m) { return 'KRAS G12' + m[2].toUpperCase(); }],
    [/EGFR\s*(exon|엑손)\s*20\s*(삽입|ins)/i, function () { return 'EGFR ex20ins'; }],
    [/EGFR[^.\n]{0,30}(exon\s*19|ex19|엑손\s*19|L858R)/i, function () { return 'EGFR ex19del/L858R'; }],
    [/ALK\s*(양성|재배열|융합|positive|rearrange|fusion)/i, function () { return 'ALK 양성'; }],
    [/ROS1\s*(양성|재배열|융합|positive|rearrange|fusion)/i, function () { return 'ROS1 양성'; }],
    [/RET\s*(융합|재배열|fusion|rearrange)/i, function () { return 'RET 융합'; }],
    [/MET\s*(exon|엑손|ex)\s*14/i, function () { return 'MET exon14'; }],
    [/BRAF\s*V600(E)?/i, function (m) { return 'BRAF V600' + (m[1] ? 'E' : ''); }],
    [/HER2[\s\-]*(저발현|low)/i, function () { return 'HER2-low'; }],
    [/HER2\s*(IHC\s*)?3\+/i, function () { return 'HER2 3+'; }],
    [/HER2[\s\-]*(양성|증폭|과발현|positive|amplif)/i, function () { return 'HER2+'; }],
    [/HER2[\s\-]*(음성|negative)/i, function () { return 'HER2-'; }],
    [/g?BRCA\s*1?\s*\/?\s*2?\s*(변이|mutation|병적)/i, function () { return 'BRCA1/2'; }],
    [/\bHRD\b|상동재조합\s*결핍/i, function () { return 'HRD+'; }],
    [/MSI-?H|dMMR|현미부수체\s*불안정/i, function () { return 'MSI-H/dMMR'; }],
    [/PD-?L1[^.\n]{0,25}?(CPS|TPS)\s*(≥|>=)?\s*(\d+)/i, function (m) { return 'PD-L1 ' + m[1].toUpperCase() + '≥' + m[3]; }],
    [/PD-?L1\s*(양성|positive)/i, function () { return 'PD-L1+'; }],
    [/TMB-?H|종양변이부담\s*높/i, function () { return 'TMB-H'; }],
    [/FGFR\s*2b/i, function () { return 'FGFR2b 과발현'; }],
    [/FGFR\s*([23])\s*(융합|변이|재배열|fusion|alter|mutation)/i, function (m) { return 'FGFR' + m[1]; }],
    [/NTRK/i, function () { return 'NTRK 융합'; }],
    [/CLDN\s*18\.2|Claudin\s*18\.2/i, function () { return 'CLDN18.2+'; }],
    [/IDH1/i, function () { return 'IDH1'; }],
    [/FLT3[\s\-]*(ITD|TKD)?/i, function (m) { return 'FLT3' + (m[1] ? '-' + m[1].toUpperCase() : ' 변이'); }],
    [/CD19/i, function () { return 'CD19+'; }],
    [/GPC3/i, function () { return 'GPC3+'; }],
    [/PIK3CA/i, function () { return 'PIK3CA'; }],
    [/\b(HR|ER)\s*(양성|\+|positive)/i, function () { return 'HR+'; }]
  ];

  var LABS = [
    ['ANC', /(\bANC\b|절대\s*호중구\s*수?|absolute neutrophil( count)?)/i],
    ['Platelet', /(혈소판(\s*수)?|\bPLT\b|platelets?( count)?)/i],
    ['Hb', /(헤모글로빈|혈색소|\bHb\b|ha?emoglobin)/i],
    ['AST/ALT', /(\bAST\s*(및|,|\/|와|and)?\s*ALT\b|\bALT\s*(및|\/|and)\s*AST\b|\bAST\b|\bALT\b)/i],
    ['Bilirubin', /(((총|total)\s*)?(빌리루빈|bilirubin))/i],
    ['CrCl', /(크레아티닌\s*청소율|\bCrCl\b|creatinine clearance|\beGFR\b|사구체\s*여과율)/i],
    ['LVEF', /(\bLVEF\b|좌심실\s*(박출률|구혈률))/i],
    ['QTc', /(\bQTc[FB]?\b)/i]
  ];

  var DDI_RULES = [
    ['cyp3a_inh_s', '강력한 CYP3A 억제제', /(강력한|강한|strong)[^.\n]{0,14}CYP\s*3A4?(\/5)?[^.\n]{0,12}(억제제|inhibitor)/i, 'CYP3A'],
    ['cyp3a_ind_s', '강력한 CYP3A 유도제', /(강력한|강한|strong)[^.\n]{0,40}CYP\s*3A4?(\/5)?[^.\n]{0,24}(유도제|inducer)/i, 'CYP3A'],
    ['cyp3a_inh_m', '중등도 CYP3A 억제제', /(중등도|moderate)[^.\n]{0,14}CYP\s*3A4?(\/5)?[^.\n]{0,12}(억제제|inhibitor)/i, 'CYP3A'],
    ['cyp3a_ind_m', '중등도 CYP3A 유도제', /(중등도|moderate)[^.\n]{0,40}CYP\s*3A4?(\/5)?[^.\n]{0,24}(유도제|inducer)/i, 'CYP3A'],
    ['cyp_other', 'CYP 기타', /CYP\s*(2D6|2C8|2C9|2C19|1A2)[^.\n]{0,15}(억제제|유도제|기질|inhibitor|inducer|substrate)/i, 'CYPX'],
    ['transporter', 'P-gp/BCRP 억제제', /(P-?gp|P-glycoprotein|BCRP)[^.\n]{0,15}(억제제|유도제|기질|inhibitor|inducer|substrate)/i, 'TRANS'],
    ['ppi', '양성자펌프억제제(PPI)', /양성자\s*펌프|\bPPI\b|proton pump|위산\s*분비\s*억제|acid[- ]reducing/i, 'ACID'],
    ['h2', 'H2 수용체 길항제', /H2\s*(수용체)?\s*(차단|길항|blocker|antagonist)/i, 'ACID'],
    ['qt', 'QT 연장 약물', /QT\s*(간격\s*)?(연장|prolong)/i, 'QT'],
    ['steroid', '전신 코르티코스테로이드', /전신\s*(성)?\s*(코르티코)?스테로이드|코르티코스테로이드|프레드니손|prednis|systemic (cortico)?steroid|corticosteroid/i, 'IMMUNE'],
    ['immunosupp', '면역억제제', /면역\s*억제제|immunosuppress/i, 'IMMUNE'],
    ['livevax', '생백신', /생백신|live (attenuated )?vaccin/i, 'IMMUNE'],
    ['anticoag', '항응고제', /항응고제|와파린|warfarin|anticoagul/i, 'COAG'],
    ['herbal', '한약·생약', /한약|생약|St\.?\s*John|herbal/i, 'HERB'],
    ['anticancer', '다른 항암요법', /(다른|타|기타)\s*(항암|임상시험용)|other (anticancer|antineoplastic|investigational)/i, 'ONC']
  ];
  var PROFILE_BY_TAG = {
    CYP3A: 'CYP3A 기질형', CYPX: 'CYP 기타 관련형', TRANS: '수송체(P-gp/BCRP) 주의형', ACID: '위산분비억제제 민감형',
    QT: 'QT 연장 병용 주의형', IMMUNE: '면역억제제 금지형', COAG: '항응고제 주의형'
  };

  function mk(v, st, why, i) { return { v: v, st: st, why: why || '', i: (i === undefined ? null : i) }; }
  function missing(why) { return mk('', 'missing', why || 'IRB 요약에 기재 없음'); }

  function find(regions, re) {
    for (var r = 0; r < regions.length; r++) {
      var arr = regions[r] || [];
      for (var k = 0; k < arr.length; k++) {
        var m = arr[k].text.match(re);
        if (m) return { m: m, i: arr[k].i, text: arr[k].text };
      }
    }
    return null;
  }

  function roman(s) {
    var map = { I: 1, II: 2, III: 3, IV: 4 };
    return map[String(s).toUpperCase()] || s;
  }

  function moaCategory(s) {
    if (/CAR-?T|세포\s*치료|TCR-?T/i.test(s)) return 'Cell therapy';
    if (/\bADC\b|항체[\s\-]*약물|antibody[- ]drug conjugate|접합체/i.test(s)) return 'ADC';
    if (/이중\s*(특이)?\s*항체|bispecific/i.test(s)) return 'Bispecific';
    if (/PD-?1|PD-?L1|CTLA|면역관문|checkpoint|LAG-?3|TIGIT/i.test(s)) return 'IO';
    if (/억제제|inhibitor|\bTKI\b|분해제|degrader/i.test(s)) return 'Targeted';
    if (/항암화학|chemotherapy/i.test(s)) return 'Chemo';
    return '';
  }

  function parse(text) {
    var raw = String(text || '').replace(/\r/g, '').split('\n');
    var lines = raw.map(function (t, i) { return { i: i, text: t, sec: null, head: false, role: 'plain' }; });
    var sec = {};
    var cur = null, curMode = null;

    lines.forEach(function (L) {
      var t = L.text.trim();
      if (!t) return;
      var c = t.replace(/^[\s□■▣●○•·▶※\-\*\[\]<>【】]+/, '').replace(/^\(?\d{1,2}[\.\)]\s*/, '');
      var hit = null;
      for (var h = 0; h < HEADS.length; h++) {
        var m = c.match(HEADS[h][1]);
        if (!m) continue;
        var rest = c.slice(m[0].length);
        if (/^\s*(\([^)]*\))?\s*$/.test(rest) || /^[^:：]{0,12}[:：]/.test(rest)) {
          var val = /[:：]/.test(rest) ? rest.replace(/^[^:：]*[:：]\s*/, '').trim() : '';
          hit = { k: HEADS[h][0], mode: HEADS[h][2], val: val };
          break;
        }
      }
      if (hit) {
        L.head = true; L.sec = hit.k; cur = hit.k; curMode = hit.mode;
        sec[cur] = sec[cur] || [];
        if (hit.val) sec[cur].push({ i: L.i, text: hit.val });
        if ((curMode === 'one' || curMode === 'drop') && hit.val) cur = null;
        return;
      }
      if (cur) {
        L.sec = cur;
        sec[cur].push({ i: L.i, text: t });
        if (curMode === 'one' || curMode === 'drop') cur = null;
      }
    });

    var all = lines.filter(function (L) { return L.text.trim(); }).map(function (L) { return { i: L.i, text: L.text.trim() }; });
    var T = sec.title || [], INC = sec.inclusion || [], EXC = sec.exclusion || [], CON = sec.conmed || [], DRUG = sec.drug || [];
    var F = {};
    var used = {};
    function use(f) { if (f && f.i !== null && f.i !== undefined) used[f.i] = true; return f; }
    function markAll(regions, re) {
      regions.forEach(function (arr) { (arr || []).forEach(function (x) { if (re.test(x.text)) used[x.i] = true; }); });
    }

    // ---- 식별 정보
    var s;
    s = sec.irbNo && sec.irbNo[0];
    if (s) { var mi = s.text.match(/[A-Z]?\d{4}-\d{3,5}(-\d+)?/); F.irbNo = use(mk(mi ? mi[0] : s.text, 'ok', '', s.i)); }
    else F.irbNo = missing();

    s = sec.protocolNo && sec.protocolNo[0];
    if (s) F.protocolNo = use(mk(s.text.replace(/\s*\(.*$/, '').trim(), 'ok', '', s.i));
    else F.protocolNo = missing();

    var v = find([sec.version, sec.protocolNo, all], /(?:Version|Ver\.?|버전|\bv)\s*([0-9]+(?:\.[0-9]+)+)/i);
    if (v) {
      var d = v.text.match(/20\d{2}[-.\/]\d{1,2}[-.\/]\d{1,2}/);
      F.version = use(mk('v' + v.m[1] + (d ? ' (' + d[0] + ')' : ''), 'ok', '', v.i));
    } else F.version = missing('버전 표기 없음 → 변경 승인 추적 불가');

    s = T[0];
    F.title = s ? use(mk(s.text, 'ok', '', s.i)) : missing();

    var ph = find([sec.phase, T], /제?\s*(\d)\s*([abAB])?(?:\s*\/\s*(\d)\s*([abAB])?)?\s*상/) ;
    if (ph) F.phase = use(mk(ph.m[1] + (ph.m[2] || '').toLowerCase() + (ph.m[3] ? '/' + ph.m[3] + (ph.m[4] || '').toLowerCase() : '') + '상', 'ok', '', ph.i));
    else {
      ph = find([sec.phase, T], /Phase\s*([1-4]|I{1,3}|IV)\s*([ab])?(?:\s*\/\s*([1-4]|I{1,3})\s*([ab])?)?/i);
      F.phase = ph ? use(mk(roman(ph.m[1]) + (ph.m[2] || '').toLowerCase() + (ph.m[3] ? '/' + roman(ph.m[3]) + (ph.m[4] || '').toLowerCase() : '') + '상', 'ok', '', ph.i)) : missing();
    }

    s = sec.sponsor && sec.sponsor[0];
    F.sponsor = s ? use(mk(s.text, 'ok', '', s.i)) : missing();

    s = DRUG[0];
    var drugText = DRUG.map(function (x) { return x.text; }).join(' ');
    if (s) {
      F.drug = use(mk(s.text, 'ok', '', s.i));
      var cat = moaCategory(drugText) || moaCategory(T.map(function (x) { return x.text; }).join(' '));
      F.moa = cat ? mk(cat, 'ok', '시험약 설명에서 분류', s.i) : mk('', 'review', '시험약 설명으로 분류 불가', s.i);
    } else { F.drug = missing(); F.moa = missing(); }
    var oral = /경구|oral|정제|캡슐|tablet|capsule/i.test(drugText);

    s = sec.target && sec.target[0];
    if (s) {
      var site = s.text.match(/(본원|본\s*기관|site)\s*[:：]?\s*(\d+)/i);
      var nums = s.text.match(/\d[\d,]*/g) || [];
      if (site) F.target = use(mk(site[2], 'ok', '본원 배정 인원', s.i));
      else if (nums.length === 1) F.target = use(mk(nums[0].replace(/,/g, ''), 'review', '본원 인원인지 전체 인원인지 확인', s.i));
      else F.target = use(mk('', 'review', '본원 배정 인원 표기 없음', s.i));
    } else F.target = missing('슬롯 목표는 CRC 입력');

    // ---- 암종
    var cancers = [], cLine = null;
    CANCERS.forEach(function (c) {
      var hit = find([T, INC], c[1]);
      if (hit) { cancers.push(c[0]); if (cLine === null) cLine = hit.i; markAll([T, INC], c[1]); }
    });
    cancers = root.CT.prune(cancers); // 상위·하위가 함께 잡히면 하위(더 구체적인 쪽)만
    if (!cancers.length) F.cancer = missing('암종을 찾지 못함 → 직접 입력');
    else if (cancers.length === 1) F.cancer = use(mk(cancers[0], 'ok', '', cLine));
    else F.cancer = use(mk(cancers.join('/'), 'review', '복수 암종 → 코호트 구성 확인', cLine));

    // ---- 바이오마커 (과제명·선정기준에서만; 제외기준 언급은 반영하지 않음)
    var bms = [], genes = {}, bLine = null;
    BIOMARKERS.forEach(function (b) {
      var hit = find([T, INC], b[0]);
      if (!hit) return;
      var label = b[1](hit.m);
      var gene = (label.match(/^[A-Za-z0-9.]+/) || [label])[0];
      if (genes[gene]) return;
      genes[gene] = true; bms.push(label); if (bLine === null) bLine = hit.i; markAll([T, INC], b[0]);
    });
    if (!bms.length) F.biomarker = mk('없음(전체)', 'review', '바이오마커 기준을 찾지 못함 → 제한 없음이 맞는지 확인');
    else if (bms.length === 1) F.biomarker = use(mk(bms[0], 'ok', '', bLine));
    else F.biomarker = use(mk(bms.join(' + '), 'review', '기준이 여러 개 → 모두 충족(AND)인지 확인', bLine));

    // ---- 치료선
    var ln = null;
    var tests = [
      [/유지\s*요법|maintenance/i, function () { return '유지'; }],
      [/재발\s*(성)?\s*(또는|\/|·|및)?\s*불응|relapsed|refractory|\bR\/R\b/i, function () { return '재발/불응'; }],
      [/(\d+)\s*(가지|개|회|차례)?\s*이상의?\s*[^.\n]{0,12}?(이전|선행|전신|항암)[^.\n]{0,15}?(치료|요법)/, function (m) { return (parseInt(m[1], 10) + 1) + '차 이상'; }],
      [/(?:≥|>=|at least)\s*(\d+|one|two)\s*(?:prior|previous)/i, function (m) { var n = { one: 1, two: 2 }[m[1].toLowerCase()] || parseInt(m[1], 10); return (n + 1) + '차 이상'; }],
      [/치료(를)?\s*받(은\s*적이|지)\s*(없|않)|치료\s*경험이\s*없|치료력이\s*없|1차\s*치료|first-line|treatment-na[iï]ve|previously untreated|no prior systemic/i, function () { return '1차'; }],
      [/2차\s*이상|second-line or later/i, function () { return '2차 이상'; }]
    ];
    for (var q = 0; q < tests.length && !ln; q++) {
      var hitL = find([INC, T], tests[q][0]);
      if (hitL) ln = mk(tests[q][1](hitL.m), 'ok', '', hitL.i);
    }
    F.line = ln ? use(ln) : missing('치료선 표현을 찾지 못함 → 직접 입력');

    // ---- 나이, ECOG
    var a = find([INC], /만?\s*(\d{2})\s*세\s*이상(?:[^.\n]{0,12}?(\d{2})\s*세\s*(이하|미만))?/);
    if (a) F.age = use(mk(a.m[1] + '세 이상' + (a.m[2] ? ' ' + a.m[2] + '세 ' + a.m[3] : ' (상한 없음)'), 'ok', '', a.i));
    else {
      a = find([INC], /(\d{2})\s*(?:[~\-–]|to)\s*(\d{2})\s*(세|years)/i);
      if (a) F.age = use(mk(a.m[1] + '세 이상 ' + a.m[2] + '세 이하', 'ok', '', a.i));
      else {
        a = find([INC], /(?:≥|>=|at least)\s*(\d{2})\s*years/i);
        F.age = a ? use(mk(a.m[1] + '세 이상 (상한 없음)', 'ok', '', a.i)) : missing();
      }
    }
    var e = find([INC], /ECOG/i);
    if (e) {
      var seg = e.text.slice(e.m.index, e.m.index + 45);
      var ds = seg.match(/\b[0-4]\b/g);
      if (ds) { var mx = Math.max.apply(null, ds.map(Number)); F.ecog = use(mk('0–' + mx, 'ok', '', e.i)); }
      else F.ecog = use(mk('', 'review', 'ECOG 수치를 읽지 못함', e.i));
    } else F.ecog = missing();

    // ---- Hard-stop
    var b = find([EXC, INC], /뇌\s*전이|중추신경계\s*(전이|침범)|CNS\s*(전이|침범|metasta|involvement)|brain metasta/i);
    if (b) {
      var allow = /허용|가능|allowed|permitted|eligible|단,/i.test(b.text) && /안정|stable|치료\s*(후|된|받은)|treated/i.test(b.text);
      F.brain = use(mk(allow ? '치료 후 안정만 허용' : '뇌전이·CNS 침범 제외', 'ok', '', b.i));
    } else F.brain = missing('미기재 → 스크리닝에서 확인');
    var lmd = find([EXC], /연수막|leptomening/i);
    if (lmd) used[lmd.i] = true;

    var me = find([INC], /측정\s*가능(한)?\s*(또는\s*평가\s*가능\s*)?병변|measurable (disease|lesion)|RECIST/i);
    if (me) F.measurable = use(mk(/평가\s*가능|evaluable/i.test(me.text) ? '측정 또는 평가 가능 병변' : '측정 가능 병변 필요', 'ok', '', me.i));
    else F.measurable = missing('미기재 → 스크리닝에서 확인');

    var vi = find([EXC], /B형\s*(간염)?|HBV|HBsAg|C형\s*간염|HCV|HIV|사람면역결핍|hepatitis\s*[BC]/i);
    if (vi) {
      var vs = [];
      if (/B형|HBV|HBsAg|hepatitis\s*B/i.test(vi.text)) vs.push('HBV');
      if (/C형|HCV|hepatitis\s*(B or )?C|\bor C\b/i.test(vi.text)) vs.push('HCV');
      if (/HIV|사람면역결핍/i.test(vi.text)) vs.push('HIV');
      F.viral = use(mk('활동성 ' + vs.join('·') + ' 제외', 'ok', '', vi.i));
    } else F.viral = missing('미기재 → 스크리닝에서 확인');

    var im1 = find([EXC], /자가\s*면역|autoimmune/i), im2 = find([EXC], /이식|transplant/i);
    if (im1 || im2) {
      var iv = []; if (im1) { iv.push('자가면역질환'); used[im1.i] = true; } if (im2) { iv.push('이식력'); used[im2.i] = true; }
      F.immune = mk(iv.join('·') + ' 제외', 'ok', '', (im1 || im2).i);
    } else F.immune = missing('미기재 → 스크리닝에서 확인');

    var w = find([EXC, INC], /(\d+)\s*(주|일|개월)\s*(이내|미만)?[^.\n]{0,25}?(전신\s*항암|항암\s*(치료|화학)|방사선\s*치료)/);
    if (w) F.washout = use(mk((/방사선/.test(w.m[4]) ? '방사선 치료' : '전신 항암치료') + ' 후 ' + w.m[1] + w.m[2], 'ok', '', w.i));
    else {
      w = find([EXC, INC], /(anticancer|chemotherapy|systemic (anticancer )?therapy|radiotherapy)[^.\n]{0,30}within\s*(\d+)\s*(weeks?|days?)/i);
      F.washout = w ? use(mk('전신 항암치료 후 ' + w.m[3] + (/week/i.test(w.m[4]) ? '주' : '일'), 'ok', '', w.i)) : missing();
    }

    var ti = find([INC], /보관\s*(종양\s*)?조직|조직\s*검체|신선\s*생검|생검|archival|biopsy|tumou?r tissue/i);
    F.tissue = ti ? use(mk(/생검|biopsy/i.test(ti.text) ? '생검 필요' : '보관 조직 제공 필요', 'ok', '', ti.i)) : missing();

    // ---- 검사수치
    var labs = [];
    LABS.forEach(function (lab) {
      var regions = [['incl', INC], ['excl', EXC]];
      for (var r = 0; r < regions.length; r++) {
        var arr = regions[r][1];
        for (var k = 0; k < arr.length; k++) {
          var m = arr[k].text.match(lab[1]);
          if (!m) continue;
          var rest = arr[k].text.slice(m.index + m[0].length);
          var cut = rest.split(/,\s(?!\d{3}\b)|;/)[0].replace(/^[\s:：은는이가]+/, '').trim();
          if (!/^.{0,14}\d/.test(cut)) continue;
          labs.push({ name: lab[0], v: cut, src: regions[r][0], i: arr[k].i });
          used[arr[k].i] = true;
          return;
        }
      }
    });

    // ---- 기타 주요 제외 (표시만)
    var extras = [];
    [['간질성 폐질환·폐렴 병력', /간질성\s*폐질환|\bILD\b|interstitial lung|pneumonitis/i],
     ['동일 계열 약제 투여력', /이전에[^.\n]{0,30}(억제제|CAR-?T|ADC)[^.\n]{0,10}(투여|치료)/i],
     ['연수막 전이', /연수막|leptomening/i]
    ].forEach(function (x) {
      var hit = find([EXC], x[1]);
      if (hit) { extras.push({ label: x[0], i: hit.i }); used[hit.i] = true; }
    });

    // ---- 병용약 규칙 → DDI 프로파일
    var rules = [], seen = {}, tags = {};
    function gradeOf(text, src) {
      if (/금지|금기|불가|투여할\s*수\s*없|prohibit|not (allowed|permitted)|must not/i.test(text)) return '금지';
      if (/주의|신중|피해야|가급적|caution|avoid|모니터/i.test(text)) return '주의';
      if (src === 'excl') return '금지';
      return '등급 확인';
    }
    [['conmed', CON], ['excl', EXC]].forEach(function (reg) {
      reg[1].forEach(function (L) {
        var matched = false;
        // 한 줄에 금지/주의가 섞인 경우를 위해 쉼표 단위로 나눠 등급을 읽는다
        var parts = L.text.split(/,\s|;\s/);
        DDI_RULES.forEach(function (R) {
          for (var p = 0; p < parts.length; p++) {
            var m = parts[p].match(R[2]);
            if (!m) continue;
            matched = true;
            var label = R[0] === 'cyp_other' ? 'CYP' + m[1] + ' ' + m[2] : R[1];
            var key = R[0] === 'cyp_other' ? R[0] + m[1] : R[0];
            used[L.i] = true;
            if (seen[key]) return;
            seen[key] = true; tags[R[3]] = true;
            rules.push({ key: key, label: label, grade: gradeOf(parts[p], reg[0]), src: reg[0], i: L.i });
            return;
          }
        });
        if (reg[0] === 'conmed' && !matched) rules.push({ key: 'raw' + L.i, label: L.text.replace(/^[\s\-•·]+/, ''), grade: '미분류', src: 'conmed', i: L.i, raw: true });
      });
    });
    var pointer = find([all], /병용[^\n]{0,40}(참조|참고)|(concomitant|prohibited)[^\n]{0,40}(see section|refer to)/i);
    var types = Object.keys(tags).map(function (t) { return PROFILE_BY_TAG[t]; }).filter(Boolean);
    var candidate = '';
    if (!types.length) {
      var c0 = F.moa && F.moa.v;
      if (c0 === 'Cell therapy' || c0 === 'IO') candidate = '면역억제제 금지형';
      else if (c0 === 'Targeted') candidate = oral ? 'CYP3A 기질형' : '';
      else if (c0 === 'ADC') candidate = '저상호작용형(항체·ADC)';
    }
    var ddi = {
      rules: rules, types: types, candidate: candidate,
      pointer: pointer ? { i: pointer.i, text: pointer.text } : null,
      status: types.length ? (rules.some(function (r) { return r.raw || r.grade === '등급 확인'; }) ? 'review' : 'ok') : (rules.length ? 'review' : 'missing')
    };
    if (pointer) used[pointer.i] = true;

    // ---- 줄 역할
    var dropped = 0, uncaptured = 0, usedN = 0;
    lines.forEach(function (L) {
      if (!L.text.trim()) { L.role = 'blank'; return; }
      if (L.sec && DROP_REASON[L.sec]) { L.role = 'dropped'; L.reason = DROP_REASON[L.sec]; dropped++; return; }
      if (used[L.i]) { L.role = 'used'; usedN++; return; }
      if (L.head) { L.role = 'head'; return; }
      if (L.sec === 'inclusion' || L.sec === 'exclusion' || L.sec === 'conmed') { L.role = 'uncaptured'; uncaptured++; return; }
      L.role = 'plain';
    });

    return {
      lines: lines, fields: F, labs: labs, extras: extras, ddi: ddi, oral: oral,
      counts: { used: usedN, dropped: dropped, uncaptured: uncaptured },
      sectionsFound: { inclusion: !!sec.inclusion, exclusion: !!sec.exclusion, conmed: !!sec.conmed }
    };
  }

  root.IRBParser = { parse: parse };
  if (typeof module !== 'undefined' && module.exports) module.exports = { parse: parse };
})(typeof window !== 'undefined' ? window : globalThis);
