// pre.js — 처방전 이미지 전처리(브라우저·노드 공용): 회색조 → 확대 → 이진화(Otsu) → 표 괘선 제거
(function (root, factory) { if (typeof module === 'object' && module.exports) module.exports = factory(); else root.RxPre = factory(); })(typeof self !== 'undefined' ? self : this, function () {
  function toGray(rgba, w, h) { const g = new Uint8Array(w * h); for (let i = 0, j = 0; i < g.length; i++, j += 4) { const a = rgba[j + 3] / 255; g[i] = Math.round((0.299 * rgba[j] + 0.587 * rgba[j + 1] + 0.114 * rgba[j + 2]) * a + 255 * (1 - a)); } return g; }
  function scale(g, w, h, k) { if (k === 1) return { g, w, h }; const W = Math.round(w * k), H = Math.round(h * k), o = new Uint8Array(W * H);
    for (let y = 0; y < H; y++) { const sy = Math.min(h - 1, y / k), y0 = Math.floor(sy), y1 = Math.min(h - 1, y0 + 1), fy = sy - y0;
      for (let x = 0; x < W; x++) { const sx = Math.min(w - 1, x / k), x0 = Math.floor(sx), x1 = Math.min(w - 1, x0 + 1), fx = sx - x0;
        o[y * W + x] = (g[y0 * w + x0] * (1 - fx) + g[y0 * w + x1] * fx) * (1 - fy) + (g[y1 * w + x0] * (1 - fx) + g[y1 * w + x1] * fx) * fy; } }
    return { g: o, w: W, h: H }; }
  function otsu(g) { const hist = new Float64Array(256); for (let i = 0; i < g.length; i++) hist[g[i]]++; let sum = 0; for (let i = 0; i < 256; i++) sum += i * hist[i]; let sB = 0, wB = 0, best = 0, th = 127;
    for (let t = 0; t < 256; t++) { wB += hist[t]; if (!wB) continue; const wF = g.length - wB; if (!wF) break; sB += t * hist[t]; const mB = sB / wB, mF = (sum - sB) / wF, v = wB * wF * (mB - mF) * (mB - mF); if (v > best) { best = v; th = t; } } return th; }
  // 지역 평균 대비 이진화(조명이 고르지 않은 사진용): 적분영상으로 주변 평균을 구해 그보다 충분히 어두운 화소만 글씨로 본다
  function adaptive(g, w, h, win, c) { const I = new Float64Array((w + 1) * (h + 1));
    for (let y = 0; y < h; y++) { let row = 0; for (let x = 0; x < w; x++) { row += g[y * w + x]; I[(y + 1) * (w + 1) + x + 1] = I[y * (w + 1) + x + 1] + row; } }
    const b = new Uint8Array(w * h), r = win >> 1;
    for (let y = 0; y < h; y++) { const y0 = Math.max(0, y - r), y1 = Math.min(h, y + r + 1); for (let x = 0; x < w; x++) { const x0 = Math.max(0, x - r), x1 = Math.min(w, x + r + 1);
      const m = (I[y1 * (w + 1) + x1] - I[y0 * (w + 1) + x1] - I[y1 * (w + 1) + x0] + I[y0 * (w + 1) + x0]) / ((y1 - y0) * (x1 - x0)); b[y * w + x] = g[y * w + x] < m - c ? 1 : 0; } }
    return b; }
  function removeLines(b, w, h, minRun) { let removed = 0;
    for (let y = 0; y < h; y++) { let x = 0; while (x < w) { if (!b[y * w + x]) { x++; continue; } let e = x; while (e < w && b[y * w + e]) e++; if (e - x >= minRun) { for (let k = x; k < e; k++) b[y * w + k] = 2; removed++; } x = e; } }
    for (let x = 0; x < w; x++) { let y = 0; while (y < h) { if (b[y * w + x] !== 1 && b[y * w + x] !== 2) { y++; continue; } let e = y; while (e < h && (b[e * w + x] === 1 || b[e * w + x] === 2)) e++; if (e - y >= minRun) { for (let k = y; k < e; k++) b[k * w + x] = 3; removed++; } y = e; } }
    for (let i = 0; i < b.length; i++) if (b[i] > 1) b[i] = 0; return removed; }
  // rgba(Uint8ClampedArray) → { rgba(전처리된 흑백), w, h, info }
  function run(rgba, w, h, opt) { opt = opt || {};
    let G = toGray(rgba, w, h); const k = opt.scale || (w < 1300 ? Math.min(3, 1700 / w) : 1); const S = scale(G, w, h, k);
    const b = opt.adaptive === false ? (() => { const t = otsu(S.g), o = new Uint8Array(S.g.length); for (let i = 0; i < o.length; i++) o[i] = S.g[i] < t ? 1 : 0; return o; })() : adaptive(S.g, S.w, S.h, Math.max(31, Math.round(S.w / 28) | 1), 12);
    const lines = opt.lines === false ? 0 : removeLines(b, S.w, S.h, Math.max(60, Math.round(S.w * 0.045)));
    const out = new Uint8ClampedArray(S.w * S.h * 4); for (let i = 0, j = 0; i < b.length; i++, j += 4) { const v = b[i] ? 0 : 255; out[j] = out[j + 1] = out[j + 2] = v; out[j + 3] = 255; }
    return { rgba: out, w: S.w, h: S.h, info: { scale: +k.toFixed(2), lineRuns: lines } }; }
  return { run };
});

