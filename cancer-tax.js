/* 암종 분류 공용 모듈 (window.CT)
 * 대분류: 국가암등록통계 24개 암종 구분과 ICD-10 범위
 *   (Jung KW et al. Cancer Res Treat 2022;54(2):345-351, doi:10.4143/crt.2022.179, Materials and Methods)
 *   + 시험에 자주 나오는 흑색종(C43), 육종(C40–C41, C49) 추가
 * 혈액암 세분: WHO ICD-10 Chapter II C81–C96 (NHS Classifications Browser, ICD-10 5th Edition 확인), MDS 는 D46
 * 표시 이름은 임상 통용 한국어 명칭이며 KCD 고시본 문구와 다를 수 있다(KCD 원문 대조 전).
 * 판정 원칙: 시험 조건이 상위 분류면 하위 유형 환자도 해당. 환자가 상위만 알고 시험이 하위면 '세부 유형 확인'.
 */
(function (root) {
  'use strict';
  // [id(저장값), 표시명, 상위 id, ICD-10 범위(문자열), 동의어 정규식(IRB 파서용)]
  var RAW = [
    ['고형암', '고형암 (종양 불문)', null, '', /고형암|solid tum(o|ou)r/i],
    ['구강·인두암', '구강·인두암', '고형암', 'C00-C14', /구강암|인두암|두경부\s*편평|head and neck|oropharyn|nasopharyn|oral cavity/i],
    ['식도암', '식도암', '고형암', 'C15', /식도암|식도\s*편평|esophageal|oesophageal/i],
    ['위암', '위암', '고형암', 'C16', /위암|위선암|위식도\s*접합부|gastric|gastroesophageal/i],
    ['대장암', '대장암 (결장·직장)', '고형암', 'C18-C20', /대장암|결장암|직장암|결장직장암|colorectal|\bCRC\b/i],
    ['간암', '간암 (간세포암)', '고형암', 'C22.0,C22.2-C22.9', /간세포암|간암|hepatocellular|\bHCC\b/i],
    ['담관암', '담관·담낭암 (간내 담관 포함)', '고형암', 'C22.1,C23-C24', /담관암|담도암|담낭암|cholangiocarcinoma|biliary tract|gallbladder/i],
    ['췌장암', '췌장암', '고형암', 'C25', /췌장암|췌관선암|pancrea/i],
    ['후두암', '후두암', '고형암', 'C32', /후두암|laryn/i],
    ['폐암', '폐암', '고형암', 'C33-C34', /비소세포\s*폐암|소세포\s*폐암|폐암|NSCLC|SCLC|lung (cancer|carcinoma|adenocarcinoma)/i],
    ['흑색종', '흑색종', '고형암', 'C43', /흑색종|melanoma/i],
    ['육종', '육종 (골·연부조직)', '고형암', 'C40-C41,C49', /육종|sarcoma/i],
    ['유방암', '유방암', '고형암', 'C50', /유방암|breast (cancer|carcinoma)/i],
    ['자궁경부암', '자궁경부암', '고형암', 'C53', /자궁경부암|cervical cancer|cervix/i],
    ['자궁체부암', '자궁체부암 (자궁내막암)', '고형암', 'C54', /자궁내막암|자궁체부암|endometrial/i],
    ['난소암', '난소암', '고형암', 'C56', /난소암|ovarian/i],
    ['전립선암', '전립선암', '고형암', 'C61', /전립선암|prostat/i],
    ['고환암', '고환암', '고형암', 'C62', /고환암|testicular|germ cell tumou?r/i],
    ['신장암', '신장암', '고형암', 'C64', /신장암|신세포암|renal cell|\bRCC\b/i],
    ['방광암', '방광·요로상피암', '고형암', 'C65-C68', /요로상피암|방광암|urothelial|bladder/i],
    ['뇌·중추신경계암', '뇌·중추신경계암', '고형암', 'C70-C72', /교모세포종|신경교종|뇌종양|glioblastoma|glioma/i],
    ['갑상선암', '갑상선암', '고형암', 'C73', /갑상선암|thyroid (cancer|carcinoma)/i],
    ['기타 고형암', '기타 고형암 (직접 입력)', '고형암', '', null],
    ['혈액암', '혈액암 (세부 미상)', null, 'C81-C96,D46', /혈액암|hematologic(al)? malignanc/i],
    ['백혈병', '백혈병 (세부 미상)', '혈액암', 'C91-C95', /백혈병|leuk(a)?emia/i],
    ['급성골수성백혈병', '급성골수성백혈병 (AML)', '백혈병', 'C92.0', /급성\s*골수성\s*백혈병|acute myeloid|\bAML\b/i],
    ['급성림프모구백혈병', '급성림프모구백혈병 (ALL)', '백혈병', 'C91.0', /급성\s*림프(모구)?성?\s*백혈병|acute lymphoblastic|\bB-ALL\b/i],
    ['만성골수성백혈병', '만성골수성백혈병 (CML)', '백혈병', 'C92.1', /만성\s*골수성\s*백혈병|chronic myeloid|\bCML\b/i],
    ['만성림프구백혈병', '만성림프구백혈병 (CLL)', '백혈병', 'C91.1', /만성\s*림프구성?\s*백혈병|chronic lymphocytic|\bCLL\b/i],
    ['림프종', '림프종 (세부 미상)', '혈액암', 'C81-C86,C96', /림프종|lymphoma/i],
    ['호지킨림프종', '호지킨림프종', '림프종', 'C81', /(?<!비)호지킨\s*림프종|(?<!non-)hodgkin/i],
    ['비호지킨림프종', '비호지킨림프종 (세부 미상)', '림프종', 'C82-C86,C96', /비호지킨|non-hodgkin|\bNHL\b/i],
    ['미만성거대B세포림프종', '미만성 거대 B세포 림프종 (DLBCL)', '비호지킨림프종', 'C83.3', /미만성\s*거대\s*B\s*세포\s*림프종|diffuse large B|\bDLBCL\b/i],
    ['다발골수종', '다발골수종', '혈액암', 'C90', /다발\s*골수종|multiple myeloma/i],
    ['골수형성이상증후군', '골수형성이상증후군 (MDS)', '혈액암', 'D46', /골수형성이상|myelodysplastic|\bMDS\b/i],
    ['기타 혈액암', '기타 혈액암 (직접 입력)', '혈액암', '', null]
  ];
  var BY = {}, LIST = RAW.map(function (r) { var o = { id: r[0], ko: r[1], p: r[2], icd: r[3], re: r[4] }; BY[o.id] = o; return o; });
  // 예전 저장값 → 새 id
  var ALIAS = { '담도암': '담관암', '담낭암': '담관암', 'AML': '급성골수성백혈병', 'ALL': '급성림프모구백혈병', 'CML': '만성골수성백혈병', 'CLL': '만성림프구백혈병', 'DLBCL': '미만성거대B세포림프종', 'MDS': '골수형성이상증후군', '요로상피암': '방광암', '자궁내막암': '자궁체부암', '뇌종양': '뇌·중추신경계암' };
  function norm(x) { x = String(x || '').trim().replace(/\(.*\)$/, '').trim(); return ALIAS[x] || x; }
  function get(x) { return BY[norm(x)] || null; }
  function chain(x) { var o = get(x), out = []; while (o) { out.push(o.id); o = o.p ? BY[o.p] : null; } return out; }
  function rootOf(x) { var c = chain(x); return c.length ? c[c.length - 1] : null; }
  function isHeme(x) { return rootOf(x) === '혈액암'; }
  function isSolid(x) { return rootOf(x) === '고형암'; }
  function short(x) { return label(x).replace(/ \(세부 미상\)$/, ''); }
  function label(x) { var o = get(x); return o ? o.ko : String(x || ''); }
  // 시험 조건 문자열 → 항목 배열 ('폐암/대장암', '고형암(TRK)')
  function terms(s) { return String(s || '').split('/').map(function (c) { return norm(c); }).filter(Boolean); }
  /* 시험 항목 term 이 환자 암종 pc 를 포함하는가
   * 'exact' 같음 · 'parent' 시험이 상위 분류(하위 유형 환자 포함) · 'agnostic' 고형암 전체
   * 'narrow' 환자는 상위만 알고 시험은 하위 → 세부 유형 확인 · null 해당 없음 */
  function relate(term, pc) {
    term = norm(term); pc = norm(pc);
    if (!term || !pc) return null;
    if (term === pc) return 'exact';
    if (term === '고형암') return isSolid(pc) ? 'agnostic' : null;
    if (chain(pc).indexOf(term) >= 0) return 'parent';
    if (chain(term).indexOf(pc) >= 0 && pc !== '고형암') return 'narrow';
    return null;
  }
  function fit(trialCancer, pc) {
    var best = null, rank = { exact: 4, parent: 3, narrow: 2, agnostic: 1 }, hit = null;
    terms(trialCancer).forEach(function (t) { var r = relate(t, pc); if (r && (!best || rank[r] > rank[best])) { best = r; hit = t; } });
    return best ? { rel: best, term: hit } : null;
  }
  // ICD-10 코드 → 가장 구체적인 분류
  function codeNum(c) { var m = /^([A-Z])(\d{2})(?:\.(\d))?/.exec(String(c).toUpperCase().replace(/\s/g, '')); return m ? { L: m[1], n: parseInt(m[2], 10), d: m[3] === undefined ? null : parseInt(m[3], 10) } : null; }
  function inRange(code, spec) {
    if (!spec) return false;
    return spec.split(',').some(function (part) {
      var ab = part.split('-'), a = codeNum(ab[0]), b = codeNum(ab[1] || ab[0]);
      if (!a || code.L !== a.L) return false;
      var v = code.n * 10 + (code.d === null ? 0 : code.d), lo = a.n * 10 + (a.d === null ? 0 : a.d), hi = b.n * 10 + (b.d === null ? 9 : b.d);
      if (a.d !== null && code.d === null) return false; // C92 만으로는 C92.0 을 확정하지 않음
      return v >= lo && v <= hi;
    });
  }
  function fromICD(c) {
    var code = codeNum(c); if (!code) return null;
    var hits = LIST.filter(function (o) { return inRange(code, o.icd); });
    if (!hits.length && code.d === null) hits = LIST.filter(function (o) { return inRange({ L: code.L, n: code.n, d: 0 }, o.icd); }); // C22 → C22.0 간세포암
    if (!hits.length) return code.L === 'C' && code.n <= 80 ? BY['기타 고형암'] : code.L === 'C' && code.n <= 96 ? BY['기타 혈액암'] : null;
    hits.sort(function (a, b) { return chain(b.id).length - chain(a.id).length; });
    return hits[0];
  }
  // IRB 파서용: 글에서 찾은 항목 중 상위·하위가 겹치면 하위만 남김
  function prune(ids) {
    var u = ids.filter(function (x, i) { return ids.indexOf(x) === i; });
    return u.filter(function (x) { return !u.some(function (y) { return y !== x && chain(y).indexOf(x) >= 0; }); });
  }
  function options(selected) {
    var g = function (rootId) {
      return LIST.filter(function (o) { return rootOf(o.id) === rootId; }).map(function (o) {
        return '<option value="' + o.id + '"' + (norm(selected) === o.id ? ' selected' : '') + ' title="ICD-10 ' + (o.icd || '-') + '">' + o.ko + '</option>';
      }).join('');
    };
    return '<optgroup label="고형암">' + g('고형암').replace(/<option value="고형암"[^>]*>[^<]*<\/option>/, '') + '</optgroup><optgroup label="혈액암">' + g('혈액암') + '</optgroup>';
  }
  root.CT = { LIST: LIST, get: get, norm: norm, chain: chain, isHeme: isHeme, isSolid: isSolid, label: label, short: short, terms: terms, relate: relate, fit: fit, fromICD: fromICD, prune: prune, options: options,
    SOURCE: '국가암등록통계 암종 구분(Jung KW et al., Cancer Res Treat 2022;54:345-351) + WHO ICD-10 C81–C96 · D46' };
})(typeof window !== 'undefined' ? window : globalThis);
