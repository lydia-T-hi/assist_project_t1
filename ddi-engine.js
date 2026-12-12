// translit.js — 라틴 → 한글 음차 다리 (식약처 INN 음차 관례를 규칙으로 인코딩; 시연 재구현본)
//
// 방식: 라틴 표기에서 한글을 "생성"하지 않고, 등록부의 한글 성분명(2천여 개) 각각이
//       라틴 표기에서 규칙적으로 유도될 수 있는지 "정렬(alignment)"로 검사한다.
//       = 규칙이 허용하는 모든 후보를 만든 뒤 등록부 어휘로 거르는 것과 같은 결과이며
//       모호한 자리는 추측하지 않고 가능한 경우를 모두 허용한다(어휘가 걸러 주므로 비용 0).
//       전체 문자열이 남김없이 정렬되어야 하고, 둘 이상의 성분에 정렬되면 모호 → 검토로 보낸다.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Translit = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // ── 한글 → 평탄 자모열 (이중모음은 기본 모음으로 분해, 초성 ㅇ 은 묵음이므로 제거)
  const CHO = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
  const JUNG = ['ㅏ','ㅐ','ㅣㅏ','ㅣㅐ','ㅓ','ㅔ','ㅣㅓ','ㅣㅔ','ㅗ','ㅗㅏ','ㅗㅐ','ㅗㅣ','ㅣㅗ','ㅜ','ㅜㅓ','ㅜㅔ','ㅜㅣ','ㅣㅜ','ㅡ','ㅡㅣ','ㅣ'];
  const JONG = ['','ㄱ','ㄱㄱ','ㄱㅅ','ㄴ','ㄴㅈ','ㄴㅎ','ㄷ','ㄹ','ㄹㄱ','ㄹㅁ','ㄹㅂ','ㄹㅅ','ㄹㅌ','ㄹㅍ','ㄹㅎ','ㅁ','ㅂ','ㅂㅅ','ㅅ','ㅅㅅ','ㅇ','ㅈ','ㅊ','ㅋ','ㅌ','ㅍ','ㅎ'];
  const TENSE = { 'ㄲ': 'ㄱ', 'ㄸ': 'ㄷ', 'ㅃ': 'ㅂ', 'ㅆ': 'ㅅ', 'ㅉ': 'ㅈ' };           // 된소리는 평음으로 접어 비교

  function jamo(str) {
    const out = [];
    for (const ch of str) {
      const c = ch.charCodeAt(0);
      if (c < 0xAC00 || c > 0xD7A3) continue;
      const n = c - 0xAC00, i = Math.floor(n / 588), m = Math.floor((n % 588) / 28), f = n % 28;
      const ini = CHO[i];
      if (ini !== 'ㅇ') out.push(TENSE[ini] || ini);
      for (const v of JUNG[m]) out.push(v);
      for (const v of JONG[f]) out.push(TENSE[v] || v);
    }
    return out;
  }

  const isVowelCh = c => 'aeiouy'.includes(c);
  const V8 = 'ㅏㅐㅓㅔㅗㅜㅡㅣ';

  // ── 모음 규칙: 문자 → 허용 자모열 목록 (빈 배열 = 묵음)
  function vowelOptions(s, i) {
    const c = s[i], nx = s[i + 1] || '', prev = s[i - 1] || '', atEnd = i === s.length - 1;
    switch (c) {
      case 'a': return [['ㅏ'], ['ㅐ'], ['ㅓ'], ['ㅔ', 'ㅣ']];
      case 'e': {
        const o = [['ㅔ'], ['ㅓ'], ['ㅣ'], ['ㅐ']];
        if (atEnd || (nx === 's' && i + 2 === s.length) || (nx === 'd' && i + 2 === s.length)) o.push([]);   // 어말 묵음 e
        o.push(['ㅡ']);
        return o;
      }
      case 'i': return [['ㅣ'], ['ㅏ', 'ㅣ'], ['ㅓ'], ['ㅔ']];
      case 'o': return [['ㅗ'], ['ㅓ'], ['ㅜ'], ['ㅗ', 'ㅣ']];
      case 'u': return [['ㅜ'], ['ㅓ'], ['ㅣ', 'ㅜ'], ['ㅡ']];
      case 'y': return [['ㅣ'], ['ㅏ', 'ㅣ'], ['ㅓ']];
    }
    return [];
  }

  // ── 자음 규칙: [소비 글자 수, 자모열[]] 의 목록.
  //    · 자음 뒤에는 '으' 삽입이 가능(경계가 모음 앞이어도 합성어 경계에서 생김: 아세트|아미노펜)
  //    · 음절 끝(다음이 자음/어말)에서는 받침으로 쓰이는 형태(ㅂ ㄱ ㅅ ㄹ ㅁ ㄴ ㅇ)도 허용
  function consonantOptions(s, i) {
    const c = s[i], nx = s[i + 1] || '';
    const res = [];
    const add = (len, arr) => arr.forEach(a => res.push([len, a]));
    const after = k => s[i + k] || '';                       // 소비 후 다음 글자 보기
    const vowelAfter = len => isVowelCh(after(len)) && after(len) !== '';
    // 자음 j 를 len 글자로 소비: [j](으 없음), [j,ㅡ](으 삽입), 받침 변형 bare 목록
    const stop = (len, j, finals) => {
      const out = [[j], [j, 'ㅡ']];
      if (!vowelAfter(len)) (finals || []).forEach(f => out.push([f]));
      add(len, out);
    };
    // 이중 문자
    if (c === 'p' && nx === 'h') { stop(2, 'ㅍ'); return res; }
    if (c === 't' && nx === 'h') { stop(2, 'ㅌ', ['ㅅ']); stop(2, 'ㅅ'); return res; }
    if (c === 'c' && nx === 'h') { stop(2, 'ㅊ'); stop(2, 'ㅋ'); return res; }
    if (c === 's' && nx === 'h') { stop(2, 'ㅅ'); return res; }
    if (c === 'c' && nx === 'k') { stop(2, 'ㅋ', ['ㄱ']); return res; }
    if (c === 'g' && nx === 'h') { add(2, [[]]); stop(2, 'ㄱ'); return res; }
    if (c === 'r' && nx === 'h') { add(2, [['ㄹ']]); return res; }
    if (c === 'q' && nx === 'u') { add(2, [['ㅋ'], ['ㅋ', 'ㅜ']]); return res; }
    if (c === 'n' && nx === 'g') { add(2, [['ㅇ'], ['ㅇ', 'ㄱ'], ['ㅇ', 'ㄱ', 'ㅡ'], ['ㄴ', 'ㄱ'], ['ㄴ', 'ㄱ', 'ㅡ']]); return res; }
    if (c === 'c' && nx === 'c') { add(2, [['ㅋ', 'ㅅ'], ['ㄱ', 'ㅅ'], ['ㅋ']]); return res; }
    if (c === 'p' && nx === 's') { add(2, [['ㅍ', 'ㅅ'], ['ㅂ', 'ㅅ'], ['ㅍ', 'ㅅ', 'ㅡ']]); return res; }
    if (c === 'x') {
      if (i === 0) add(1, [['ㅈ']]);
      add(1, [['ㄱ', 'ㅅ'], ['ㅋ', 'ㅅ'], ['ㄱ', 'ㅅ', 'ㅡ'], ['ㅋ', 'ㅅ', 'ㅡ']]);
      return res;
    }
    // 같은 글자 겹침 → 한 글자 규칙을 그대로 쓰되 두 글자를 소비
    if (nx === c && !isVowelCh(c)) {
      const sub = s.slice(0, i) + s.slice(i + 1);
      for (const [len, a] of consonantOptions(sub, i)) res.push([len + 1, a]);
      if (c === 'l') add(2, [['ㄹ', 'ㄹ']]);
      if (c === 'n') add(2, [['ㄴ', 'ㄴ']]);
      if (c === 'm') add(2, [['ㅁ', 'ㅁ']]);
      return dedupe(res);
    }
    const soft = 'eiy'.includes(nx) && nx !== '';
    switch (c) {
      case 'b': stop(1, 'ㅂ', ['ㅂ']); break;
      case 'c':
        if (soft) { stop(1, 'ㅅ'); stop(1, 'ㅋ'); } else stop(1, 'ㅋ', ['ㄱ']);
        break;
      case 'd': stop(1, 'ㄷ', ['ㄷ']); break;
      case 'f': stop(1, 'ㅍ'); break;
      case 'g': stop(1, 'ㄱ', ['ㄱ']); if (soft) stop(1, 'ㅈ'); break;
      case 'h': add(1, [['ㅎ']]); add(1, [[]]); break;
      case 'j': stop(1, 'ㅈ'); break;
      case 'k': stop(1, 'ㅋ', ['ㄱ']); break;
      case 'l':
        add(1, [['ㄹ']]);
        if (vowelAfter(1)) add(1, [['ㄹ', 'ㄹ']]);          // 클|래, 발|린 : 받침 ㄹ + 초성 ㄹ
        break;
      case 'm': add(1, [['ㅁ']]); if (!vowelAfter(1)) add(1, [['ㅁ', 'ㅡ']]); break;
      case 'n': add(1, [['ㄴ']]); if (!vowelAfter(1)) add(1, [['ㄴ', 'ㅡ']]); break;
      case 'p': stop(1, 'ㅍ', ['ㅂ']); break;
      case 'q': stop(1, 'ㅋ'); break;
      case 'r':
        add(1, [['ㄹ']]);
        if (!vowelAfter(1)) { add(1, [['ㄹ', 'ㅡ']]); add(1, [[]]); }      // 사르탄(르) · 설트랄린(받침) · 코트(묵음)
        else add(1, [['ㄹ', 'ㅡ']]);
        break;
      case 's': stop(1, 'ㅅ'); if (i > 0 && isVowelCh(s[i - 1]) && vowelAfter(1)) stop(1, 'ㅈ'); break;
      case 't': stop(1, 'ㅌ', ['ㅅ', 'ㅌ']); break;
      case 'v': stop(1, 'ㅂ'); break;
      case 'w': add(1, [['ㅜ']]); add(1, [['ㅗ']]); break;
      case 'z': stop(1, 'ㅈ'); break;
    }
    return dedupe(res);
  }
  function nextVowelAfter(s, i) { return isVowelCh(s[i + 1] || ''); }
  function dedupe(list) { const seen = new Set(), out = []; for (const x of list) { const k = x[0] + '|' + x[1].join(''); if (!seen.has(k)) { seen.add(k); out.push(x); } } return out; }

  // ── 정렬: 라틴 s 의 전체가 자모열 J 의 전체로 유도되는가
  function aligns(s, J) {
    const memo = new Map();
    function go(i, j) {
      if (i === s.length) return j === J.length;
      const key = i * 64 + j;
      if (memo.has(key)) return memo.get(key);
      let ok = false;
      const c = s[i];
      if (isVowelCh(c)) {
        for (const opt of vowelOptions(s, i)) {
          let k = j, good = true;
          for (const v of opt) { if (J[k] === v) k++; else { good = false; break; } }
          if (good && go(i + 1, k)) { ok = true; break; }
        }
      } else {
        for (const [len, arr] of consonantOptions(s, i)) {
          let k = j, good = true;
          for (const v of arr) { if (J[k] === v) k++; else { good = false; break; } }
          if (good && go(i + len, k)) { ok = true; break; }
        }
      }
      memo.set(key, ok);
      return ok;
    }
    return go(0, 0);
  }

  // ── 등록부 색인: 한글 성분명(정규화된 노드명)과 자모열
  function buildIndex(names) {
    return names.map((n, idx) => ({ idx, name: n, J: jamo(n) }));
  }

  // 라틴 문자열 → 정렬 가능한 한글 성분 후보 목록
  function bridge(latin, index, opt) {
    const s = (latin || '').toLowerCase().replace(/[^a-z]/g, '');
    const minLen = (opt && opt.minLen) || 6;
    if (s.length < minLen) return { candidates: [], reason: 'too-short' };
    const lo = Math.floor(s.length * 0.7), hi = Math.ceil(s.length * 2.0) + 2;
    const out = [];
    for (const e of index) {
      const L = e.J.length;
      if (L < lo || L > hi) continue;
      if (aligns(s, e.J)) out.push(e);
    }
    return { candidates: out, reason: out.length ? 'ok' : 'none' };
  }

  return { jamo, aligns, buildIndex, bridge };
});