// rx.js — OCR(또는 붙여넣은) 처방 텍스트 전처리: 개인정보 줄 제외 → 약 이름 칸 추출 → 함량·제형 표기 정리 → 엔진으로 확인 → 사람 확인용 행 목록
(function (root, factory) { if (typeof module === 'object' && module.exports) module.exports = factory(); else root.RxText = factory(); })(typeof self !== 'undefined' ? self : this, function () {
  const PII = [/주민\s*등록|주민번호|\d{6}\s*-\s*[\d*●•xX]{7}/, /성\s*명|환자\s*명|수진자|보호자/, /전화|휴대|연락처|\b0\d{1,2}[-)\s]\d{3,4}[-\s]\d{4}\b/, /주\s*소|우편/, /면허|의사\s*성명|약사|서명|날인|\(인\)/, /의료기관|요양기관|병원|의원|약국|기관\s*기호|사업자/, /교부\s*번호|교부\s*일|연번호|차트|등록번호|환자번호/, /생년월일|나이\s*[:：]|성별/];
  const HEAD = [/처\s*방\s*전/, /질병\s*분류|상병|진단/, /처방\s*의약품|의약품의?\s*명칭|약품\s*명|투약량|투여\s*횟수|투약\s*일수|용법|용량$/, /사용\s*기간|조제\s*시|참고\s*사항|본인\s*부담|보험|급여|비급여|합계|금액|원$/, /발행|조제\s*일|복약\s*지도|영수증/];
  const STRENGTH = /\s*(\d+(?:[.,]\d+)?\s*(?:밀리\s*그[램람]|마이크로\s*그[램람]|미리그램|그[램람]|밀리\s*리터|mg|㎎|mcg|µg|ug|g|ml|㎖|iu|단위|%|밀리그|mq)).*$/i;
  const FORM_FIX = [[/캡슬|캡술|캠슐|캅슐/g, '캡슐'], [/씨럽/g, '시럽'], [/서방청/g, '서방정']];
  const EDGE = /^[\s.|\[\]{}()~`'"*·•,:;_\-=<>]+|[\s.|\[\]{}()~`'"*·•,:;_\-=<>]+$/g;
  const DRUGISH = /(밀리그|mg|㎎|정\b|정$|캡슐|시럽|주사|연고|크림|서방|필름코팅|tab|cap)/i;

  function firstCell(line) { const cells = line.split(/\s{2,}|\t|\|/).map(x => x.replace(EDGE, '')).filter(Boolean); return { name: cells[0] || '', rest: cells.slice(1) }; }
  function cleanName(raw) {
    let s = raw.replace(EDGE, ''); const notes = [];
    for (const [re, to] of FORM_FIX) if (re.test(s)) { s = s.replace(re, to); notes.push('제형 표기 보정'); }
    const m = STRENGTH.exec(s); let strength = '';
    if (m) { strength = m[1].replace(/\s+/g, ''); s = s.slice(0, m.index); notes.push('함량 분리'); }
    s = s.replace(/^\d+[.)]\s*/, '');
    const m2 = /\s+\d\S*(\s.*)?$/.exec(s); if (!m && m2 && m2.index > 2) { strength = m2[0].trim().split(/\s+/)[0]; s = s.slice(0, m2.index); notes.push('함량 표기(읽기 불확실) 분리'); }
    s = s.replace(EDGE, '');
    return { name: s, strength, notes };
  }
  // 등록부 제품명 접두 일치: OCR 이 끝의 제형 글자를 깨뜨린 경우("프로그랍협술") 앞부분이 알려진 제품명이면 '제안'으로만 내놓는다(자동 채택 아님)
  function prefixSuggest(kb, name) {
    if (!kb.reg || !/[가-힣]/.test(name)) return null; const prod = kb.reg.prod;
    for (let cut = name.length - 1; cut >= 3 && name.length - cut <= 3; cut--) { const st = name.slice(0, cut); if (prod[st] !== undefined && !prod[st].amb) return st; }
    return null;
  }
  function process(text, kb, DDI, opts) {
    const rows = []; let pii = 0, head = 0, noise = 0;
    for (const lineRaw of String(text || '').split(/\r?\n/)) {
      const line = lineRaw.trim(); if (!line) continue;
      if (PII.some(re => re.test(line))) { pii++; continue; }                         // 개인정보로 보이는 줄은 내용 자체를 보관하지 않는다
      if (HEAD.some(re => re.test(line.replace(/\s+/g, ' '))) && !STRENGTH.test(line)) { head++; continue; }
      const fc = firstCell(line), c = cleanName(fc.name);
      if (!c.name || c.name.replace(/[^A-Za-z가-힣]/g, '').length < 2) { noise++; continue; }
      const j = DDI.J1(kb, c.name, opts); let status, shown = c.name, sug = null, node = null;
      if (j.choice && !j.review) { status = 'ok'; node = j.choice; }
      else {
        const stem = DDI.productStem ? DDI.productStem(c.name) : c.name, j2 = stem && stem !== c.name ? DDI.J1(kb, stem, opts) : null;
        const cand = (j.candidates || []).concat(j2 ? (j2.candidates || []) : []).filter(x => x.node).sort((p, q) => (q.score || 0) - (p.score || 0))[0], pre = prefixSuggest(kb, c.name);
        if (pre) { const pj = DDI.J1(kb, pre, opts); if (pj.choice && !pj.review) { sug = { text: pre, node: pj.choice, why: '제품명 앞부분 일치' }; } }
        if (!sug && cand && cand.score >= 0.6) sug = { text: null, node: cand.node, why: '가장 가까운 후보 ' + cand.score };
        status = sug ? 'suggest' : ((opts && opts.keepUnknown) || DRUGISH.test(line) ? 'unknown' : 'noise');
      }
      if (status === 'noise') { noise++; continue; }
      rows.push({ raw: line, name: shown, strength: c.strength, notes: c.notes, status, node, sug, rest: fc.rest, method: j.method, conf: j.confidence || 0 });
    }
    return { rows, dropped: { pii, head, noise } };
  }
  return { process, cleanName, firstCell };
});
