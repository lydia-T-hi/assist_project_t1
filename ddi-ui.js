/* ddi-ui.js — 통합 플랫폼의 병용약 화면 보강: 판정 기록 보강, 처방 조정(대체약·등가 환산), 처방전 캡처 읽기, 검증 화면 */
(function (root) {
  'use strict';
  var X = root.DDIX, E = root.CTEngine;
  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s === null || s === undefined ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function cap(s) { return s ? s.charAt(0).toUpperCase() + s.slice(1) : s; }
  var ENZ = function (e) { return e === 'CYP3A' ? 'CYP3A4' : e; };
  var SEV = { strong: '강력', moderate: '중등도', weak: '약함', listed: 'FDA 수록', '*': '' };

  function nodeName(n) { if (!n) return ''; var en = cap(n.en); return n.ko && n.ko !== n.en ? en + ' (' + n.ko + ')' : en; }
  function mechText(n) {
    var a = (n.mech || []).map(function (m) { return ENZ(m[0]) + ' ' + (m[1] === 'inh' ? '억제' : '유도') + (SEV[m[2]] ? ' · ' + SEV[m[2]] : ''); });
    var o = (n.mechOrig || []).filter(function (m) { return !(n.mech || []).some(function (x) { return x[0] === m[0] && x[1] === m[1] && x[2] === m[2]; }); })
      .map(function (m) { return ENZ(m[0]) + ' ' + (m[1] === 'inh' ? '억제' : '유도') + ' · ' + SEV[m[2]] + '(시연 CYP 표)'; });
    var tg = { ppi: 'PPI', h2ra: 'H2RA' }; (n.tags || []).forEach(function (t) { if (tg[t]) a.push(tg[t]); });
    return a.concat(o).join(', ');
  }
  function qtChip(q) { return q ? '<span class="chip ask" title="CredibleMeds 추출본 · 시연용 참고 표시, 판정에 쓰지 않음">QT 주의(참고 · ' + X.QTCAT[q] + ')</span>' : ''; }
  function durLine(n) {
    var s = n && n.dur; if (!s || !s.np) return '';
    var fl = s.flags.slice(0, 3).map(function (f) { return esc(f.type) + ' ' + f.count; }).join(' · ');
    return '<span class="j">DUR 등재 ' + s.np + '품목' + (s.classNos[0] ? ' · ' + esc(s.classNos[0]) : '') + (fl ? ' · ' + fl : '') + '</span>';
  }
  function layerChips(it) {
    var L = it.layers; if (!L) return '';
    var t = { prohibited: '금지', caution: '주의', none: '없음' };
    return '<span class="j">시연 CYP 표 ' + t[L.orig] + ' · FDA 등급 ' + t[L.fda] + (L.orig !== L.fda ? ' → ' + (X.ENG.evidence === 'both' ? '엄격한 쪽' : X.ENG.evidence === 'fda' ? 'FDA' : '시연 표') + ' 적용' : '') + '</span>';
  }
  var RELC = { prohibited: ['bad', '금지'], caution: ['warn', '주의'], permitted: ['ok', '허용'], unassessed: ['ask', '미평가'], review: ['ask', '등급 미확정'] };

  // ── 대체약 한 줄(용량 등가 환산 포함)
  function altBlock(it, profile) {
    var all = E.alternatives(it.node.id, profile), dose = X.parseDose(it.raw);
    // 재검사에서 허용·주의로 나온 후보만 표에 남긴다. 금지·미평가는 빼고 사유를 한 줄로 남긴다.
    var alts = all ? all.filter(function (a) { return a.rel === 'permitted' || a.rel === 'caution'; }) : all;
    var cut = all ? all.filter(function (a) { return a.rel !== 'permitted' && a.rel !== 'caution'; }) : [];
    var cutNames = cut.map(function (a) { return cap(a.id) + '(' + (RELC[a.rel] || RELC.unassessed)[1] + ')'; }).join(', ');
    var cutHtml = cut.length ? '<p class="hint" style="margin-top:6px">이 과제에서 대체약으로 쓸 수 없어 표에서 뺀 후보 ' + cut.length + '개: ' + esc(cutNames) + '</p>' : '';
    var cutTxt = cut.length ? ' / 제외 ' + cut.length + '개: ' + cutNames : '';
    if (!alts || !alts.length) return { html: '<p class="hint">' + (cut.length ? '이 과제에서 쓸 수 있는 대체 후보가 없습니다.' : '계열 내 대체 후보가 없습니다.') + ' 처방의·약사와 협진이 필요합니다.</p>' + cutHtml, text: '없음 → 협진' + cutTxt };
    var cur = dose && dose.daily != null ? cap(it.node.en) + ' ' + dose.daily + ' mg/day' : cap(it.node.en) + (dose && dose.why ? ' (용량: ' + dose.why + ')' : ' (용량 미기재)');
    var rows = alts.map(function (a) {
      var r = RELC[a.rel] || RELC.unassessed, q = X.equiv(it.node.id, a.id, dose ? dose.daily : null, a.range);
      var eqTxt;
      if (q.value != null) eqTxt = '≈ <b>' + q.value + ' mg/day</b> <span class="sub">(' + (q.basis === 'ppi' ? 'PPI 상대 역가' : '항우울제 등가 · 근거 수준 ' + q.grade) + ')</span>' + (q.out ? ' <span class="chip warn">일반 용량 범위를 벗어남 · 전문가 확인 필요</span>' : '');
      else eqTxt = '<span class="chip warn">전문가 확인 필요</span> <span class="sub">' + esc(q.why) + '</span>';
      return { a: a, q: q, html: '<tr><td><b>' + esc(cap(a.id)) + '</b>' + (a.node && a.node.ko && a.node.ko !== a.node.en ? '<div class="sub">' + esc(a.node.ko) + '</div>' : '') + '</td><td><span class="chip ' + r[0] + '">' + r[1] + '</span>' + (a.rules.length ? '<div class="mono sub">' + a.rules.map(function (x) { return esc(x.id); }).join(', ') + '</div>' : '') + '</td><td>' + eqTxt + (q.ref ? '<div class="sub">' + esc(q.ref) + '</div>' : '') + '</td><td>' + (a.range ? esc(a.range) : '<span class="sub">정보 없음</span>') + '</td><td>' + (a.mech ? esc(a.mech) : '') + (a.why ? '<div class="sub">' + esc(a.why) + '</div>' : '') + ' ' + qtChip(a.qt) + '</td></tr>',
        text: cap(a.id) + '=' + r[1] + ' · ' + (q.value != null ? '≈' + q.value + ' mg/day(' + (q.basis === 'ppi' ? 'Kirchheiner 2009' : 'Hayasaka 2015') + ')' + (q.out ? ' 범위 벗어남·전문가 확인' : '') : '전문가 확인 필요') + (a.range ? ' · 일반 범위 ' + a.range : '') + (a.qt ? ' · QT 주의(참고 ' + a.qt + ')' : '') };
    });
    return { html: '<div class="sub" style="margin-bottom:4px">현재: ' + esc(cur) + '</div><div class="tbl"><table><thead><tr><th>대체 후보</th><th>이 과제 재검사</th><th>등가 환산 용량</th><th>일반 성인 용량 범위</th><th>기전 · 근거</th></tr></thead><tbody>' + rows.map(function (x) { return x.html; }).join('') + '</tbody></table></div>' + cutHtml,
      text: rows.map(function (x) { return x.text; }).join(' / ') + cutTxt, cur: cur, best: pickBest(rows) };
  }
  // 권고 요약에 올릴 후보 하나: 허용이 주의보다 먼저, 등가 환산이 계산된 후보가 먼저
  function pickBest(rows) {
    var s = rows.slice().sort(function (x, y) { var rx = x.a.rel === 'permitted' ? 0 : 1, ry = y.a.rel === 'permitted' ? 0 : 1; if (rx !== ry) return rx - ry; return (x.q.value != null && !x.q.out ? 0 : 1) - (y.q.value != null && !y.q.out ? 0 : 1); });
    return s[0] || null;
  }
  function recoLine(it, b) {
    if (!b.best) return '<li><b>' + esc(cap(it.node.en)) + '</b> <span class="chip ' + RELC[it.rel][0] + '">' + RELC[it.rel][1] + '</span> → 쓸 수 있는 대체 후보 없음 · <b>처방의·약사 협진</b></li>';
    var a = b.best.a, q = b.best.q, r = RELC[a.rel];
    var dose = q.value != null && !q.out ? ' <b class="reco-dose">약 ' + q.value + ' mg/day</b> <span class="sub">(등가 환산 · ' + (q.basis === 'ppi' ? 'Kirchheiner 2009' : 'Hayasaka 2015') + ')</span>' : (a.range ? ' <span class="sub">일반 성인 범위 ' + esc(a.range) + ' · 등가 기준 없음, 용량은 처방의 확인</span>' : ' <span class="sub">용량은 처방의 확인</span>');
    return '<li><span class="reco-from">' + esc(b.cur || cap(it.node.en)) + '</span> <span class="chip ' + RELC[it.rel][0] + '">' + RELC[it.rel][1] + '</span> <span class="reco-arrow">→</span> <b>' + esc(cap(a.id)) + '</b> <span class="chip ' + r[0] + '">' + r[1] + '</span>' + dose + '</li>';
  }
  function adjustPanel(res) {
    var tgt = res.items.filter(function (it) { return !it.review && it.node && (it.rel === 'prohibited' || it.rel === 'caution'); });
    if (!tgt.length) return '';
    return '<div class="panel" id="adjust"><h2>처방 조정 · 대체약 <span class="demo" style="margin-left:auto">시연용 참고값 · 처방은 담당의·약사 확인</span></h2><div class="pb">' +
      '<p class="hint">대체약은 같은 과제 규칙으로 다시 검사해, 허용·주의로 나온 후보만 보여 줍니다. 등가 환산은 기준 문헌이 있는 계열(항우울제 Hayasaka 2015, PPI Kirchheiner 2009)만 계산하고, 그 밖에는 “전문가 확인 필요”로 둡니다. 환산값은 현재 1일 용량을 확실히 읽었을 때만 계산합니다.</p>' +
      (function () { var bs = tgt.map(function (it) { return [it, altBlock(it, res.profile)]; }); return '<div class="reco"><div class="reco-h">대체약 권고 요약 <span>조정 대상 ' + bs.length + '개</span></div><ul>' + bs.map(function (x) { return recoLine(x[0], x[1]); }).join('') + '</ul><div class="sub">같은 과제 규칙으로 다시 검사해 통과한 후보입니다. 최종 처방 변경은 처방의와 약사가 결정합니다.</div></div>'; })() +
      tgt.map(function (it) { var b = altBlock(it, res.profile); return '<div style="border-top:1px dashed var(--line);padding-top:8px"><div class="row"><b>' + esc(nodeName(it.node)) + '</b><span class="chip ' + RELC[it.rel][0] + '">' + RELC[it.rel][1] + '</span>' + qtChip(it.node.qt) + '</div>' + b.html + '</div>'; }).join('') + '</div></div>';
  }

  // ── 처방전 캡처 읽기 (환자 정보의 복용약 칸으로 넣는다)
  var RX = { rows: [], eng: null, src: '' };
  var st = function (h, p) { $('rx-status').innerHTML = h + (p != null ? '<div class="rx-bar"><i style="width:' + Math.round(p * 100) + '%"></i></div>' : ''); };
  function bytes(id) { var b = atob(root.OCR_B64[id]), u = new Uint8Array(b.length); for (var i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; }
  async function gunzip(u8) { if (!(u8[0] === 31 && u8[1] === 139)) return u8; var ds = new DecompressionStream('gzip'); return new Uint8Array(await new Response(new Blob([u8]).stream().pipeThrough(ds)).arrayBuffer()); }
  async function engine() {
    if (RX.eng) return RX.eng;
    if (!root.TesseractCore) throw new Error('인식 프로그램 파일(ocr-core.js)을 불러오지 못함');
    var M = await root.TesseractCore({});
    for (var l of ['kor', 'eng']) M.FS.writeFile('./' + l + '.traineddata', await gunzip(bytes(l)));
    var api = new M.TessBaseAPI(); if (api.Init(null, 'kor+eng', 1) === -1) throw new Error('인식 자료 초기화 실패');
    api.SetVariable('tessedit_pageseg_mode', '6'); api.SetVariable('preserve_interword_spaces', '1');
    RX.eng = { M: M, api: api }; return RX.eng;
  }
  var tick = function () { return new Promise(function (r) { setTimeout(r, 40); }); };
  async function rxLoad(file, label) {
    if (!file) return;
    try {
      $('rx-rows').innerHTML = ''; RX.rows = []; st('이미지를 정리하는 중…', 0);
      var bmp = await createImageBitmap(file), c0 = document.createElement('canvas'); c0.width = bmp.width; c0.height = bmp.height;
      var x0 = c0.getContext('2d'); x0.fillStyle = '#fff'; x0.fillRect(0, 0, c0.width, c0.height); x0.drawImage(bmp, 0, 0);
      var im = x0.getImageData(0, 0, c0.width, c0.height), pr = root.RxPre.run(im.data, im.width, im.height);
      var c1 = document.createElement('canvas'); c1.width = pr.w; c1.height = pr.h; c1.getContext('2d').putImageData(new ImageData(pr.rgba, pr.w, pr.h), 0, 0);
      var pv = $('rx-prev'); pv.innerHTML = '<figure></figure><figure></figure>'; pv.children[0].appendChild(c0); pv.children[1].appendChild(c1);
      pv.children[0].insertAdjacentHTML('beforeend', '<figcaption>원본 ' + bmp.width + '×' + bmp.height + (bmp.width < 1000 ? ' · <b style="color:var(--ink)">해상도가 낮습니다</b>' : '') + '</figcaption>');
      pv.children[1].insertAdjacentHTML('beforeend', '<figcaption>전처리 — 흑백 · ' + pr.info.scale + '배 · 표 괘선 제거</figcaption>');
      var t0 = performance.now(), text;
      try { st('인식 프로그램을 준비하는 중…', 0.3); await tick(); await engine(); st('글씨를 읽는 중… (몇 초 동안 화면이 멈출 수 있습니다)', 0.6); await tick();
        var blob = await new Promise(function (r) { c1.toBlob(r, 'image/png'); }); RX.eng.M.FS.writeFile('/input', new Uint8Array(await blob.arrayBuffer()));
        if (RX.eng.api.SetImageFile(1, 0) === 1) throw new Error('이미지를 넣지 못함'); RX.eng.api.Recognize(null); text = RX.eng.api.GetUTF8Text();
      } catch (e) { st('<b style="color:var(--ink)">이 화면에서 글씨 인식 프로그램을 실행하지 못했습니다.</b> 처방 내용을 복용약 칸에 붙여 넣고 “입력한 글 정리하기”를 쓰세요. <span class="sub">원인: ' + esc(String(e && e.message || e)) + '</span>'); return; }
      RX.src = label || file.name || '붙여 넣은 캡처'; process(text, '글씨 추출 ' + ((performance.now() - t0) / 1000).toFixed(1) + '초', false);
    } catch (e) { st('<b style="color:var(--ink)">이미지를 읽지 못했습니다.</b> ' + esc(e.message || e)); }
  }
  function process(text, how, keep) {
    var r = root.RxText.process(text, X.KB, root.DDI, Object.assign(X.opts(), { keepUnknown: !!keep }));
    RX.rows = r.rows.map(function (x) { return Object.assign(x, { on: x.status !== 'noise', val: x.name }); }); RX.link = null;
    st(esc(RX.src) + ' · ' + how + ' · 약으로 보이는 줄 <b>' + RX.rows.filter(function (x) { return x.status !== 'noise'; }).length + '</b>개 · 개인정보로 보이는 줄 ' + r.dropped.pii + '개와 서식 줄 ' + r.dropped.head + '개는 읽은 즉시 버렸습니다. <b>원본과 줄 수·이름을 대조한 뒤 넣어 주세요.</b>');
    render();
  }
  function evalRow(x, i) {
    var j = root.DDI.J1(X.KB, x.val, X.opts());
    if (j.choice && !j.review) return '<span class="chip ok">인식 · ' + esc((j.choices || [j.choice]).map(function (n) { return cap(n.id); }).join(' + ')) + '</span>';
    if (x.val === x.name && x.sug) return '<span class="chip warn">확인 필요</span> 제안 <b>' + esc((x.sug.text ? x.sug.text + ' → ' : '') + cap(x.sug.node.id)) + '</b> <span class="sub">' + esc(x.sug.why) + '</span>' + (x.sug.text ? ' <button type="button" class="btn sm" data-rxapply="' + i + '">제안 적용</button>' : '');
    return '<span class="chip ask">모르는 이름</span> <span class="sub">고치지 않으면 “검토”로 갑니다</span>';
  }
  function render() {
    if (!RX.rows.length) { $('rx-rows').innerHTML = '<p class="hint">약으로 보이는 줄을 찾지 못했습니다.</p>'; return; }
    var row = function (x, i) { return '<tr class="' + (x.on ? '' : 'off') + '"><td><input type="checkbox" data-rxon="' + i + '"' + (x.on ? ' checked' : '') + '></td><td class="sub" style="max-width:220px;overflow-wrap:anywhere">' + esc(x.raw) + '</td><td><input type="text" data-rxval="' + i + '" value="' + esc(x.val) + '" style="width:100%"></td><td class="mono">' + esc(x.strength) + '</td><td id="rx-ev-' + i + '">' + evalRow(x, i) + '</td></tr>'; };
    var main = RX.rows.map(function (x, i) { return x.status !== 'noise' ? row(x, i) : ''; }).join(''), nz = RX.rows.map(function (x, i) { return x.status === 'noise' ? row(x, i) : ''; }).join('');
    $('rx-rows').innerHTML = '<div class="tbl"><table><thead><tr><th></th><th>읽은 줄</th><th>약 이름(고칠 수 있음)</th><th>함량</th><th>확인</th></tr></thead><tbody>' + main + '</tbody></table></div>' +
      (nz ? '<details><summary class="sub">약으로 보이지 않아 뺀 줄 — 빠진 약이 없는지 확인</summary><div class="tbl"><table><tbody>' + nz + '</tbody></table></div></details>' : '') +
      '<div class="row" style="margin-top:8px">' + (RX.link ? '<span class="chip ok">복용약 칸과 연결됨 · 체크·이름 수정이 바로 반영</span>' : '<button type="button" class="btn pri" data-rxins="replace">선택한 ' + picked().length + '줄로 복용약 바꾸기</button><button type="button" class="btn" data-rxins="append">복용약 뒤에 추가</button>') + '</div>';
  }
  // 읽은 줄의 복용 횟수(BID 등)를 함께 넣는다 — 대체약 등가 환산에 필요
  var FREQ = /\b(QD|BID|TID|QID|QOD|QHS|HS|PRN|q\s?\d{1,2}\s?h)\b|1\s*일\s*\d\s*회|하루\s*\d\s*(번|회)/i;
  // 처방전 표의 뒤 칸(1회 투약량 | 1일 투여횟수 | 총 투약일수)을 읽어 1일 횟수를 붙인다. 숫자가 분명할 때만.
  function tableFreq(x) {
    var n = String(x.rest || '').match(/\d+(?:\.\d+)?/g); if (!n || n.length < 2) return '';
    var cnt = parseFloat(n[0]), fq = parseFloat(n[1]); if (!(cnt > 0 && cnt <= 4) || [1, 2, 3, 4].indexOf(fq) < 0) return '';
    return ' ' + cnt + (/캡슐/.test((x.raw || '') + (x.val || '') + (x.name || '')) ? '캡슐' : '정') + ' 1일 ' + fq + '회';
  }
  function rxLine(x) { var f = FREQ.exec(x.raw || ''); return (x.val.trim() + ' ' + (x.strength || '') + (f ? ' ' + f[0].replace(/\s+/g, '').toUpperCase().replace(/^1일/, '1일 ') : tableFreq(x))).replace(/\s+/g, ' ').trim(); }
  function picked() { return RX.rows.filter(function (x) { return x.on && x.val.trim(); }); }
  function excludedTxt() { var off = RX.rows.filter(function (x) { return !x.on && x.status !== 'noise'; }); return off.length ? ' · 선택 해제 ' + off.length + '줄(' + off.map(function (x) { return x.val || x.raw; }).join(', ') + ')은 넣지 않음' : ''; }
  function insert(append) {
    var lines = picked().map(rxLine), ta = $('p-meds');
    if (!lines.length) { st('선택한 줄이 없습니다.'); return; }
    var prefix = append && ta.value.trim() ? ta.value.trim() + '\n' : '';
    ta.value = prefix + lines.join('\n');
    RX.link = { prefix: prefix, value: ta.value };   // 이후 체크·이름 수정이 복용약 칸에 바로 반영되도록 연결
    ta.dispatchEvent(new Event('input', { bubbles: true }));
    st(lines.length + '줄을 복용약 칸에 넣었습니다' + excludedTxt() + '. 이제 체크를 바꾸거나 이름을 고치면 복용약 칸과 판정이 바로 다시 계산됩니다.');
    render();
  }
  // 넣은 뒤 체크 해제·이름 수정 → 복용약 칸에 즉시 반영 (복용약 칸을 직접 고쳤으면 덮어쓰지 않음)
  function sync() {
    if (!RX.link) { render(); return; }
    var ta = $('p-meds');
    if (ta.value !== RX.link.value) { RX.link = null; st('복용약 칸을 직접 고쳐서 선택 변경을 자동 반영하지 않았습니다. 아래 “선택한 줄로 복용약 바꾸기”를 누르면 반영됩니다.'); render(); return; }
    var lines = picked().map(rxLine);
    ta.value = (RX.link.prefix + lines.join('\n')).replace(/\n$/, '');
    RX.link.value = ta.value;
    ta.dispatchEvent(new Event('input', { bubbles: true }));
    st('선택 변경을 복용약 칸에 반영했습니다 · ' + lines.length + '줄' + excludedTxt() + '.');
    render();
  }
  // 가상 처방전 예시: ①은 기존 합성 이미지, ②부터는 rx-samples.js 의 합성 이미지
  function samples() { return root.RX_SAMPLES || []; }
  function sample(k) { var s = samples()[k || 0]; if (!s || !s.b64) return; var b = atob(s.b64), u = new Uint8Array(b.length); for (var i = 0; i < b.length; i++) u[i] = b.charCodeAt(i);
    Array.prototype.forEach.call(document.querySelectorAll('#rx-ex [data-rx="sample"]'), function (e) { e.classList.toggle('on', +e.dataset.k === (k || 0)); });
    rxLoad(new Blob([u], { type: s.type }), '가상 처방전 ' + '①②③④⑤⑥'.charAt(k || 0) + ' ' + s.label + ' (합성 이미지)'); }
  function sampleButtons() { var h = document.querySelector('#rx-ex .row'); if (!h) return; h.innerHTML = samples().map(function (s, k) { return '<button type="button" class="btn sm" data-rx="sample" data-k="' + k + '">' + '①②③④⑤⑥'.charAt(k) + ' ' + esc(s.label) + ' <span class="sub">' + s.n + '줄</span></button>'; }).join(''); }
  function clearRx() { RX.rows = []; RX.link = null; ['rx-status', 'rx-prev', 'rx-rows'].forEach(function (id) { if ($(id)) $(id).innerHTML = ''; }); if ($('rx-file')) $('rx-file').value = ''; }
  function bindRx() {
    var box = $('rx-box'); if (!box) return;
    sampleButtons();
    $('rx-file').addEventListener('change', function (e) { rxLoad(e.target.files[0]); });
    box.addEventListener('click', function (e) {
      var t = e.target;
      var sb = t.closest ? t.closest('[data-rx="sample"]') : null;
      if (sb) sample(+sb.dataset.k || 0);
      else if (t.dataset.rx === 'text') { var v = $('p-meds').value; if (!v.trim()) { st('복용약 칸이 비어 있습니다.'); return; } RX.src = '복용약 칸의 글'; $('rx-prev').innerHTML = ''; process(v, '글 정리', true); }
      else if (t.dataset.rxapply) { var i = +t.dataset.rxapply; RX.rows[i].val = RX.rows[i].sug.text; sync(); }
      else if (t.dataset.rxins) insert(t.dataset.rxins === 'append');
    });
    box.addEventListener('input', function (e) {
      e.stopPropagation();   // 매칭 재계산을 막는다(복용약 칸에 넣을 때만 다시 계산)
      var t = e.target; if (t.dataset.rxval) { var i = +t.dataset.rxval; RX.rows[i].val = t.value; $('rx-ev-' + i).innerHTML = evalRow(RX.rows[i], i); if (RX.link) { clearTimeout(RX.tm); RX.tm = setTimeout(function () { var a = document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.rxval : null; sync(); if (a != null) { var el = document.querySelector('[data-rxval="' + a + '"]'); if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); } } }, 450); } }
    });
    box.addEventListener('change', function (e) { var t = e.target; if (t.dataset.rxon) { RX.rows[+t.dataset.rxon].on = t.checked; sync(); } e.stopPropagation(); });
    document.addEventListener('paste', function (e) {
      var it = Array.prototype.slice.call((e.clipboardData || {}).items || []).find(function (x) { return x.type && x.type.indexOf('image/') === 0; });
      if (it && $('v-patient') && $('v-patient').classList.contains('on')) { e.preventDefault(); rxLoad(it.getAsFile(), '붙여 넣은 캡처'); }
    });
  }

  // ── 검증·엔진 설정 화면
  function selfCheckNew() {
    var rows = [], D = root.CTData;
    E.SCEN.forEach(function (s) {
      var r = { kind: s[1], lists: 0, withP: 0, legacyUnsafe: 0, newUnsafe: 0, reviewItems: 0, autoPass: 0, noP: 0 };
      D.TRIALS.forEach(function (t) {
        var p = E.profileOf(t); if (!p) return;
        var sc = E.scenario(t, s[0]), res = E.screen(sc.text, p), lg = E.legacy(sc.text, p);
        r.lists++; r.reviewItems += res.counts.review;
        if (sc.hasProhibited) { r.withP++; if (lg !== 'FAIL') r.legacyUnsafe++; if (res.verdict === 'PASS' || res.verdict === 'CONDITIONAL') r.newUnsafe++; } else { r.noP++; if (res.verdict === 'PASS' || res.verdict === 'CONDITIONAL') r.autoPass++; }
      });
      rows.push(r);
    });
    return rows;
  }
  function seg(name, cur, opts) { return '<div class="row" style="margin:4px 0 10px">' + opts.map(function (o) { return '<button type="button" class="btn sm' + (cur === o[0] ? ' on' : '') + '" data-eng="' + name + '" data-val="' + o[0] + '" title="' + esc(o[2] || '') + '">' + o[1] + '</button>'; }).join('') + '</div>'; }
  function renderCheck(after) {
    var V = root.DDI_VALID || [], R = root.DDI_REG || [], F = root.DDI_FDA, m = X.KB.reg.meta, cur = X.KB.nodes.filter(function (n) { return n.curated; }).length, S = selfCheckNew();
    var tot = S.reduce(function (a, r) { Object.keys(r).forEach(function (k) { if (k !== 'kind') a[k] = (a[k] || 0) + r[k]; }); return a; }, {});
    var el = $('v-check');
    el.innerHTML = '<div class="vh"><div><h1>검증 · 엔진 설정</h1><p>병용약 판정 엔진(DDI v2.6.1)의 설정과 검증 결과입니다. 설정을 바꾸면 환자 적합도의 판정이 바로 다시 계산됩니다.</p></div><span class="demo">합성 자료 기반 검증</span></div>' +
      '<div class="panel"><h2>엔진 설정</h2><div class="pb">' +
      '<div><b style="font-size:14.5px">1차 기전 근거</b>' + seg('evidence', X.ENG.evidence, [['both', '병행 (기본)', '시연 CYP 표와 FDA 등급을 함께 보고 엄격한 쪽 적용'], ['fda', 'FDA 등급만'], ['orig', '시연 CYP 표만']]) + '</div>' +
      '<div><b style="font-size:14.5px">DUR에만 있는 미평가 성분</b>' + seg('policy', X.ENG.policy, [['review', '전부 검토'], ['guarded', '위험 분류만 검토 (기본)'], ['pass', '통과']]) + '</div>' +
      '<div class="row"><button type="button" class="btn sm' + (X.ENG.bridge ? ' on' : '') + '" data-eng="bridge">라틴→한글 음차</button><button type="button" class="btn sm' + (X.ENG.classNo ? ' on' : '') + '" data-eng="classNo">약효분류 추론</button><button type="button" class="btn sm' + (X.ENG.tauHangul ? ' on' : '') + '" data-eng="tauHangul">한글 임계 0.90</button></div>' +
      '<p class="hint">지식베이스: 큐레이션 ' + cur + '성분(논문 105 · 시연 13 · FDA 예시표 36 · 가안 11) + DUR 등록부 성분 ' + (X.KB.nodes.length - cur) + '개 · 식약처 DUR 품목정보 ' + m.items.toLocaleString() + '품목(접근 ' + esc(m.accessed) + ')</p></div></div>' +
      '<div class="stats"><div class="stat"><b>' + tot.lists + '</b><span>가안 생성 목록</span></div><div class="stat bad"><b>' + tot.legacyUnsafe + '/' + tot.withP + '</b><span>기존 방식 무검토 통과</span></div><div class="stat ' + (tot.newUnsafe ? 'bad' : 'ok') + '"><b>' + tot.newUnsafe + '/' + tot.withP + '</b><span>이 엔진 무검토 통과</span></div><div class="stat warn"><b>' + (tot.reviewItems / tot.lists).toFixed(2) + '</b><span>목록당 검토</span></div></div>' +
      '<div class="panel"><h2>가안 표기 유형별 결과 (40개 과제 × 5유형)</h2><div class="tbl"><table><thead><tr><th>표기 유형</th><th>목록</th><th>금기약 포함</th><th>기존 방식 무검토 통과</th><th>이 엔진 무검토 통과</th><th>검토 / 목록</th><th>금기약 없는 목록의 자동 통과</th></tr></thead><tbody>' +
      S.map(function (r) { return '<tr><td>' + r.kind + '</td><td>' + r.lists + '</td><td>' + r.withP + '</td><td>' + r.legacyUnsafe + '</td><td><b style="color:var(--' + (r.newUnsafe ? 'bad' : 'ok') + ')">' + r.newUnsafe + '</b></td><td>' + (r.reviewItems / r.lists).toFixed(2) + '</td><td>' + r.autoPass + ' / ' + r.noP + '</td></tr>'; }).join('') +
      '</tbody></table></div><div class="pb"><p class="hint">정답표는 가안의 규칙 함수로 만든 것이라 임상 정확도를 뜻하지 않습니다. 금기약 포함 목록이 검토 없이 통과되지 않는지만 봅니다.</p></div></div>' +
      '<div class="panel"><h2>논문 벤치마크 재실행 (합성 2,100목록 · 금기 포함 1,073)</h2><div class="tbl"><table><thead><tr><th>구성</th><th>미안전 통과</th><th>금기목록 FAIL</th><th>정상목록 PASS</th><th>목록당 검토</th></tr></thead><tbody>' +
      V.map(function (r) { return '<tr><td>' + esc(r.label) + '</td><td' + (r.unsafeClearance.indexOf('0/') === 0 ? '' : ' style="color:var(--ink);font-weight:700"') + '>' + r.unsafeClearance + '</td><td>' + r.prohibitedFail + '%</td><td>' + r.clearPass + '%</td><td>' + r.reviewPerList + '</td></tr>'; }).join('') + '</tbody></table></div></div>' +
      '<div class="panel"><h2>회귀 시험 (감사에서 찾은 결함의 재발 방지)</h2><div class="tbl"><table><thead><tr><th>시험</th><th>검사</th><th>위반</th></tr></thead><tbody>' +
      R.map(function (r) { return '<tr><td>' + esc(r.name) + '</td><td>' + r.n.toLocaleString() + '</td><td' + (r.bad ? ' style="color:var(--ink);font-weight:700"' : '') + '>' + r.bad + '</td></tr>'; }).join('') + '</tbody></table></div></div>' +
      (F ? '<div class="panel"><h2>FDA 예시표 (1차 기전 근거)</h2><div class="pb"><p class="hint">' + esc(F.meta.source) + ' · 기준일 ' + F.meta.pageCurrentAsOf + ' · 약물 ' + F.meta.drugsOut + ' · 사실 ' + F.meta.factCount + ' · 정제 ' + F.meta.fixes + '건 · 새 성분 ' + F.added.length + '(DUR 연결 ' + F.linked.length + ')</p></div></div>' : '');
    if (after) after();
  }

  root.DDIUI = { nodeName: nodeName, mechText: mechText, qtChip: qtChip, durLine: durLine, layerChips: layerChips, altBlock: altBlock, adjustPanel: adjustPanel, bindRx: bindRx, clearRx: clearRx, renderCheck: renderCheck };
})(typeof window !== 'undefined' ? window : globalThis);