// engine.js — DDI 스크리닝 엔진 (논문 J1–J4 + 식약처 DUR 등록부 + 음차 다리 + 약효분류 추론)
// 브라우저와 Node 양쪽에서 동일하게 동작한다. 모든 확장은 옵션이며, 끄면 논문 원본 동작과 같아야 한다.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./translit.js'));
  else root.DDI = factory(root.Translit);
})(typeof self !== 'undefined' ? self : this, function (Translit) {
  'use strict';

  const RANK = { none: 0, caution: 1, prohibited: 2 };
  const EPS = 1e-9;
  const compact = s => (s || '').toLowerCase().replace(/[^a-z가-힣]/g, '');
  const isHangul = s => /[가-힣]/.test(s);
  const FORM_WORDS = new Set(['tab', 'tabs', 'tablet', 'tablets', 'cap', 'caps', 'capsule', 'capsules', 'inj', 'sr', 'xr', 'er', 'po', '정', '캡슐', '주',
    'prn', 'oral', 'gel', 'cream', 'ointment', 'solution', 'syrup', 'suspension', 'susp', 'patch', 'inhaler', 'drops', 'drop', 'injection', 'iv', 'im', 'sc', 'topical', 'eye', 'ophthalmic', 'nasal', 'lotion', 'spray',
    '경구', '외용', '점안액', '점안', '안연고', '점이액', '점비액', '크림', '연고', '로션', '겔', '패취', '패치', '흡입', '흡입제', '스프레이', '좌제', '질정', '필요시']);
  const LATIN_SALT = new Set(['hydrochloride', 'hcl', 'besylate', 'besilate', 'mesylate', 'maleate', 'sulfate', 'sulphate', 'sodium', 'calcium', 'potassium', 'tartrate', 'succinate', 'fumarate', 'phosphate', 'acetate', 'citrate', 'bromide', 'dihydrate', 'monohydrate', 'anhydrous', 'hemihydrate', 'magnesium']);

  // 약효분류 → 프로토콜 분류 (관측으로 만든 매핑, 올리는 방향으로만 사용; claude/07 문서 §2)
  const CLASSNO_TO_PROTOCOL = {
    '[245]부신호르몬제': ['systemic corticosteroid'],
    '[142]자격요법제(비특이성면역억제제를 포함)': ['antimetabolite immunosuppressant', 'mTOR inhibitor', 'calcineurin inhibitor']
  };

  // 어간 규칙(v2.1): DUR 약효분류 + INN 어간이 함께 맞아야 프로토콜 분류로 올린다
  const C245 = '[245]부신호르몬제', C142 = '[142]자격요법제(비특이성면역억제제를 포함)';
  const STEM_RULES = [
    { code: C245, cls: 'systemic corticosteroid', label: '코르티코스테로이드 어간', re: /(코르티손|코르티솔|코르톨|메타손|프레드니|부데소니드|암시놀론|플루드로|데플라자|클로베타솔|플루티카손|모메타손)/ },
    { code: C142, cls: 'calcineurin inhibitor', label: '칼시뉴린 억제제(-크로리무스/-스포린)', re: /(타크로리무스|피메크로리무스|스포린)/ },
    { code: C142, cls: 'mTOR inhibitor', label: 'mTOR 억제제(-롤리무스)', re: /(시롤리무스|에베로리무스)/ },
    { code: C142, cls: 'antimetabolite immunosuppressant', label: '항대사 면역억제제', re: /(아자티오프린|미코페놀|미조리빈|플루노미드|메토트렉세이트)/ }
  ];
  // 계열 규칙(v2.2): CYP 외 프로토콜 병용금기 기준. 성분명 어간 + DUR 약효분류로 판별한다.
  const namesOf = n => [n.id, n.ko || ''].concat(n.regNames || []);
  const inCls = (n, code) => (n.memberLabels || n.classNosLabels || []).some(c => c.startsWith(code));
  const GROUPS = {
    acid: { label: '위산 분비 억제제·제산제', test: n => {
      const nm = namesOf(n);
      if (n.cls === 'proton pump inhibitor' || nm.some(x => /prazole$|prazan$/.test(x)) || (inCls(n, '[232]') && nm.some(x => /(프라졸|프라잔)$/.test(x)))) return 'PPI·P-CAB';
      if (nm.some(x => /tidine$/.test(x)) || (inCls(n, '[232]') && nm.some(x => /티딘$/.test(x)))) return 'H2 차단제';
      if (inCls(n, '[234]') || nm.some(x => /^(알마게이트|수산화마그네슘|수산화알루미늄|건조수산화알루미늄겔|탄산수소나트륨|침강탄산칼슘|탄산칼슘|메타규산알루민산|규산알루민산|히드로탈시트|탄산마그네슘)$/.test(x))) return '제산제';
      return null; } },
    antithrombotic: { label: '항응고·항혈소판제', test: n => {
      const nm = namesOf(n);
      if (n.cls === 'anticoagulant' || inCls(n, '[333]')) return '항응고제';
      if (n.cls === 'antiplatelet' || nm.some(x => /^(aspirin|clopidogrel|ticlopidine|ticagrelor|prasugrel|cilostazol)$|클로피도그렐|티카그렐러|프라수그렐|실로스타졸|^아스피린$|사르포그렐|티클로피딘|디피리다몰|트리플루살|인도부펜/.test(x))) return '항혈소판제';
      return null; } }
  };
  const LOCAL_RE = /(점안|안연고|점이|점비|비강|크림|연고|로션|외용|패취|패치|흡입|네뷸|스프레이|좌제|질정|(^|[^가-힣])겔|topical|cream|ointment|lotion|ophthalmic|eye\s*drops?|nasal|inhal|patch|spray)/i;
  const SYS_RE = /(경구|oral|\bpo\b|\biv\b|주사)/i;

  // ── 한글 성분명/제품명 정규화 (build_kb.py 와 같은 규칙)
  const ESTER = ['디프로피오네이트', '프로피오네이트', '발레레이트', '발러레이트', '아세토니드', '푸로에이트', '프로에이트', '헤미숙시네이트', '숙시네이트', '나트륨포스페이트', '포스페이트', '아세테이트', '팔미테이트', '부티레이트', '헥사노에이트', '데카노에이트', '시피오네이트', '에난테이트', '피발레이트', '카프로에이트', '베실레이트', '말레에이트', '푸마레이트', '타르트레이트', '사이트레이트', '시트레이트', '메실레이트', '토실레이트', '석시네이트'];
  const SALT_SUFFIX = ESTER.concat(['디나트륨', '디칼륨', '디칼슘', '브롬화수소산염', '브로민화수소산염', '염산염', '황산염', '인산염', '질산염', '초산염', '아세트산염', '숙신산염', '석신산염', '푸마르산염', '말레산염', '말레인산염', '타르타르산염', '주석산염', '구연산염', '시트르산염', '베실산염', '메실산염', '토실산염', '젖산염', '락트산염', '옥살산염', '수산염', '프로피온산염', '이세티온산염', '팔미트산염', '스테아르산염', '발레르산염', '글루콘산염', '아스파르트산염', '글루탐산염', '살리실산염', '벤조산염', '시클로헥실설팜산염', '세스키히드레이트', '히드레이트', '염', '수화물', '무수물', '이수화물', '일수화물', '삼수화물', '사수화물', '오수화물', '반수화물', '이염산염', '이나트륨', '삼나트륨', '나트륨', '칼륨', '칼슘', '마그네슘', '아연', '암모늄', '리튬', '메글루민', '리신', '아르기닌', '트로메타민', '디에틸아민', '에탄올아민', '콜린'])
    .sort((a, b) => b.length - a.length);
  const ACID_STEM = ['캄실산', '오로트산', '아디프산', '히벤즈산', '탄닌산', '염화물', '브롬화물', '프로판디올', '시트르산', '염산', '황산', '인산', '질산', '초산', '아세트산', '숙신산', '푸마르산', '말레산', '타르타르산', '구연산', '베실산', '메실산', '토실산', '젖산', '브롬화수소산', '수산'].sort((a, b) => b.length - a.length);
  const FORM_MOD = ['제피', '장용과립', '서방과립', '과립', '장용', '서방', '속방'];
  const PARTICLE = ['미분화', '미세화', '미립자', '결정', '이산화규소흡착', '이산화규소'];
  const PROTECT = new Set(['침강탄산칼슘', '탄산칼슘', '구연산칼슘', '젖산칼슘', '글루콘산칼슘', '인산칼슘', '염화칼슘', '염화나트륨', '염화칼륨', '탄산수소나트륨', '황산마그네슘', '산화마그네슘', '수산화마그네슘', '탄산마그네슘', '염화마그네슘', '황산아연', '글루콘산아연', '아세트산나트륨', '초산나트륨', '염산', '황산', '인산', '질산', '황산철', '푸마르산제일철', '시트르산나트륨', '구연산나트륨', '젖산나트륨', '아세트산', '구연산', '젖산', '수산화알루미늄', '규산알루미늄', '탄산리튬', '요오드화칼륨']);
  const SPELL_VARIANTS = [['올메사탄', '올메사르탄'], ['프로에이트', '푸로에이트'], ['S암로디핀', '에스암로디핀']];
  function normIng(raw) {
    let s = (raw || '').normalize('NFC').trim();
    s = s.replace(/^[0-9.,%\s]+(?=[가-힣A-Za-z])/, '').replace(/\([^)]*\)|\[[^\]]*\]/g, '').replace(/[\s·ㆍ∙･.\-]+/g, '');
    s = s.replace(/[0-9.]*배산$|[0-9.]*배말$/, '');
    if (PROTECT.has(s)) return s;
    for (let n = 0; n < 12; n++) {
      const prev = s;
      for (const suf of SALT_SUFFIX) if (s.endsWith(suf) && s.length > suf.length + 1 && !PROTECT.has(s)) { s = s.slice(0, -suf.length); break; }
      for (const st of ACID_STEM) if (s.endsWith(st) && s.length > st.length + 1 && !PROTECT.has(s)) { s = s.slice(0, -st.length); break; }
      for (const fm of FORM_MOD) if (s.endsWith(fm) && s.length > fm.length + 1) s = s.slice(0, -fm.length);
      for (const pt of PARTICLE) if (s.startsWith(pt) && s.length > pt.length + 1) s = s.slice(pt.length);
      if (s.length > 4) s = s.replace(/^무수/, '').replace(/무수$/, '');
      if (s === prev) break;
    }
    for (const [a, b] of SPELL_VARIANTS) s = s.split(a).join(b);
    return s;
  }
  const PROD_FORMS = ['서방정', '장용정', '필름코팅정', '구강붕해정', '츄어블정', '저작정', '발포정', '질정', '설하정', '정제', '연질캡슐', '경질캡슐', '서방캡슐', '장용캡슐', '캡슐', '캅셀', '주사액', '주사용', '주사', '주', '시럽', '현탁액', '현탁', '건조시럽', '엘릭서', '액', '산', '과립', '환', '크림', '연고', '겔', '로션', '패취', '패치', '좌제', '점안액', '점이액', '점비액', '정', '분말', '파우더', '스프레이', '흡입제', '에어로졸'].sort((a, b) => b.length - a.length);
  function productStem(name) {
    let s = (name || '').normalize('NFC').trim().replace(/\([^)]*\)|\[[^\]]*\]/g, '');
    s = s.split(/[0-9]/)[0].replace(/[^가-힣A-Za-z]/g, '');
    for (let n = 0; n < 4; n++) {
      const prev = s;
      for (const fw of PROD_FORMS) if (s.endsWith(fw) && s.length > fw.length + 1) { s = s.slice(0, -fw.length); break; }
      if (s === prev) break;
    }
    return s;
  }

  // ── Damerau–Levenshtein (optimal string alignment)
  function dl(a, b) {
    const m = a.length, n = b.length;
    if (!m) return n; if (!n) return m;
    let p2 = new Array(n + 1).fill(0), p1 = new Array(n + 1), cur = new Array(n + 1);
    for (let j = 0; j <= n; j++) p1[j] = j;
    for (let i = 1; i <= m; i++) {
      cur[0] = i;
      for (let j = 1; j <= n; j++) {
        const c = a.charCodeAt(i - 1) === b.charCodeAt(j - 1) ? 0 : 1;
        let v = Math.min(p1[j] + 1, cur[j - 1] + 1, p1[j - 1] + c);
        if (i > 1 && j > 1 && a.charCodeAt(i - 1) === b.charCodeAt(j - 2) && a.charCodeAt(i - 2) === b.charCodeAt(j - 1)) v = Math.min(v, p2[j - 2] + 1);
        cur[j] = v;
      }
      const t = p2; p2 = p1; p1 = cur; cur = t;
    }
    return p1[n];
  }

  // ════════════════════════════════════════════════════════════════════
  //  지식베이스 조립
  // ════════════════════════════════════════════════════════════════════
  /**
   * spec = { curated:[ING…], register:{ing,classNos,durTypes,surf,prod,pex,meta} | null }
   * opt  = { mode:'paper'|'demo', useRegister:bool, useProducts:bool }
   *   paper : 논문 벤치마크 조건 — 운영 KB = held-out 이 아닌 큐레이션 성분만, heldBrand 미포함
   *   demo  : 시연 조건 — 큐레이션 전체(held-out 포함, 기전 보유) + 시연 보조 성분
   */
  function buildKB(spec, opt) {
    opt = Object.assign({ mode: 'paper', useRegister: true, useProducts: true }, opt || {});
    const nodes = [];
    const byId = new Map();
    const rm = new Set(opt.removeIds || []);
    const curated = spec.curated.filter(g => !rm.has(g.id) && (opt.mode === 'demo' ? true : !g.heldOut && !g.demoOnly));
    for (const g of curated) {
      const nd = { id: g.id, ko: (g.ko && g.ko[0]) || null, cls: g.cls, mech: (g.mech || []).concat(opt.mode === 'demo' ? (g.mechDemo || []) : []), curated: true, neutral: !!g.neutral, mechOrig: opt.mode === 'demo' ? (g.mechOrig || []) : [],
        heldOut: !!g.heldOut, demoOnly: !!g.demoOnly, src: g.demoOnly ? 'overlay' : 'curated', classNos: [], clsCount: {}, tp: 0, dur: [], np: 0, ex: [], regNames: [] };
      nodes.push(nd); byId.set(g.id, nd);
    }
    const lex = [];                   // {term, node, kind}
    const addTerm = (term, node, kind) => { const t = compact(term); if (t) lex.push({ term: t, node, kind }); };
    curated.forEach(g => {
      const nd = byId.get(g.id);
      addTerm(g.id, nd, 'ingredient');
      g.brand.forEach(b => addTerm(b, nd, 'brand'));
      g.syn.forEach(b => addTerm(b, nd, 'synonym'));
      g.ko.forEach(b => addTerm(b, nd, 'korean'));
      if (opt.mode === 'demo') { (g.heldBrand || []).forEach(b => addTerm(b, nd, 'brand')); (g.koDemo || []).forEach(b => addTerm(b, nd, 'korean')); }
    });

    const reg = opt.useRegister ? spec.register : null;
    let regNodeOf = [];               // 등록부 성분 인덱스 → 노드
    if (reg) {
      const regNames = reg.ing.map(x => x.n);
      // 큐레이션 ↔ 등록부 연결: 한글명(정규화·표기변형 포함)
      const linkOf = new Map();       // reg idx → curated node
      for (const g of curated) {
        const nd = byId.get(g.id);
        const kos = (g.ko || []).concat(opt.mode === 'demo' ? (g.koDemo || []) : []);
        const keys = kos.map(k => compact(k)).concat(kos.map(k => compact(normIng(k))));
        for (const k of keys) { const ri = reg.surf[k]; if (ri !== undefined && !linkOf.has(ri)) linkOf.set(ri, nd); }
        (opt.mode === 'demo' ? (g.regPrefix || []) : []).forEach(pre => regNames.forEach((n, ri) => { if (n.startsWith(pre) && !linkOf.has(ri)) linkOf.set(ri, nd); }));
      }
      regNodeOf = reg.ing.map((x, ri) => {
        let nd = linkOf.get(ri);
        if (nd) {
          nd.regNames.push(x.n);
          nd.np += x.np; nd.tp = (nd.tp || 0) + (x.tp || 0); x.c.forEach((c, i) => { if (!nd.classNos.includes(c)) nd.classNos.push(c); nd.clsCount[c] = (nd.clsCount[c] || 0) + ((x.cc || [])[i] || 0); });
          for (const [d, k] of x.d) { const e = nd.dur.find(y => y[0] === d); if (e) e[1] += k; else nd.dur.push([d, k]); }
          if (nd.ex.length < 2) nd.ex.push(...x.ex.slice(0, 2 - nd.ex.length));
        } else {
          nd = { id: x.n, ko: x.n, cls: 'register entry (not assessed)', mech: [], curated: false, neutral: false, heldOut: false, src: 'register',
            classNos: x.c.slice(), clsCount: Object.fromEntries(x.c.map((c, i) => [c, (x.cc || [])[i] || 0])), tp: x.tp || 0, dur: x.d.map(e => e.slice()), np: x.np, ex: x.ex.slice(), regNames: [x.n] };
          nodes.push(nd); byId.set(x.n, nd);
        }
        return nd;
      });
      // 성분명 표기(원표기 포함)
      for (const [term, ri] of Object.entries(reg.surf)) lex.push({ term, node: regNodeOf[ri], kind: 'register' });
      // 제품명 stem
      if (opt.useProducts) {
        for (const [stem, v] of Object.entries(reg.prod)) {
          const t = compact(stem); if (!t) continue;
          if (Array.isArray(v)) lex.push({ term: t, node: regNodeOf[v[0]], nodes: [...new Set(v.map(i => regNodeOf[i]))], kind: 'product', stem });
          else lex.push({ term: t, node: null, ambiguousSets: v.amb, kind: 'product-ambiguous', stem });
        }
      }
    }
    // 정확 일치 색인: 큐레이션 → 등록부 성분 → 제품 순으로 우선
    const prio = { ingredient: 0, brand: 0, synonym: 0, korean: 0, register: 1, product: 2, 'product-ambiguous': 3 };
    const exact = new Map();
    for (const e of lex) { const cur = exact.get(e.term); if (!cur || prio[e.kind] < prio[cur.kind]) exact.set(e.term, e); }
    const LEX = Array.from(exact.values());
    const latin = LEX.filter(x => !isHangul(x.term) && x.node);
    const hangul = LEX.filter(x => isHangul(x.term) && x.node);
    // 음차 다리 색인: 한글 성분명(등록부 정규화명 + 큐레이션 한글명) → 노드
    let bridgeIdx = null, bridgeNode = null;
    if (reg) {
      const names = [], owners = [];
      reg.ing.forEach((x, ri) => { names.push(x.n); owners.push(regNodeOf[ri]); });
      nodes.filter(n => n.curated).forEach(n => (n.regNames.length ? [] : (spec.curatedKoOnly ? [] : [])));
      curated.forEach(g => { const nd = byId.get(g.id); if (!nd.regNames.length) g.ko.concat(opt.mode === 'demo' ? (g.koDemo || []) : []).forEach(k => { names.push(normIng(k)); owners.push(nd); }); });
      bridgeIdx = Translit.buildIndex(names); bridgeNode = owners;
    }
    // 소속 약효분류: 그 성분 품목의 25% 이상이 속한 분류만 '소속'으로 본다(겐타마이신 복합제 1품목 때문에 부신호르몬제가 되지 않도록)
    for (const nd of nodes) { nd.memberCls = nd.classNos.filter(c => nd.np && (nd.clsCount[c] || 0) / nd.np >= 0.25); }
    return { opt, nodes, byId, LEX, exact, latin, hangul, bridgeIdx, bridgeNode, reg, mode: opt.mode };
  }

  // ════════════════════════════════════════════════════════════════════
  //  J1 — 약물 정규화
  // ════════════════════════════════════════════════════════════════════
  const DEFAULTS = { tauAccept: 0.85, tauSuggest: 0.60, margin: 0.10, minPrefix: 5, tauAcceptHangul: null, bridge: false, bridgeMinLen: 6,
    latinSalt: false, hangulNorm: false, unassessedPolicy: 'review', classNoPolicy: false,
    classNoStem: false, routeAware: false, splitLines: false, guardMode: 'any', evidence: 'fda' };

  function extractMention(line) {
    const s = line.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, '').trim();
    if (!s) return null;
    const out = [];
    for (const t of s.split(/[\s,]+/).filter(Boolean)) {
      if (/^\d/.test(t)) break;
      if (FORM_WORDS.has(t.toLowerCase().replace(/[.]/g, ''))) continue;
      out.push(t);
    }
    return out.length ? out.join(' ') : null;
  }

  function J1(kb, mention, o) {
    const q = compact(mention);
    const rec = { session: 'J1', raw: mention, query: q, method: null, choice: null, choices: null, confidence: 0, candidates: [], review: false, note: null };
    if (!q) { rec.method = 'empty'; rec.review = true; return rec; }
    const hit = (e, method, conf) => {
      if (e.kind === 'product-ambiguous') { rec.method = 'exact:product-ambiguous'; rec.review = true; rec.candidates = []; rec.note = '같은 제품명이 서로 다른 성분 조성에 쓰임'; return rec; }
      rec.method = method; rec.choice = e.node; rec.confidence = conf; rec.matched = e.stem || e.term; rec.kind = e.kind;
      if (e.nodes && e.nodes.length > 1) rec.choices = e.nodes; else rec.choices = [e.node];
      return rec;
    };
    // ① 정확 일치
    const ex = kb.exact.get(q);
    if (ex) return hit(ex, 'exact:' + ex.kind, 1);
    // ①b 한글 정규화(염·제형 접미사 제거) / 제품명 stem
    if (isHangul(q) && o.hangulNorm) {
      const nq = compact(normIng(mention)), ps = compact(productStem(mention));
      for (const [t, m] of [[nq, 'exact:normalized'], [ps, 'exact:product-stem']]) {
        if (t && t !== q) { const e = kb.exact.get(t); if (e) return hit(e, m, 0.97); }
      }
    }
    // ①c 라틴 염 접미어 제거 (amlodipine besylate → amlodipine)
    if (!isHangul(q) && o.latinSalt) {
      const toks = mention.toLowerCase().split(/[^a-z]+/).filter(Boolean);
      const kept = toks.filter(t => !LATIN_SALT.has(t));
      if (kept.length && kept.length < toks.length) { const e = kb.exact.get(kept.join('')); if (e) return hit(e, 'exact:salt-stripped', 0.97); }
    }
    // ② 고유 접두어 (약어) — 라틴 표기만
    if (!isHangul(q) && q.length >= o.minPrefix) {
      const hits = kb.latin.filter(x => x.term.startsWith(q));
      const ings = [...new Set(hits.map(x => x.node))];
      if (ings.length === 1) {
        const shortest = hits.reduce((a, b) => a.term.length <= b.term.length ? a : b);
        const conf = 0.70 + 0.30 * (q.length / shortest.term.length);
        rec.method = 'prefix'; rec.candidates = [{ node: ings[0], score: +conf.toFixed(3) }];
        rec.confidence = conf; rec.choice = ings[0]; rec.choices = [ings[0]];
        if (conf < o.tauAccept - EPS) rec.review = true;
        return rec;
      }
      if (ings.length > 1) { rec.method = 'prefix-ambiguous'; rec.candidates = ings.map(n => ({ node: n, score: null })); rec.review = true; return rec; }
    }
    // ③ 퍼지 (같은 문자 체계 안에서만)
    const H = isHangul(q), pool = H ? kb.hangul : kb.latin;
    const best = new Map();
    const maxD = q.length;                                   // 길이 밴드 가지치기(무손실: sim ≥ τ ⇔ d ≤ (1-τ)·max)
    for (const x of pool) {
      const t = x.term, L = Math.max(q.length, t.length);
      const lo = Math.abs(q.length - t.length);
      if (lo > (1 - o.tauSuggest) * L + EPS) continue;
      const sim = 1 - dl(q, t) / L;
      if (sim < o.tauSuggest - EPS) continue;
      if (!best.has(x.node) || sim > best.get(x.node)) best.set(x.node, sim);
    }
    const ranked = [...best.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3);
    rec.method = 'fuzzy';
    rec.candidates = ranked.map(([node, score]) => ({ node, score: +score.toFixed(3) }));
    if (ranked.length) {
      const [top, s1] = ranked[0]; const s2 = ranked[1] ? ranked[1][1] : 0;
      const tau = (H && o.tauAcceptHangul != null) ? o.tauAcceptHangul : o.tauAccept;
      rec.confidence = s1; rec.choice = top; rec.choices = [top];
      if (!(s1 >= tau - EPS && s1 - s2 >= o.margin - EPS)) rec.review = true;
      if (H && o.tauAcceptHangul != null && s1 >= o.tauAccept - EPS && s1 < o.tauAcceptHangul - EPS && s1 - s2 >= o.margin - EPS) rec.note = '한글 표기 임계값 0.90 적용 — 라틴 기준(0.85)이면 자동 채택되었을 후보';
      return rec;
    }
    // ④ 음차 다리 — 후보를 못 찾았을 때만 호출되므로 이미 내린 판정을 뒤집지 못한다
    if (!H && o.bridge && kb.bridgeIdx) {
      const br = Translit.bridge(q, kb.bridgeIdx, { minLen: o.bridgeMinLen });
      const nodes = [...new Set(br.candidates.map(c => kb.bridgeNode[c.idx]))];
      if (nodes.length === 1) {
        rec.method = 'bridge'; rec.choice = nodes[0]; rec.choices = [nodes[0]]; rec.confidence = 0.95;
        rec.candidates = [{ node: nodes[0], score: 0.95 }]; rec.note = '라틴→한글 음차 규칙으로 등록부 성분에 고유 정렬: ' + br.candidates.map(c => c.name).join(', ');
        return rec;
      }
      if (nodes.length > 1) { rec.method = 'bridge-ambiguous'; rec.candidates = nodes.map(n => ({ node: n, score: null })); rec.review = true; rec.note = '음차 후보가 둘 이상'; return rec; }
    }
    rec.review = true;
    return rec;
  }

  // ════════════════════════════════════════════════════════════════════
  //  J2/J3 — 온톨로지 매핑과 프로토콜 관계
  // ════════════════════════════════════════════════════════════════════
  function ruleHit(r, node, cls, mech) {
    if (r.ing) return node.id === r.ing;
    if (r.cls) return cls === r.cls;
    return mech.some(m => m.e === r.mech.e && m.r === r.mech.r && m.s === r.mech.s);
  }
  function J3(node, profile, o) {
    let level = 'none', inferred = false;
    const via = [], ruleIds = [];
    const ev = o.evidence || 'fda';
    const layers = { fda: 'none', orig: 'none' };          // 기전 규칙에 대한 두 근거 레이어 각각의 판정(v2.2)
    const up = (cur, lv) => RANK[lv] > RANK[cur] ? lv : cur;
    for (const r of profile.rules) {
      if (r.mech) {
        const mt = m => m.e === r.mech.e && m.r === r.mech.r && (r.mech.s === '*' || m.s === r.mech.s);
        const hf = (node.mech || []).some(mt), ho = (node.mechOrig || []).some(mt);
        if (hf) layers.fda = up(layers.fda, r.level);
        if (ho) layers.orig = up(layers.orig, r.level);
        if ((hf && ev !== 'orig') || (ho && ev !== 'fda')) { ruleIds.push(r.id); via.push({ rule: r, basis: 'mechanism', fda: hf, orig: ho }); level = up(level, r.level); }
      } else if (r.group) {
        const sub = GROUPS[r.group] && GROUPS[r.group].test(node);
        if (sub && (!r.sub || r.sub === sub)) { ruleIds.push(r.id); via.push({ rule: r, basis: 'group', sub }); level = up(level, r.level); }
      } else if (ruleHit(r, node, node.cls, node.mech)) {
        ruleIds.push(r.id); via.push({ rule: r, basis: r.ing ? 'protocol-ingredient' : 'class' }); level = up(level, r.level);
      }
    }
    let suspect = false;
    if (o.classNoPolicy && !node.curated) {
      if (!o.classNoStem) {                                   // 논문 구성: 분류 코드만으로 추론
        for (const code of node.classNosLabels || []) for (const cls of CLASSNO_TO_PROTOCOL[code] || []) for (const r of profile.rules) if (r.cls === cls) {
          ruleIds.push(r.id); via.push({ rule: r, basis: 'classNo', code, mapped: cls });
          if (RANK[r.level] > RANK[level]) { level = r.level; inferred = true; }
        }
      } else {                                                // v2.1: 소속 분류 + 성분명 어간이 함께 맞을 때만 금기로 올리고, 분류만 맞으면 '의심'으로 검토
        const mem = new Set(node.memberLabels || []);
        for (const code of Object.keys(CLASSNO_TO_PROTOCOL)) {
          if (!mem.has(code)) continue;
          const mapped = CLASSNO_TO_PROTOCOL[code];
          if (!profile.rules.some(r => mapped.includes(r.cls))) continue;
          let hit = false;
          for (const st of STEM_RULES) if (st.code === code && st.re.test(node.id)) for (const r of profile.rules) if (r.cls === st.cls) {
            hit = true; ruleIds.push(r.id); via.push({ rule: r, basis: 'classNo', code, mapped: st.cls, stem: st.label });
            if (RANK[r.level] > RANK[level]) { level = r.level; inferred = true; }
          }
          if (!hit) { suspect = true; via.push({ rule: profile.rules.find(r => mapped.includes(r.cls)), basis: 'classSuspect', code }); }
        }
      }
    }
    const assessed = node.curated || inferred || via.some(v => v.basis === 'group');
    return { session: 'J3', relation: level, ruleIds, via, inferred, assessed, suspect: suspect && level === 'none', layers };
  }

  // 위험 분류 가드(시연 확장): 이 프로토콜에서 이미 평가된(큐레이션) 성분이 속한 약효분류 = 관측으로 만든 위험 분류.
  // 그 분류에 속한 '미평가' 등록부 성분은 통과시키지 않고 검토로 보낸다.
  function riskClasses(kb, profile, o) {
    const key = o.guardMode + '|' + (o.guardFrac || 0.5);
    if (profile._risk && profile._riskKb === kb && profile._riskKey === key) return profile._risk;
    const perp = new Map(), all = new Map();
    for (const nd of kb.nodes) if (nd.curated && nd.classNos && nd.classNos.length) {
      const hit = J3(nd, profile, Object.assign({}, o, { classNoPolicy: false })).relation !== 'none';
      const cl = o.guardMode === 'any' ? nd.classNos : (nd.memberCls || []);
      cl.forEach(c => { all.set(c, (all.get(c) || 0) + 1); if (hit) perp.set(c, (perp.get(c) || 0) + 1); });
    }
    const set = new Set();
    for (const [c, k] of perp) {
      if (o.guardMode === 'any') set.add(c);
      else if (k / all.get(c) >= (o.guardFrac || 0.5)) set.add(c);          // 그 분류의 평가된 성분 중 절반 이상이 이 프로토콜에서 문제일 때만 '위험 분류'
    }
    profile._risk = set; profile._riskKb = kb; profile._riskKey = key; return set;
  }

  // 한 줄에 여러 약이 쉼표로 이어진 경우 분리 (용량 조각은 앞 약에 붙인다)
  function splitLine(line) {
    const segs = line.split(/[,;]/).map(x => x.trim()).filter(Boolean);
    if (segs.length < 2) return [line];
    const out = [];
    for (const g of segs) { if (/^[\d(]/.test(g) || !/[A-Za-z가-힣]{2}/.test(g)) { if (out.length) out[out.length - 1] += ' ' + g; else out.push(g); } else out.push(g); }
    return out;
  }
  function routeOf(kb, line, j1) {
    if (SYS_RE.test(line)) return 'systemic';
    if (LOCAL_RE.test(line)) return 'local';
    if (j1 && j1.kind === 'product' && kb.reg && kb.reg.pex[j1.matched] && /^\[(13\d|26\d)\]/.test(kb.reg.pex[j1.matched][3] || '')) return 'local';
    return 'unknown';
  }
  function resolve(kb, mention, o) {
    const m = /^([^()]+)\(([^()]+)\)\s*$/.exec(mention.trim());
    if (!m) return J1(kb, mention, o);
    const whole = J1(kb, mention, o), a = J1(kb, m[1], o), b = J1(kb, m[2], o);
    const ok = x => x.choice && !x.review;
    const same = (x, y) => (x.choices || []).map(n => n.id).sort().join('+') === (y.choices || []).map(n => n.id).sort().join('+');
    if (ok(a) && ok(b) && !same(a, b)) { a.review = true; a.method = 'paren-mismatch'; a.note = `괄호 밖(${m[1]})과 안(${m[2]})이 서로 다른 성분으로 인식됨`; a.candidates = [{ node: a.choice, score: null }, { node: b.choice, score: null }]; return a; }
    if (ok(a)) return a;
    if (ok(b)) { b.note = (b.note ? b.note + ' · ' : '') + '괄호 안 이름으로 인식'; return b; }
    return ok(whole) ? whole : a;
  }

  // ════════════════════════════════════════════════════════════════════
  //  전체 목록 분석 (J4)
  // ════════════════════════════════════════════════════════════════════
  function analyze(kb, text, profile, optIn) {
    const o = Object.assign({}, DEFAULTS, optIn || {});
    if (kb.reg && !kb._labeled) {                       // 약효분류 코드 → 라벨 (노드별 1회)
      kb.nodes.forEach(n => { n.classNosLabels = (n.classNos || []).map(i => kb.reg.classNos[i]); n.memberLabels = (n.memberCls || []).map(i => kb.reg.classNos[i]); }); kb._labeled = true;
    }
    const items = [];
    let lines = text.split('\n');
    if (o.splitLines) lines = lines.flatMap(splitLine);
    for (const line of lines) {
      const mention = extractMention(line);
      if (!mention) continue;
      const j1 = o.splitLines ? resolve(kb, mention, o) : J1(kb, mention, o);
      const it = { line, mention, j1, ings: [], rels: [], action: null, reason: null, rel: 'none', unassessed: false, inferred: false, route: 'unknown', suppressed: false };
      if (j1.choice && !j1.review) {
        for (const nd of (j1.choices || [j1.choice])) {
          const j3 = J3(nd, profile, o);
          it.ings.push(nd); it.rels.push(j3);
          if (RANK[j3.relation] > RANK[it.rel]) it.rel = j3.relation;
          if (j3.inferred) it.inferred = true;
        }
        if (o.routeAware) it.route = routeOf(kb, line, j1);
        const anyUnassessed = it.rels.some(r => !r.assessed);
        if (it.rel !== 'none') {
          if (it.route === 'local') { it.action = 'review'; it.reason = 'route-local'; it.suppressed = true; }   // 국소 제형: 전신 규칙으로 자동 FAIL 시키지 않되 통과도 시키지 않는다
          else it.action = it.rel;
        } else if (it.rels.some(r => r.suspect)) { it.action = 'review'; it.reason = 'class-suspect'; it.unassessed = true; }
        else if (anyUnassessed) {
          it.unassessed = true;
          if (o.unassessedPolicy === 'review') { it.action = 'review'; it.reason = 'unassessed'; }
          else if (o.unassessedPolicy === 'guarded') {
            const risk = riskClasses(kb, profile, o);
            const hit = it.ings.some((nd, k) => !it.rels[k].assessed && ((o.guardMode === 'any' ? nd.classNos : nd.memberCls) || []).some(c => risk.has(c)));
            if (hit) { it.action = 'review'; it.reason = 'unassessed-risk-class'; it.riskClass = true; } else it.action = 'cleared';
          } else it.action = 'cleared';
        } else it.action = 'cleared';
      } else {
        it.action = 'review';
        it.reason = !j1.choice && j1.method !== 'prefix-ambiguous' && j1.method !== 'bridge-ambiguous' && j1.method !== 'exact:product-ambiguous' ? 'unrecognized'
          : (j1.method === 'prefix' ? 'low-confidence-prefix' : j1.method === 'fuzzy' ? 'low-confidence-fuzzy' : 'ambiguous');
      }
      items.push(it);
    }
    const findings = new Map();
    for (const it of items) if (!it.suppressed) it.ings.forEach((nd, k) => {
      const rel = it.rels[k];
      if (rel.relation === 'none') return;
      const f = findings.get(nd.id) || { node: nd, level: rel.relation, ruleIds: rel.ruleIds, via: rel.via, mentions: 0, inferred: rel.inferred, layers: rel.layers };
      f.mentions++; findings.set(nd.id, f);
    });
    const counts = new Map();
    for (const it of items) for (const nd of it.ings) counts.set(nd.id, (counts.get(nd.id) || 0) + 1);
    const duplicates = [...counts.entries()].filter(([, n]) => n > 1).map(([id]) => id);
    const reviewItems = items.filter(it => it.action === 'review');
    const hasP = [...findings.values()].some(f => f.level === 'prohibited');
    const hasC = [...findings.values()].some(f => f.level === 'caution');
    const verdict = hasP ? 'FAIL' : reviewItems.length ? 'REVIEW' : hasC ? 'CONDITIONAL' : 'PASS';
    return { verdict, items, findings: [...findings.values()], reviewItems, duplicates };
  }

  // 트라이얼 규칙 생성: 효소 칩 → 프로파일 규칙
  const ENZYME = { 'CYP3A4': 'CYP3A', 'CYP3A': 'CYP3A', 'CYP2D6': 'CYP2D6', 'CYP2C9': 'CYP2C9', 'CYP1A2': 'CYP1A2', 'CYP2C19': 'CYP2C19', 'CYP2C8': 'CYP2C8', 'CYP2B6': 'CYP2B6', 'P-gp': 'P-gp' };
  // 수송체 칩(v2.3): FDA 예시표는 수송체 억제제에 강도 등급을 주지 않으므로 '수록(listed)' 여부로만 판정하고 기본 등급은 주의로 둔다
  const TRANSPORTER_CHIPS = { 'BCRP inhibitor': ['BCRP'], 'OATP1B1/1B3 inhibitor': ['OATP1B1', 'OATP1B3'], 'OAT1/OAT3 inhibitor': ['OAT1', 'OAT3'], 'OCT2/MATE inhibitor': ['OCT2', 'MATE1', 'MATE2-K'] };
  function enzymeOfChip(chip) { const k = Object.keys(ENZYME).find(x => chip.startsWith(x)); return k ? ENZYME[k] : null; }
  function buildProfile(trial, kb) {
    const rules = [];
    const enz = [...new Set((trial.cyps || []).map(enzymeOfChip).filter(Boolean))];
    for (const e of enz) {
      rules.push({ id: `${e}-inh-strong`, level: 'prohibited', mech: { e, r: 'inhibitor', s: 'strong' } });
      rules.push({ id: `${e}-ind-strong`, level: 'prohibited', mech: { e, r: 'inducer', s: 'strong' } });
      rules.push({ id: `${e}-inh-mod`, level: 'caution', mech: { e, r: 'inhibitor', s: 'moderate' } });
      rules.push({ id: `${e}-ind-mod`, level: 'caution', mech: { e, r: 'inducer', s: 'moderate' } });
    }
    for (const chip of (trial.cyps || [])) for (const e of (TRANSPORTER_CHIPS[chip] || [])) rules.push({ id: `${e}-inh-listed`, level: 'caution', mech: { e, r: 'inhibitor', s: 'listed' } });
    (trial.classRules || []).forEach((c, i) => rules.push({ id: `${trial.code}-CLS${i + 1}`, level: c.level || 'prohibited', cls: c.cls }));
    (trial.groupRules || []).forEach((g, i) => rules.push({ id: `${trial.code}-GRP-${g.group}`, level: g.level === 'contraindicated' ? 'prohibited' : (g.level || 'caution'), group: g.group }));
    (trial.protocolRules || []).forEach((p, i) => rules.push({ id: `${trial.code}-ING${i + 1}`, level: p.level === 'contraindicated' ? 'prohibited' : p.level, ing: p.name }));
    (trial.customDrugs || []).forEach((p, i) => {
      const e = kb && kb.exact.get(compact(p.name));
      rules.push({ id: `${trial.code}-USR${i + 1}`, level: p.level === 'contraindicated' ? 'prohibited' : p.level === 'caution' ? 'caution' : 'caution', ing: e ? e.node.id : compact(p.name) });
    });
    return { id: trial.code, name: trial.drug, rules };
  }

  // 2차: DUR 참고 레이어 — 환자가 복용 중인 약들끼리의 관계와 환자 조건별 주의. 판정(verdict)을 바꾸지 않는다.
  function stage2(kb, R, patient, pairs) {
    patient = patient || {};
    const nodes = []; for (const it of R.items) if (it.j1.choice && !it.j1.review) for (const nd of it.ings) if (!nodes.includes(nd)) nodes.push(nd);
    const byCls = new Map();
    for (const nd of nodes) { const c = (nd.memberLabels || [])[0]; if (!c) continue; if (!byCls.has(c)) byCls.set(c, []); byCls.get(c).push(nd); }
    const sameClass = [...byCls.entries()].filter(([, v]) => v.length > 1).map(([code, v]) => ({ code, nodes: v }));
    const types = kb.reg ? kb.reg.durTypes : [];
    const flags = [];
    for (const nd of nodes) for (const [i, k] of (nd.dur || [])) {
      const t = types[i];
      const show = t === '임부금기' ? !!patient.pregnant : t === '노인주의' ? (patient.age != null && patient.age >= 65) : t === '특정연령대금기' ? (patient.age != null && patient.age < 19) : true;
      if (show && nd.np && k / nd.np >= 0.25) flags.push({ node: nd, type: t, count: k, np: nd.np, patientSpecific: t === '임부금기' || t === '노인주의' || t === '특정연령대금기' });
    }
    const hits = [];
    if (pairs && pairs.size) for (let i = 0; i < nodes.length; i++) for (let j = i + 1; j < nodes.length; j++) {
      const p = pairs.get(nodes[i].id + '|' + nodes[j].id) || pairs.get(nodes[j].id + '|' + nodes[i].id);
      if (p) hits.push({ a: nodes[i], b: nodes[j], reason: p });
    }
    return { nodes, sameClass, flags, pairHits: hits, pairsLoaded: pairs ? pairs.size : 0 };
  }

  function durSummary(kb, node) {
    if (!kb.reg) return null;
    const types = kb.reg.durTypes;
    return { np: node.np, flags: (node.dur || []).map(([i, k]) => ({ type: types[i], count: k })), classNos: (node.classNos || []).map(i => kb.reg.classNos[i]), ex: node.ex };
  }

  return { buildKB, J1, J3, analyze, stage2, GROUPS, TRANSPORTER_CHIPS, extractMention, buildProfile, durSummary, compact, isHangul, normIng, productStem, dl, DEFAULTS, RANK, CLASSNO_TO_PROTOCOL };
});
