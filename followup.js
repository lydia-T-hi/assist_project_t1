/* followup.js — 환자 풀(대기 환자) · Ongoing(진행 현황) · Archive(종료 과제)  (window.FU)
 * 모든 자료는 합성이다(고정 씨앗으로 매번 같은 값). 실제 환자 정보를 넣지 않는다.
 *  - 환자 풀   : 대기 환자 명단. 대기 시험의 현재 판정은 매칭 엔진으로 그 자리에서 다시 계산한다.
 *  - Ongoing   : 진행 과제 10개 예시. 과제 카드의 등록 수 = 환자 목록 수(레지스트리 enrolled 와 일치).
 *  - Archive   : 종료 과제 20개 예시(매칭 대상 아님). 환자별 PD 시점(무진행 기간) 수집과 AE 한눈에 보기.
 * PFS 는 1st dose → PD 확인일. PD 가 없으면 마지막 평가일에서 중도절단(Kaplan–Meier). 운영용 요약이며 유효성 결과가 아니다.
 */
(function (root) {
  'use strict';
  var D = root.CTData, E = root.CTEngine, CT = root.CT;
  var CUTOFF = '2026-11-01';
  function esc(s) { return String(s === null || s === undefined ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function $(id) { return document.getElementById(id); }
  // ---------- 날짜 · 난수
  function dnum(s) { var p = s.split('-'); return Date.UTC(+p[0], +p[1] - 1, +p[2]) / 86400000; }
  function dstr(n) { var d = new Date(n * 86400000), z = function (x) { return String(x).padStart(2, '0'); }; return d.getUTCFullYear() + '-' + z(d.getUTCMonth() + 1) + '-' + z(d.getUTCDate()); }
  var CUT = dnum(CUTOFF), MO = 30.44;
  function rng(seed) { var a = seed >>> 0; return function () { a = (a + 0x6D2B79F5) >>> 0; var t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  function hash(s) { var h = 2166136261; for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }

  // ---------- AE 사전 (MoA 계열별 · [이름, 발생 확률, 중증 경향])
  var AEV = {
    IO: [['피로', .42, 1], ['발진', .30, 1], ['소양증', .22, .6], ['설사·대장염', .20, 1.4], ['갑상선기능저하', .18, .5], ['간효소 상승', .16, 1.3], ['면역성 폐렴', .07, 2.2], ['관절통', .14, .6]],
    Targeted: [['설사', .44, 1.2], ['발진', .34, 1], ['오심', .30, .7], ['피로', .32, .8], ['간효소 상승', .22, 1.4], ['구내염', .16, .9], ['QT 연장', .08, 1.6], ['식욕부진', .18, .6]],
    ADC: [['오심', .48, .8], ['피로', .40, .9], ['탈모', .34, .3], ['호중구감소', .30, 2], ['혈소판감소', .22, 1.8], ['말초신경병증', .20, 1], ['간질성 폐질환', .07, 2.2], ['간효소 상승', .16, 1.2]],
    Chemo: [['호중구감소', .46, 2.2], ['빈혈', .38, 1.3], ['오심', .44, .8], ['탈모', .40, .3], ['피로', .42, .9], ['말초신경병증', .24, 1], ['구내염', .18, 1], ['발열성 호중구감소', .08, 3]],
    Antibody: [['주입 관련 반응', .26, 1], ['피로', .34, .8], ['발진', .28, 1.1], ['설사', .24, 1], ['저마그네슘혈증', .16, 1], ['오심', .22, .6], ['고혈압', .14, 1.3]],
    Cell: [['사이토카인 방출 증후군(CRS)', .62, 1.5], ['혈구감소', .58, 2.4], ['신경독성(ICANS)', .26, 1.8], ['감염', .30, 1.6], ['발열', .44, .7], ['저감마글로불린혈증', .20, .8], ['피로', .36, .7]]
  };
  var MEDPFS = { IO: 7.5, Targeted: 9, ADC: 8, Chemo: 5, Antibody: 6, Cell: 10 };
  var MOA_KO = { IO: '면역항암', Targeted: '표적치료', ADC: 'ADC', Chemo: '세포독성', Antibody: '항체', Cell: '세포치료' };
  var seq = { og: 2400, ar: 1000 };

  /* 환자 생성: 무진행 기간은 지수분포(중앙값 med 개월). 관찰 종료(obsEnd) 전에 PD 면 사건, 아니면 중도절단 */
  function genPatients(o) {
    var r = rng(hash(o.id)), out = [], voc = AEV[o.moa] || AEV.Targeted;
    for (var i = 0; i < o.n; i++) {
      var cohort = o.cohorts ? o.cohorts[i] : null;
      var first = Math.round(o.winStart + r() * (o.winEnd - o.winStart));
      var pfsDays = Math.max(21, Math.round(-Math.log(1 - r() * 0.999) * (o.med * MO) / Math.LN2));
      var u = r(), status, end, pd = null;
      if (first + pfsDays <= o.obsEnd) {
        if (u < 0.09) { status = 'ae'; end = first + Math.max(21, Math.round(pfsDays * (0.3 + r() * 0.5))); }
        else if (u < 0.13) { status = 'wd'; end = first + Math.max(21, Math.round(pfsDays * (0.3 + r() * 0.6))); }
        else { status = 'pd'; end = first + pfsDays; pd = end; }
      } else { status = o.closed ? 'done' : 'on'; end = o.obsEnd; }
      var dur = Math.max(1, end - first), ae = [];
      voc.forEach(function (v) {
        if (r() > v[1]) return;
        var x = r(), sev = v[2], g = x < 0.03 * sev ? 4 : x < 0.14 * sev ? 3 : x < 0.14 * sev + 0.32 ? 2 : 1;
        if (status === 'ae' && !ae.some(function (a) { return a.grade >= 3; }) && r() < 0.6) g = Math.max(g, 3);
        ae.push({ term: v[0], grade: g, day: Math.round(r() * dur), sae: g >= 3 && r() < 0.45 });
      });
      if (status === 'ae' && !ae.some(function (a) { return a.grade >= 3; })) ae.push({ term: voc[Math.floor(r() * voc.length)][0], grade: 3, day: dur, sae: true });
      var best = status === 'pd' && dur < 2.6 * MO ? 'PD' : dur < 1.5 * MO ? 'NE' : (function (y) { return y < 0.08 ? 'CR' : y < 0.42 ? 'PR' : 'SD'; })(r());
      out.push({ pid: 'PT-' + (++seq[o.closed ? 'ar' : 'og']), cohort: cohort && cohort.id, cancer: cohort ? cohort.cancer : o.cancers[Math.floor(r() * o.cancers.length)], line: o.line,
        first: first, end: end, pd: pd, status: status, best: best, cycles: Math.floor(dur / 21) + 1, ae: ae.sort(function (a, b) { return b.grade - a.grade || a.day - b.day; }) });
    }
    return out.sort(function (a, b) { return a.first - b.first; });
  }

  // ---------- Ongoing: 레지스트리 과제 중 10개
  var OG_IDS = ['T001', 'T004', 'T007', 'T010', 'T015', 'T020', 'T022', 'T023', 'T029', 'T039'];
  var OG = OG_IDS.map(function (id) {
    var t = D.TRIALS.filter(function (x) { return x.id === id; })[0], cs = D.COHORTS && D.COHORTS[id], coh = null;
    if (cs) { coh = []; cs.forEach(function (c) { for (var i = 0; i < c.enrolled; i++) coh.push(c); }); }
    var n = coh ? coh.length : t.enrolled;
    return { id: id, t: t, moa: t.moaCat, pts: genPatients({ id: id, n: n, cohorts: coh, cancers: CT.terms(t.cancer), line: t.line, moa: t.moaCat, med: MEDPFS[t.moaCat] || 8, winStart: CUT - 430, winEnd: CUT - 20, obsEnd: CUT, closed: false }) };
  });

  // ---------- Archive: 종료 과제 20개 (합성 · 매칭 대상 아님)   [id, 약칭, 암종, 바이오마커, MoA, 단계, 치료선, 목표, 등록, 시작, 등록기간(일), 종료, PFS 중앙값 가정]
  var AR_DEF = [
    ['C001', 'EGFR-TKI-NSCLC-1L', '폐암', 'EGFR ex19del/L858R', 'Targeted', '3상', '1차', 24, 24, '2022-03-01', 420, '2024-06-30', 14],
    ['C002', 'ALK-TKI-NSCLC', '폐암', 'ALK 융합', 'Targeted', '2상', '1차', 14, 12, '2022-05-10', 380, '2024-08-31', 17],
    ['C003', 'PD1-CHEMO-NSCLC', '폐암', 'PD-L1 TPS≥1%', 'IO', '3상', '1차', 30, 28, '2021-09-01', 460, '2024-03-31', 8],
    ['C004', 'KRAS-G12C-CRC-3L', '대장암', 'KRAS G12C', 'Targeted', '2상', '3차 이상', 16, 11, '2022-11-01', 400, '2024-10-31', 5],
    ['C005', 'ANTI-EGFR-CRC-1L', '대장암', 'RAS 야생형', 'Antibody', '3상', '1차', 22, 22, '2021-06-15', 430, '2023-12-31', 10],
    ['C006', 'PD1-MSI-CRC', '대장암', 'MSI-H/dMMR', 'IO', '2상', '1차', 12, 9, '2022-02-01', 450, '2024-09-30', 20],
    ['C007', 'HER2-ADC-BC-2L', '유방암', 'HER2+', 'ADC', '3상', '2차', 26, 25, '2021-11-01', 400, '2024-05-31', 15],
    ['C008', 'CDK46-BC-1L', '유방암', 'HR+/HER2-', 'Targeted', '3상', '1차', 28, 27, '2021-04-01', 440, '2024-02-29', 22],
    ['C009', 'PD1-TNBC-1L', '유방암', 'PD-L1 CPS≥10', 'IO', '3상', '1차', 18, 14, '2022-07-01', 390, '2024-09-30', 9],
    ['C010', 'HER2-GC-1L', '위암', 'HER2+', 'Antibody', '3상', '1차', 20, 19, '2021-10-01', 420, '2024-01-31', 8],
    ['C011', 'PD1-GC-1L', '위암', 'PD-L1 CPS≥5', 'IO', '3상', '1차', 24, 21, '2022-01-10', 410, '2024-04-30', 7],
    ['C012', 'CLDN18-GC', '위암', 'CLDN18.2+', 'Antibody', '2상', '1차', 14, 8, '2023-01-05', 360, '2025-01-31', 9],
    ['C013', 'IO-VEGF-HCC-1L', '간암', '없음(전체)', 'IO', '3상', '1차', 22, 20, '2021-08-01', 430, '2024-01-31', 7],
    ['C014', 'FGFR2-CCA-2L', '담관암', 'FGFR2 융합', 'Targeted', '2상', '2차', 10, 7, '2022-09-01', 480, '2025-02-28', 8],
    ['C015', 'PARP-PDAC-MAINT', '췌장암', 'BRCA1/2', 'Targeted', '2상', '유지', 12, 9, '2022-04-01', 470, '2024-11-30', 7],
    ['C016', 'PARP-OC-MAINT', '난소암', 'BRCA1/2', 'Targeted', '3상', '유지', 20, 20, '2021-05-01', 400, '2024-04-30', 24],
    ['C017', 'FGFR3-UC-2L', '방광암', 'FGFR3 변이', 'Targeted', '2상', '2차', 14, 10, '2022-10-01', 420, '2024-12-31', 6],
    ['C018', 'BRAF-MEK-MEL-1L', '흑색종', 'BRAF V600E', 'Targeted', '3상', '1차', 16, 15, '2021-12-01', 410, '2024-06-30', 13],
    ['C019', 'CD19-CART-DLBCL', '미만성거대B세포림프종', 'CD19+', 'Cell', '2상', '재발/불응', 12, 10, '2022-06-01', 450, '2025-03-31', 11],
    ['C020', 'FLT3-AML-RR', '급성골수성백혈병', 'FLT3 변이', 'Targeted', '2상', '재발/불응', 14, 12, '2022-08-01', 400, '2024-12-31', 5]
  ];
  var AR = AR_DEF.map(function (d) {
    var s = dnum(d[9]);
    return { id: d[0], alias: d[1], cancer: d[2], biomarker: d[3], moa: d[4], phase: d[5], line: d[6], target: d[7], n: d[8], start: d[9], end: d[11],
      pts: genPatients({ id: d[0], n: d[8], cancers: [d[2]], line: d[6], moa: d[4], med: d[12], winStart: s + 10, winEnd: s + d[10], obsEnd: dnum(d[11]), closed: true }) };
  });

  // ---------- 통계: Kaplan–Meier
  function pfsOf(p) { return { t: (p.end - p.first) / MO, ev: p.pd !== null }; }
  function km(pts) {
    var a = pts.map(pfsOf).sort(function (x, y) { return x.t - y.t || (y.ev - x.ev); }), n = a.length, s = 1, steps = [{ t: 0, s: 1 }], cens = [], median = null, ev = 0, i = 0;
    while (i < a.length) {
      var t = a[i].t, d = 0, c = 0, j = i;
      while (j < a.length && a[j].t === t) { if (a[j].ev) d++; else c++; j++; }
      if (d) { s *= (1 - d / n); steps.push({ t: t, s: s }); ev += d; if (median === null && s <= 0.5) median = t; }
      for (var k = 0; k < c; k++) cens.push({ t: t, s: s });
      n -= (d + c); i = j;
    }
    return { steps: steps, cens: cens, median: median, events: ev, n: a.length, maxT: a.length ? a[a.length - 1].t : 0 };
  }
  function aeTable(pts) {
    var m = {}, n = pts.length;
    pts.forEach(function (p) {
      var seen = {}; p.ae.forEach(function (a) { var o = seen[a.term] || (seen[a.term] = { g: 0, sae: 0 }); o.g = Math.max(o.g, a.grade); if (a.sae) o.sae = 1; });
      Object.keys(seen).forEach(function (k) { var r = m[k] || (m[k] = { term: k, g: [0, 0, 0, 0, 0], sae: 0 }); r.g[seen[k].g]++; r.sae += seen[k].sae; });
    });
    var rows = Object.keys(m).map(function (k) { var r = m[k]; r.all = r.g[1] + r.g[2] + r.g[3] + r.g[4]; r.hi = r.g[3] + r.g[4]; return r; }).sort(function (a, b) { return b.all - a.all || b.hi - a.hi; });
    return { rows: rows, n: n, anyHi: pts.filter(function (p) { return p.ae.some(function (a) { return a.grade >= 3; }); }).length, sae: pts.filter(function (p) { return p.ae.some(function (a) { return a.sae; }); }).length };
  }

  // ---------- 그림: AE 히트맵(표) · swimmer · KM
  function heat(pts, title) {
    var T = aeTable(pts), mx = 1; T.rows.forEach(function (r) { for (var g = 1; g <= 4; g++) mx = Math.max(mx, r.g[g]); });
    if (!T.n) return '<p class="hint">환자가 없습니다.</p>';
    var cell = function (v) { return '<td class="hm" style="background:color-mix(in srgb, var(--accent) ' + Math.round(v ? 8 + 34 * v / mx : 0) + '%, transparent)" title="' + v + '명">' + (v || '<span class="hm0">·</span>') + '</td>'; };
    return '<div class="tbl"><table class="aeh"><caption>' + esc(title || 'AE 한눈에 보기') + ' — 환자 ' + T.n + '명, 칸의 수는 그 등급이 최고 등급인 환자 수 (색이 진할수록 많음)</caption><thead><tr><th>이상사례</th><th>Gr 1</th><th>Gr 2</th><th>Gr 3</th><th>Gr 4</th><th>전체</th><th>Gr ≥3</th><th>SAE</th></tr></thead><tbody>' +
      T.rows.map(function (r) {
        return '<tr><th scope="row">' + esc(r.term) + '</th>' + cell(r.g[1]) + cell(r.g[2]) + cell(r.g[3]) + cell(r.g[4]) + '<td>' + r.all + ' <span class="sub">(' + Math.round(100 * r.all / T.n) + '%)</span></td><td>' + (r.hi ? '<b>' + r.hi + '</b> <span class="sub">(' + Math.round(100 * r.hi / T.n) + '%)</span>' : '-') + '</td><td>' + (r.sae ? '<span class="chip bad">SAE ' + r.sae + '</span>' : '-') + '</td></tr>';
      }).join('') + '</tbody></table></div><p class="hint">Gr ≥3 이상사례가 한 번이라도 있던 환자 ' + T.anyHi + '명 (' + Math.round(100 * T.anyHi / T.n) + '%) · SAE 환자 ' + T.sae + '명. 등급은 CTCAE 기준 표기(합성).</p>';
  }
  var STAT = { on: ['치료 중', 'ok', '→'], pd: ['PD', 'bad', '▲'], ae: ['AE 중단', 'warn', '■'], wd: ['동의 철회·기타', 'na', '|'], done: ['무진행 종료', 'ask', '|'] };
  function swimmer(pts) {
    if (!pts.length) return '';
    var rows = pts.slice().sort(function (a, b) { return (b.end - b.first) - (a.end - a.first); }), maxM = Math.max.apply(null, rows.map(function (p) { return (p.end - p.first) / MO; }));
    var step = maxM > 24 ? 6 : maxM > 12 ? 3 : maxM > 6 ? 2 : 1, top = Math.ceil(maxM / step) * step, L = 74, R = 40, W = 760, rh = 18, H = rows.length * rh + 34, pw = W - L - R;
    var x = function (m) { return L + pw * m / top; }, s = '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="환자별 치료 기간과 PD 시점" class="swim">';
    for (var m = 0; m <= top; m += step) s += '<line x1="' + x(m) + '" y1="6" x2="' + x(m) + '" y2="' + (H - 24) + '" class="grid"/><text x="' + x(m) + '" y="' + (H - 9) + '" text-anchor="middle" class="ax">' + m + '</text>';
    s += '<text x="' + (W - R) + '" y="' + (H - 9) + '" text-anchor="end" class="ax" dx="38">개월</text>';
    rows.forEach(function (p, i) {
      var y = 8 + i * rh, m = (p.end - p.first) / MO, st = STAT[p.status], xe = x(m);
      s += '<g><title>' + p.pid + (p.cohort ? ' · 코호트 ' + p.cohort : '') + ' · 1st dose ' + dstr(p.first) + ' · ' + (p.pd !== null ? 'PD 확인 ' + dstr(p.pd) : '마지막 평가 ' + dstr(p.end)) + ' · ' + m.toFixed(1) + '개월 · ' + st[0] + '</title>' +
        '<text x="' + (L - 6) + '" y="' + (y + 10) + '" text-anchor="end" class="lab">' + p.pid + '</text>' +
        '<rect x="' + L + '" y="' + (y + 2) + '" width="' + Math.max(2, xe - L) + '" height="10" rx="3" class="bar"/>';
      p.ae.filter(function (a) { return a.grade >= 3; }).forEach(function (a) { var xa = x(Math.min(a.day, p.end - p.first) / MO); s += '<path d="M' + xa + ' ' + (y + 1) + ' l4 6 l-4 6 l-4 -6 z" class="aehi"><title>' + p.pid + ' · ' + a.term + ' Gr' + a.grade + (a.sae ? ' (SAE)' : '') + ' · ' + (a.day / MO).toFixed(1) + '개월</title></path>'; });
      if (p.status === 'pd') s += '<path d="M' + (xe + 2) + ' ' + (y + 13) + ' l6 -11 l6 11 z" class="m-pd"/>';
      else if (p.status === 'on') s += '<path d="M' + (xe + 2) + ' ' + (y + 7) + ' h9 m-4 -4 l4 4 l-4 4" class="m-on"/>';
      else if (p.status === 'ae') s += '<rect x="' + (xe + 3) + '" y="' + (y + 2) + '" width="9" height="9" class="m-ae"/>';
      else s += '<line x1="' + (xe + 3) + '" y1="' + y + '" x2="' + (xe + 3) + '" y2="' + (y + 14) + '" class="m-cs"/>';
      s += '</g>';
    });
    return '<div class="lg"><span><svg width="26" height="12"><rect x="0" y="1" width="26" height="10" rx="3" class="bar"/></svg> 치료·추적 기간</span><span><svg width="14" height="12"><path d="M1 11 l6 -10 l6 10 z" class="m-pd"/></svg> PD 확인</span><span><svg width="16" height="12"><path d="M1 6 h10 m-4 -4 l4 4 l-4 4" class="m-on"/></svg> 치료 중</span><span><svg width="12" height="12"><rect x="1" y="1" width="9" height="9" class="m-ae"/></svg> AE 로 중단</span><span><svg width="8" height="14"><line x1="4" y1="0" x2="4" y2="14" class="m-cs"/></svg> 중도절단(무진행 종료·철회)</span><span><svg width="10" height="14"><path d="M5 1 l4 6 l-4 6 l-4 -6 z" class="aehi"/></svg> Gr ≥3 AE 발생</span></div><div class="tbl">' + s + '</svg></div>';
  }
  function kmPlot(pts) {
    var K = km(pts); if (!K.n) return '';
    var top = Math.max(3, Math.ceil(K.maxT / 3) * 3), W = 520, H = 230, L = 44, R = 14, T = 12, B = 34, pw = W - L - R, ph = H - T - B;
    var x = function (t) { return L + pw * t / top; }, y = function (v) { return T + ph * (1 - v); }, d = 'M' + x(0) + ' ' + y(1), prev = 1;
    K.steps.slice(1).forEach(function (st) { d += ' H' + x(st.t) + ' V' + y(st.s); prev = st.s; }); d += ' H' + x(K.maxT);
    var s = '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="무진행 생존 곡선" class="kmp">';
    [0, .25, .5, .75, 1].forEach(function (v) { s += '<line x1="' + L + '" y1="' + y(v) + '" x2="' + (W - R) + '" y2="' + y(v) + '" class="grid"/><text x="' + (L - 6) + '" y="' + (y(v) + 4) + '" text-anchor="end" class="ax">' + Math.round(v * 100) + '%</text>'; });
    for (var m = 0; m <= top; m += top > 18 ? 6 : 3) s += '<text x="' + x(m) + '" y="' + (H - 14) + '" text-anchor="middle" class="ax">' + m + '</text>';
    s += '<text x="' + (W - R) + '" y="' + (H - 1) + '" text-anchor="end" class="ax">1st dose 이후 개월</text>';
    if (K.median !== null) s += '<line x1="' + x(K.median) + '" y1="' + y(.5) + '" x2="' + x(K.median) + '" y2="' + y(0) + '" class="med"/><text x="' + (x(K.median) + 5) + '" y="' + (y(0) - 6) + '" class="lab">중앙값 ' + K.median.toFixed(1) + '</text>';
    s += '<path d="' + d + '" class="kml"/>';
    K.cens.forEach(function (c) { s += '<line x1="' + x(c.t) + '" y1="' + (y(c.s) - 4) + '" x2="' + x(c.t) + '" y2="' + (y(c.s) + 4) + '" class="kmc"><title>중도절단 ' + c.t.toFixed(1) + '개월</title></line>'; });
    return '<div class="tbl">' + s + '</svg></div><p class="hint">무진행 비율(Kaplan–Meier). 세로 눈금 = 중도절단 환자. PD ' + K.events + '건 / ' + K.n + '명 · 중앙값 ' + (K.median === null ? '미도달' : K.median.toFixed(1) + '개월') + '.</p>';
  }
  function ptTable(pts, withCohort) {
    return '<div class="tbl"><table class="nwt"><thead><tr><th>환자</th>' + (withCohort ? '<th>코호트</th>' : '') + '<th>암종</th><th>1st dose</th><th>사이클</th><th>PD 확인일</th><th>마지막 평가일</th><th>무진행 기간</th><th>최고 반응</th><th>AE (등급순)</th><th>상태</th></tr></thead><tbody>' +
      pts.map(function (p) {
        var st = STAT[p.status];
        return '<tr' + (p.status === 'on' ? '' : ' class="off"') + '><td class="mono"><b>' + p.pid + '</b></td>' + (withCohort ? '<td>' + (p.cohort || '-') + '</td>' : '') + '<td>' + esc(CT.short(p.cancer)) + '</td><td class="mono">' + dstr(p.first) + '</td><td>' + p.cycles + '</td><td class="mono">' + (p.pd !== null ? '<b>' + dstr(p.pd) + '</b>' : '-') + '</td><td class="mono">' + dstr(p.end) + '</td><td>' + ((p.end - p.first) / MO).toFixed(1) + '개월' + (p.pd === null ? ' <span class="sub">+</span>' : '') + '</td><td>' + p.best + '</td><td class="wrap">' +
          (p.ae.length ? p.ae.map(function (a) { return '<span class="chip ' + (a.grade >= 3 ? 'bad' : a.grade === 2 ? 'warn' : 'na') + '">' + esc(a.term) + ' Gr' + a.grade + (a.sae ? ' · SAE' : '') + '</span>'; }).join(' ') : '<span class="sub">없음</span>') + '</td><td><span class="chip ' + st[1] + '">' + st[2] + ' ' + st[0] + '</span></td></tr>';
      }).join('') + '</tbody></table></div><p class="hint">무진행 기간의 “+”는 아직 PD 가 확인되지 않아 마지막 평가일에서 중도절단한 값입니다.</p>';
  }
  function medTxt(K) { return K.median === null ? '미도달' : K.median.toFixed(1); }

  // =============== 환자 풀 ===============
  var POOL = [
    ['PT-2341', '췌장암', 'KRAS G12D', 62, 1, '2차', ['T001', 'T003'], '완료', '2026-02-10', '슬롯 대기'],
    ['PT-2342', '폐암', 'KRAS G12C', 57, 0, '2차', ['T004', 'T010'], '진행중', '2026-02-15', '동의 진행 중'],
    ['PT-2343', '대장암', 'MSI-H', 49, 1, '1차', ['T015'], '완료', '2026-02-18', '스크리닝 검사 대기'],
    ['PT-2344', '유방암', 'HER2+', 44, 0, '2차', ['T020', 'T022'], '대기', '2026-02-20', '환자 결정 대기'],
    ['PT-2346', '췌장암', 'BRCA2', 55, 1, '유지', ['T006', 'T033'], '완료', '2026-02-22', 'washout 대기'],
    ['PT-2347', '위암', 'HER2+', 60, 1, '1차', ['T005', 'T025'], '진행중', '2026-02-25', '동의 진행 중'],
    ['PT-2348', '급성골수성백혈병', 'FLT3-ITD', 38, 1, '재발/불응', ['T039'], '완료', '2026-03-01', '슬롯 대기'],
    ['PT-2349', '난소암', 'BRCA1', 52, 0, '재발/불응', ['T023', 'T034'], '완료', '2026-03-03', '병용약 조정 중'],
    ['PT-2350', '방광암', 'FGFR3 변이', 66, 1, '2차', ['T035'], '대기', '2026-03-05', '바이오마커 결과 대기'],
    ['PT-2351', '간암', '', 58, 1, '1차', ['T029', 'T030'], '완료', '2026-03-07', '스크리닝 검사 대기'],
    ['PT-2352', '흑색종', 'BRAF V600E', 45, 0, '1차', ['T037'], '완료', '2026-03-08', '슬롯 대기'],
    ['PT-2353', '폐암', 'EGFR ex19del', 63, 1, '1차', ['T008'], '진행중', '2026-03-10', '동의 진행 중']
  ].map(function (r) { return { id: r[0], cancer: r[1], biomarker: r[2], age: r[3], ecog: String(r[4]), line: r[5], wait: r[6], consent: r[7], reg: r[8], reason: r[9], labs: {}, meds: '' }; });
  var poolTab = 'all', poolSeq = 3000;
  var GRP = { 0: ['등록 진행 가능', 'ok'], 1: ['확인 후 가능', 'warn'], 2: ['기준 불충족', 'bad'], 3: ['운영상 불가', 'ask'] };
  function liveStatus(p) {
    var res = E.matchAll(Object.assign({ brain: '', meas: '', viral: '', imm: '', tissue: '', lastTx: null }, p, { ddi: false }), E.CFG), m = {};
    res.forEach(function (r) { m[r.trial.id] = r; });
    return p.wait.map(function (id) { var r = m[id]; return { id: id, grp: r ? r.grp : -1, op: r && r.op, why: r ? (r.fail[0] ? r.fail[0].k + ' ' + r.fail[0].why : r.pend[0] ? r.pend[0].k + ' ' + r.pend[0].why : r.op || '') : '현재 기준으로는 후보가 아님' }; });
  }
  function trialName(id) { var t = D.TRIALS.filter(function (x) { return x.id === id; })[0]; return t ? t.alias : id; }
  function waitChips(ls) { return ls.map(function (s) { var g = s.grp < 0 ? ['후보 아님', 'na'] : GRP[s.grp]; return '<span class="chip ' + g[1] + '" title="' + esc(trialName(s.id) + ' — ' + (s.why || g[0])) + '">' + s.id + ' · ' + g[0] + '</span>'; }).join(' '); }
  var CONS = { '완료': 'ok', '진행중': 'ask', '대기': 'warn' };
  function poolRow(p, ls, extra) {
    var days = Math.round(dnum('2026-11-23') - dnum(p.reg));
    return '<tr>' + (extra || '') + '<td class="mono"><b>' + esc(p.id) + '</b></td><td>' + esc(CT.short(p.cancer)) + '</td><td>' + esc(p.biomarker || '없음') + '</td><td>' + p.age + '</td><td>' + p.ecog + '</td><td>' + esc(p.line) + '</td><td class="wrap">' + waitChips(ls) + '</td><td>' + esc(p.reason) + '</td><td><span class="chip ' + (CONS[p.consent] || 'na') + '">동의 ' + esc(p.consent) + '</span></td><td class="mono">' + p.reg + '<div class="sub">' + days + '일째</div></td><td><button type="button" class="btn sm" data-pool-open="' + esc(p.id) + '">적합도 열기</button></td></tr>';
  }
  var PH = '<th>환자</th><th>암종</th><th>바이오마커</th><th>나이</th><th>ECOG</th><th>치료선</th><th>대기 시험 · 현재 판정</th><th>대기 사유</th><th>동의</th><th>대기 등록일</th><th></th>';
  function renderPool() {
    var el = $('v-pool'), live = {}; POOL.forEach(function (p) { live[p.id] = liveStatus(p); });
    var multi = POOL.filter(function (p) { return p.wait.length > 1; }).length, cons = POOL.filter(function (p) { return p.consent === '완료'; }).length, ready = POOL.filter(function (p) { return live[p.id].some(function (s) { return s.grp === 0; }); }).length;
    var body;
    if (poolTab === 'all') body = '<div class="panel"><div class="tbl"><table class="nwt"><thead><tr>' + PH + '</tr></thead><tbody>' + POOL.map(function (p) { return poolRow(p, live[p.id]); }).join('') + '</tbody></table></div></div>';
    else if (poolTab === 'trial') {
      var by = {}; POOL.forEach(function (p) { p.wait.forEach(function (id) { (by[id] = by[id] || []).push(p); }); });
      body = Object.keys(by).sort().map(function (id) {
        var t = D.TRIALS.filter(function (x) { return x.id === id; })[0], ps = by[id].slice().sort(function (a, b) { return a.reg < b.reg ? -1 : 1; });
        return '<div class="panel"><h2><span class="mono">' + id + '</span> ' + esc(t ? t.alias : '') + ' <span class="hint" style="font-weight:500">' + (t ? esc(CT.terms(t.cancer).map(CT.short).join('/') + ' · ' + t.biomarker + ' · 슬롯 ' + (t.slots === null || t.slots === undefined ? '미입력' : t.slots) + (t.status === 'open' ? '' : ' · 모집 마감')) : '') + '</span><span class="chip na" style="margin-left:auto">대기 ' + ps.length + '명</span></h2><div class="tbl"><table class="nwt"><thead><tr><th>순번</th>' + PH + '</tr></thead><tbody>' +
          ps.map(function (p, i) { return poolRow(p, live[p.id].filter(function (s) { return s.id === id; }), '<td>' + (i + 1) + '</td>'); }).join('') + '</tbody></table></div></div>';
      }).join('');
    } else {
      var bc = {}; POOL.forEach(function (p) { (bc[CT.short(p.cancer)] = bc[CT.short(p.cancer)] || []).push(p); });
      body = Object.keys(bc).sort(function (a, b) { return bc[b].length - bc[a].length || (a < b ? -1 : 1); }).map(function (c) {
        return '<div class="panel"><h2>' + esc(c) + '<span class="chip na" style="margin-left:auto">대기 ' + bc[c].length + '명</span></h2><div class="tbl"><table class="nwt"><thead><tr>' + PH + '</tr></thead><tbody>' + bc[c].map(function (p) { return poolRow(p, live[p.id]); }).join('') + '</tbody></table></div></div>';
      }).join('');
    }
    var tab = function (k, l) { return '<button type="button" class="btn sm' + (poolTab === k ? ' pri' : '') + '" data-pool-tab="' + k + '">' + l + '</button>'; };
    el.innerHTML = '<div class="vh"><div><h1>환자 풀 · 대기 환자</h1><p>과제 등록을 기다리는 환자 명단입니다. “대기 시험 · 현재 판정”은 지금 과제 기준으로 매칭 엔진이 다시 계산한 결과입니다.</p></div><span class="chip warn">합성 자료</span></div>' +
      '<div class="stats"><div class="stat"><b>' + POOL.length + '</b><span>총 대기 환자</span></div><div class="stat"><b>' + multi + '</b><span>복수 시험 대기</span></div><div class="stat"><b>' + cons + '</b><span>동의 완료</span></div><div class="stat ok"><b>' + ready + '</b><span>지금 등록 진행 가능</span></div></div>' +
      '<div class="row">' + tab('all', '전체') + tab('trial', '과제별') + tab('cancer', '질환별') + '<span class="hint" style="margin-left:auto">환자 적합도 결과 카드의 “대기 등록”으로 이 명단에 추가합니다(이 화면을 닫으면 사라짐).</span></div>' + body;
  }
  function inPool(pid, tid) { return POOL.some(function (p) { return p.id === pid && p.wait.indexOf(tid) >= 0; }); }
  function addToPool(pt, tid, reason) {
    var p = pt.id ? POOL.filter(function (x) { return x.id === pt.id; })[0] : null;
    if (!p) { p = JSON.parse(JSON.stringify(pt)); p.id = pt.id || ('PT-' + (++poolSeq)); p.wait = []; p.consent = '대기'; p.reg = '2026-11-23'; p.ecog = String(p.ecog === undefined ? '' : p.ecog); POOL.push(p); }
    if (p.wait.indexOf(tid) < 0) p.wait.push(tid);
    p.reason = reason || p.reason || '슬롯 대기';
    return p.id;
  }

  // =============== Ongoing ===============
  var ogSel = null;
  function ogCounts(o) { return { on: o.pts.filter(function (p) { return p.status === 'on'; }).length, pd: o.pts.filter(function (p) { return p.status === 'pd'; }).length, wait: POOL.filter(function (p) { return p.wait.indexOf(o.id) >= 0; }).length }; }
  function renderOngoing() {
    var el = $('v-ongoing'), all = [].concat.apply([], OG.map(function (o) { return o.pts; }));
    var on = all.filter(function (p) { return p.status === 'on'; }).length, pd = all.filter(function (p) { return p.status === 'pd'; }).length, hi = all.filter(function (p) { return p.ae.some(function (a) { return a.grade >= 3; }); }).length;
    var cards = OG.map(function (o) {
      var c = ogCounts(o), K = km(o.pts);
      return '<button type="button" class="ogc' + (ogSel === o.id ? ' sel' : '') + '" data-og="' + o.id + '"><span class="mono sub">' + o.id + ' · ' + MOA_KO[o.moa] + '</span><b>' + esc(o.t.alias) + '</b><span class="sub">' + esc(CT.terms(o.t.cancer).map(CT.short).join('/') + ' · ' + o.t.biomarker) + '</span>' +
        '<span class="ogn"><span><b>' + o.t.target + '</b>목표</span><span><b>' + o.pts.length + '</b>등록</span><span><b>' + c.on + '</b>치료 중</span><span><b>' + c.pd + '</b>PD</span><span><b>' + c.wait + '</b>대기</span></span>' +
        '<span class="ogbar" title="등록 ' + o.pts.length + ' / 목표 ' + o.t.target + '"><i style="width:' + Math.min(100, Math.round(100 * o.pts.length / o.t.target)) + '%"></i></span><span class="sub">PFS 중앙값 ' + medTxt(K) + (K.median === null ? '' : '개월') + ' · PD ' + K.events + '/' + K.n + '</span></button>';
    }).join('');
    var det = '';
    if (ogSel) {
      var o = OG.filter(function (x) { return x.id === ogSel; })[0], hasC = o.pts.some(function (p) { return p.cohort; });
      det = '<div class="panel" id="og-detail"><h2><span class="mono">' + o.id + '</span> ' + esc(o.t.alias) + ' <span class="hint" style="font-weight:500">' + esc(o.t.name || '') + '</span><button type="button" class="btn sm pri" data-og-add="1" style="margin-left:auto">+ 환자 추가</button></h2>' +
        '<div class="pb"><div id="og-form"></div><h3 class="h3">환자별 치료 기간과 PD 시점</h3>' + swimmer(o.pts) + '<div class="two"><div><h3 class="h3">무진행 생존(PFS)</h3>' + kmPlot(o.pts) + '</div><div><h3 class="h3">AE 한눈에 보기</h3>' + heat(o.pts, o.id + ' ' + o.t.alias) + '</div></div>' +
        '<h3 class="h3">등록 환자 목록 (' + o.pts.length + '명)</h3>' + ptTable(o.pts, hasC) + '</div></div>';
    }
    el.innerHTML = '<div class="vh"><div><h1>Ongoing · 진행 현황</h1><p>진행 중인 과제 10개의 예시입니다. 카드를 누르면 환자별 치료 기간, PD 시점, AE 를 봅니다. 자료 기준일 ' + CUTOFF + '.</p></div><span class="chip warn">합성 자료 · 예시 10과제</span></div>' +
      '<div class="stats"><div class="stat"><b>' + OG.length + '</b><span>진행 과제</span></div><div class="stat"><b>' + all.length + '</b><span>등록 환자</span></div><div class="stat ok"><b>' + on + '</b><span>치료 중</span></div><div class="stat bad"><b>' + pd + '</b><span>PD 확인</span></div><div class="stat warn"><b>' + hi + '</b><span>Gr ≥3 AE 환자</span></div></div>' +
      '<div class="oggrid">' + cards + '</div>' + (det || '<p class="hint">과제 카드를 누르면 아래에 상세가 열립니다.</p>');
  }
  function ogAddForm() {
    var o = OG.filter(function (x) { return x.id === ogSel; })[0], cs = D.COHORTS && D.COHORTS[o.id];
    $('og-form').innerHTML = '<div class="addf"><label>환자 ID<input id="og-pid" placeholder="예: PT-2601"></label>' + (cs ? '<label>코호트<select id="og-coh">' + cs.map(function (c) { return '<option value="' + c.id + '">' + c.id + ' · ' + esc(c.cancer) + '</option>'; }).join('') + '</select></label>' : '') +
      '<label>1st dose<input id="og-first" type="date" value="' + CUTOFF + '"></label><button type="button" class="btn pri" data-og-save="1">추가</button><button type="button" class="btn" data-og-cancel="1">취소</button><span class="hint" id="og-msg"></span></div>';
    $('og-pid').focus();
  }
  function ogSave() {
    var o = OG.filter(function (x) { return x.id === ogSel; })[0], pid = $('og-pid').value.trim(), fd = $('og-first').value, cs = D.COHORTS && D.COHORTS[o.id];
    if (!pid || !fd) { $('og-msg').textContent = '환자 ID와 1st dose 날짜를 입력하세요.'; return; }
    if (OG.some(function (x) { return x.pts.some(function (p) { return p.pid === pid; }); })) { $('og-msg').textContent = '이미 등록된 환자 ID입니다.'; return; }
    var first = dnum(fd), coh = cs ? cs.filter(function (c) { return c.id === $('og-coh').value; })[0] : null;
    o.t.enrolled++; if (coh) coh.enrolled++;   // 전체 현황·레지스트리의 등록 수와 맞춘다
    o.pts.push({ pid: pid, cohort: coh && coh.id, cancer: coh ? coh.cancer : CT.terms(o.t.cancer)[0], line: o.t.line, first: first, end: Math.max(first + 1, CUT), pd: null, status: 'on', best: 'NE', cycles: 1, ae: [] });
    renderOngoing();
  }

  // =============== Archive ===============
  var arSel = null, arF = { cancer: '', moa: '' };
  function renderArchive() {
    var el = $('v-archive'), list = AR.filter(function (a) { return (!arF.cancer || a.cancer === arF.cancer) && (!arF.moa || a.moa === arF.moa); });
    var all = [].concat.apply([], list.map(function (a) { return a.pts; })), ev = all.filter(function (p) { return p.pd !== null; }).length, hi = all.filter(function (p) { return p.ae.some(function (x) { return x.grade >= 3; }); }).length, tgt = list.reduce(function (s, a) { return s + a.target; }, 0);
    var cancers = AR.map(function (a) { return a.cancer; }).filter(function (c, i, arr) { return arr.indexOf(c) === i; }), moas = AR.map(function (a) { return a.moa; }).filter(function (c, i, arr) { return arr.indexOf(c) === i; });
    if (arSel && !list.some(function (a) { return a.id === arSel; })) arSel = null;
    var rows = list.map(function (a) {
      var K = km(a.pts), T = aeTable(a.pts);
      return '<tr class="click' + (arSel === a.id ? ' sel' : '') + '" data-ar="' + a.id + '" tabindex="0"><td class="mono"><b>' + a.id + '</b></td><td>' + esc(a.alias) + '<div class="sub">' + a.phase + ' · ' + esc(a.line) + '</div></td><td>' + esc(CT.short(a.cancer)) + '<div class="sub">' + esc(a.biomarker) + '</div></td><td>' + MOA_KO[a.moa] + '</td><td class="mono">' + a.start + '<div class="sub">~ ' + a.end + '</div></td>' +
        '<td>' + a.n + ' / ' + a.target + '<div class="sub">' + Math.round(100 * a.n / a.target) + '%</div></td><td>' + K.events + ' / ' + K.n + '</td><td><b>' + medTxt(K) + '</b>' + (K.median === null ? '' : ' <span class="sub">개월</span>') + '</td><td>' + T.anyHi + ' <span class="sub">(' + Math.round(100 * T.anyHi / T.n) + '%)</span></td><td>' + (T.sae ? '<span class="chip bad">' + T.sae + '</span>' : '-') + '</td></tr>';
    }).join('');
    var det = '';
    if (arSel) {
      var a = AR.filter(function (x) { return x.id === arSel; })[0];
      det = '<div class="panel" id="ar-detail"><h2><span class="mono">' + a.id + '</span> ' + esc(a.alias) + ' <span class="hint" style="font-weight:500">' + esc(CT.short(a.cancer) + ' · ' + a.biomarker + ' · ' + a.phase + ' · ' + a.start + ' ~ ' + a.end) + '</span></h2><div class="pb">' +
        '<h3 class="h3">환자별 치료 기간과 PD 시점</h3>' + swimmer(a.pts) + '<div class="two"><div><h3 class="h3">무진행 생존(PFS)</h3>' + kmPlot(a.pts) + '</div><div><h3 class="h3">AE 한눈에 보기</h3>' + heat(a.pts, a.id + ' ' + a.alias) + '</div></div><h3 class="h3">등록 환자 목록 (' + a.pts.length + '명)</h3>' + ptTable(a.pts, false) + '</div></div>';
    }
    var sel = function (id, cur, opts, lab) { return '<select id="' + id + '" aria-label="' + lab + '"><option value="">' + lab + ' 전체</option>' + opts.map(function (o) { return '<option value="' + esc(o[0]) + '"' + (cur === o[0] ? ' selected' : '') + '>' + esc(o[1]) + '</option>'; }).join('') + '</select>'; };
    el.innerHTML = '<div class="vh"><div><h1>Archive · 종료 과제</h1><p>종료된 과제 20개의 예시입니다. 과제별 등록 실적, 환자별 PD 시점(무진행 기간), AE 를 모아 봅니다. 매칭 대상에는 포함되지 않습니다.</p></div><span class="chip warn">합성 자료 · 예시 20과제</span></div>' +
      '<div class="stats"><div class="stat"><b>' + list.length + '</b><span>종료 과제</span></div><div class="stat"><b>' + all.length + '<small> / ' + tgt + '</small></b><span>등록 / 목표 (' + (tgt ? Math.round(100 * all.length / tgt) : 0) + '%)</span></div><div class="stat bad"><b>' + ev + '</b><span>PD 확인 환자</span></div><div class="stat"><b>' + (all.length - ev) + '</b><span>PD 없이 종료·중단</span></div><div class="stat warn"><b>' + hi + '</b><span>Gr ≥3 AE 환자 (' + (all.length ? Math.round(100 * hi / all.length) : 0) + '%)</span></div></div>' +
      '<div class="row">' + sel('ar-cancer', arF.cancer, cancers.map(function (c) { return [c, CT.short(c)]; }), '암종') + sel('ar-moa', arF.moa, moas.map(function (m) { return [m, MOA_KO[m]]; }), '약물 계열') + '<span class="hint" style="margin-left:auto">과제 행을 누르면 환자별 상세가 열립니다.</span></div>' +
      '<div class="panel"><h2>과제별 등록 · PFS · AE</h2><div class="tbl"><table><thead><tr><th>과제</th><th>약칭</th><th>암종 · 바이오마커</th><th>계열</th><th>기간</th><th>등록 / 목표</th><th>PD / 등록</th><th>PFS 중앙값</th><th>Gr ≥3 AE 환자</th><th>SAE 환자</th></tr></thead><tbody>' + rows + '</tbody></table></div>' +
      '<div class="pb"><p class="hint">PFS 중앙값은 과제 안에서만 계산합니다(Kaplan–Meier, PD 없는 환자는 마지막 평가일에서 중도절단). 약과 대상이 다른 과제끼리 합산하지 않습니다. 운영 요약이며 유효성 결과가 아닙니다.</p></div></div>' + det +
      '<div class="panel"><h2>AE 한눈에 보기 — ' + (arF.cancer || arF.moa ? '선택한 과제 ' + list.length + '개' : '종료 과제 전체') + '</h2><div class="pb">' + heat(all, (arF.moa ? MOA_KO[arF.moa] + ' ' : '') + (arF.cancer ? CT.short(arF.cancer) + ' ' : '') + '종료 과제') + '<p class="hint">약물 계열이 섞이면 해석이 어렵습니다. 위의 “약물 계열” 필터로 좁혀 보세요.</p></div></div>';
  }

  // ---------- 이벤트
  function bind(api) {
    $('v-pool').addEventListener('click', function (e) {
      var t = e.target.closest('[data-pool-tab]'); if (t) { poolTab = t.dataset.poolTab; renderPool(); return; }
      var o = e.target.closest('[data-pool-open]'); if (o) { var p = POOL.filter(function (x) { return x.id === o.dataset.poolOpen; })[0]; if (p) api.loadPatient(p); }
    });
    $('v-ongoing').addEventListener('click', function (e) {
      var c = e.target.closest('[data-og]'); if (c) { ogSel = ogSel === c.dataset.og ? null : c.dataset.og; renderOngoing(); var d = $('og-detail'); if (d) d.scrollIntoView({ block: 'start', behavior: 'smooth' }); return; }
      if (e.target.closest('[data-og-add]')) { ogAddForm(); return; }
      if (e.target.closest('[data-og-save]')) { ogSave(); return; }
      if (e.target.closest('[data-og-cancel]')) { $('og-form').innerHTML = ''; }
    });
    var arPick = function (e) { var r = e.target.closest('[data-ar]'); if (!r) return; arSel = arSel === r.dataset.ar ? null : r.dataset.ar; renderArchive(); var d = $('ar-detail'); if (d) d.scrollIntoView({ block: 'start', behavior: 'smooth' }); };
    $('v-archive').addEventListener('click', arPick);
    $('v-archive').addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { if (e.target.closest('[data-ar]')) { e.preventDefault(); arPick(e); } } });
    $('v-archive').addEventListener('change', function (e) { if (e.target.id === 'ar-cancer') arF.cancer = e.target.value; else if (e.target.id === 'ar-moa') arF.moa = e.target.value; else return; renderArchive(); });
  }
  root.FU = { renderPool: renderPool, renderOngoing: renderOngoing, renderArchive: renderArchive, bind: bind, addToPool: addToPool, inPool: inPool, POOL: POOL, OG: OG, AR: AR, km: km, aeTable: aeTable, CUTOFF: CUTOFF };
})(typeof window !== 'undefined' ? window : globalThis);
