"""인용문에서 값을 읽는 규칙. 규칙 방식 추출과 LLM 인용 확인이 같은 코드를 쓴다.

LLM이 적어 준 숫자를 그대로 믿지 않고, 원문 조각에서 여기 있는 코드로 다시 읽는다.
"""
from __future__ import annotations

import re
import unicodedata
from collections.abc import Callable
from dataclasses import dataclass
from decimal import Decimal
from typing import Any

from trial_matching.rag.document import Section

H, I, E = Section.HEADER, Section.INCLUSION, Section.EXCLUSION


@dataclass(frozen=True)
class LabThreshold:
    code: str
    raw_value: Decimal
    raw_unit: str
    value: Decimal                       # 내부 단위로 바꾼 값
    unit: str
    conditions: tuple[tuple[str, Decimal], ...] = ()     # (조건, 내부 단위 값). 예: 간전이가 있는 경우 5


@dataclass(frozen=True)
class Reading:
    value: Any = None
    problem: str | None = None           # 값이 있어도 사람이 확인해야 하는 이유


# ASCII: "PPI는"처럼 영문 뒤에 조사가 붙어도 \b가 단어 끝으로 인식한다
_FLAGS = re.IGNORECASE | re.ASCII
MENTIONED = Reading(problem="언급은 있으나 값을 읽지 못함")     # "기재 없음"으로 처리하면 안 되는 경우


def clean(text: str) -> str:
    text = re.sub(r"(?<=10)([³⁹⁴⁶])", lambda m: "^" + unicodedata.normalize("NFKC", m[1]), text)
    return re.sub(r"\s+", " ", unicodedata.normalize("NFKC", text).replace("µ", "μ")).strip()


# ---------- 검사수치 ----------

@dataclass(frozen=True)
class _Lab:
    at_least: bool
    unit: str
    label: str
    factors: dict[str, str]


_COUNT = {"/ul": "0.001", "/mm3": "0.001", "x10^9/l": "1", "x10^3/ul": "1", "x10^3/mm3": "1", "k/ul": "1"}
_ULN = {"xuln": "1", "배uln": "1"}
_LABS = {
    "anc": _Lab(True, "×10³/μL", r"ANC|절대\s?호중구\s?수?|호중구(?:\s?수)?|(?:absolute )?neutrophil(?:s| count)?", _COUNT),
    "plt": _Lab(True, "×10³/μL", r"혈소판(?:\s?수)?|platelets?(?: count)?|PLT", _COUNT),
    "hb": _Lab(True, "g/dL", r"헤모글로빈|혈색소|h(?:a)?emoglobin|Hb|Hgb", {"g/dl": "1", "g/l": "0.1"}),
    "ast": _Lab(False, "×ULN", r"(?:AST|ALT)(?:\s*(?:/|및|과|와|and|,|·)\s*(?:AST|ALT))?", _ULN),
    "bili": _Lab(False, "×ULN", r"(?:총\s?|total )?(?:빌리루빈|bilirubin)", _ULN),
    "crcl": _Lab(True, "mL/min", r"크레아티닌\s?청소율|creatinine clearance|CrCl|(?-i:eGFR)|사구체\s?여과율", {"ml/min": "1"}),
    "lvef": _Lab(True, "%", r"LVEF|좌심실\s?박출률|left ventricular ejection fraction", {"%": "1"}),
    "qtc": _Lab(False, "ms", r"QTc[FB]?", {"ms": "1", "msec": "1"}),
}
_NUM = r"\d[\d,]*(?:\.\d+)?"
_UNIT = (r"(?:x|×|\*)\s?10\s?\^?\s?[39]\s?/\s?(?:μ?L|uL|mm\s?\^?3)|K/[μu]L|/\s?(?:μL|uL|mm\s?\^?3)|g/dL|g/L|mg/dL|"
         r"mL/min(?:/1\.73\s?m\s?\^?2)?|(?:x|×|\*)?\s?ULN|msec|ms|%|배|U/L|IU/L")
_SYMBOL = {"≥": ">=", "≧": ">=", ">=": ">=", "≤": "<=", "≦": "<=", "<=": "<=", ">": ">", "<": "<",
           "이상": ">=", "이하": "<=", "초과": ">", "미만": "<", "at least": ">="}
_BEFORE = rf"(?P<op>>=|<=|[≥≤≧≦<>]|at least)\s?(?P<num>{_NUM})\s?(?P<unit>{_UNIT})?"
_AFTER = rf"(?P<num2>{_NUM})\s?(?P<unit2>{_UNIT})?\s?(?:을|를)?\s?(?P<op2>이상|이하|초과|미만)"
_ULN_WORDS = rf"정상\s?상한치?의\s?(?P<num3>{_NUM})\s?배\s?(?:를|을)?\s?(?P<op3>이상|이하|초과|미만)"
_THRESHOLD = re.compile(rf"(?:{_BEFORE}|{_AFTER}|{_ULN_WORDS})", _FLAGS)
_CONDITION = re.compile(r"간\s?전이|liver metasta|길버트|gilbert|경우|(?<![가-힣])시(?![가-힣])|\bif\b|patients with", _FLAGS)
_SUBGROUP = re.compile(r"간\s?전이|liver metasta|길버트|gilbert|환자에서|환자의 경우|patients with|남성|여성|\b(?:fe)?male", _FLAGS)
_ANY_LAB = re.compile("|".join(f"(?<![A-Za-z])(?:{lab.label})(?![A-Za-z])" for lab in _LABS.values()), _FLAGS)


def _threshold(match: re.Match) -> tuple[str, Decimal, str]:
    g = match.groupdict()
    op, num = g["op"] or g["op2"] or g["op3"], g["num"] or g["num2"] or g["num3"]
    unit = "배uln" if g["num3"] else (g["unit"] or g["unit2"] or "")
    return _SYMBOL[op.lower()], Decimal(num.replace(",", "")), unit


def _unit_key(unit: str) -> str:
    key = re.sub(r"\s", "", unit.lower()).replace("×", "x").replace("*", "x").replace("μ", "u")
    key = re.sub(r"10\^?([39])", r"10^\1", key).replace("mm^3", "mm3")
    return "xuln" if key == "uln" else key


def _read_lab(code: str, text: str, section: Section) -> Reading | None:
    lab = _LABS[code]
    label = re.search(rf"(?<![A-Za-z])(?:{lab.label})(?![A-Za-z])", text, _FLAGS)
    if not label:
        return None
    # 다음 검사 이름이 나오기 전까지만 이 검사의 기준으로 본다
    rest = text[label.end():]
    other = next((m for m in _ANY_LAB.finditer(rest) if _THRESHOLD.search(rest[:m.start()])), None)
    rest = rest[:other.start()] if other else rest
    first = _THRESHOLD.search(rest)
    if not first:
        return MENTIONED
    op, raw, unit = _threshold(first)
    name, between = label[0], rest[:first.start()]
    if code == "crcl" and ("1.73" in unit or _has(r"(?-i:eGFR)|사구체\s?여과율", name + between)):
        return Reading(problem="eGFR 또는 체표면적 보정 기준은 CrCl로 바꿔 쓰지 않음")
    if code == "bili" and re.search(r"(?:직접|간접|포합|direct|conjugated)\s?$", text[:label.start()], _FLAGS):
        return Reading(problem="총 빌리루빈 기준이 아님")
    if _SUBGROUP.search(re.split(r"[,;)]", text[:label.start()])[-1] + between):
        return Reading(problem=f"{name} 기준이 일부 환자에게만 적용되는 것으로 보임")
    if name.lower() == "qtcb":
        return Reading(problem="QTcB 기준은 QTcF로 바꿔 쓰지 않음")
    if not unit:
        return Reading(problem=f"{name} 기준에 단위가 없음")
    factor = lab.factors.get(_unit_key(unit))
    if factor is None:
        return Reading(problem=f"{name} 단위 '{unit}'를 {lab.unit}로 바꿀 수 없음")
    expected = {(True, I): (">=", ">"), (True, E): ("<", "<="),
                (False, I): ("<=", "<"), (False, E): (">", ">=")}[lab.at_least, section]
    if op not in expected:
        return Reading(problem=f"{name} 기준의 방향이 {section.value}과 맞지 않음")

    conditions, problem = [], None
    if op != expected[0]:
        problem = "경계값 포함 여부가 판정 엔진과 다름"
    position = first.end()
    for extra in _THRESHOLD.finditer(rest, first.end()):
        before, after = rest[position:extra.start()], re.split(r"[,)]", rest[extra.end():])[0]
        position = extra.end()
        condition = next((c for c in (before, after) if _CONDITION.search(c)), None)
        _, extra_raw, extra_unit = _threshold(extra)
        extra_factor = lab.factors.get(_unit_key(extra_unit or unit))
        if condition is None or extra_factor is None:
            problem = f"{name} 기준이 여러 개인데 조건을 읽지 못함"
            continue
        conditions.append((condition.strip(" (),;:단"), extra_raw * Decimal(extra_factor)))
    if code == "ast":                    # AST와 ALT를 따로 적었는데 값이 다른 경우
        following = text[label.end():][len(rest):]
        second = _THRESHOLD.search(following) if re.match(r"AST|ALT", following, _FLAGS) else None
        if second and _threshold(second)[1] != raw:
            return Reading(problem="AST와 ALT의 기준이 다름")
    if problem and "조건을 읽지 못함" in problem:
        return Reading(problem=problem)
    if conditions:
        problem = problem or "조건이 붙은 기준이 있음"
    if name.lower() == "qtc":
        problem = "QTc 보정 방법(QTcF)이 적혀 있지 않음"
    value = (raw * Decimal(factor)).normalize()
    return Reading(LabThreshold(code, raw, unit, value, lab.unit, tuple(conditions)), problem)


# ---------- 그 밖의 항목 ----------

_CANCERS = (
    ("비소세포폐암", r"비소세포\s?폐암|NSCLC|non-small[- ]cell lung"),
    ("소세포폐암", r"(?<!비)소세포\s?폐암|(?<!non-)small[- ]cell lung"),
    ("폐암", r"(?<!세포)(?<!세포 )폐암|lung cancer"), ("위암", r"위암|gastric (?:cancer|adenocarcinoma)"),
    ("대장암", r"대장암|결장암|직장암|colorectal"), ("유방암", r"유방암|breast cancer"), ("췌장암", r"췌장암|pancreatic"),
    ("간암", r"간세포암|간암|hepatocellular"), ("담관암", r"담관암|담도암|cholangiocarcinoma|biliary"),
    ("난소암", r"난소암|ovarian"), ("흑색종", r"흑색종|melanoma"), ("방광암", r"방광암|요로상피암|urothelial|bladder cancer"),
    ("두경부암", r"두경부암|head and neck"), ("식도암", r"식도암|esophageal cancer"), ("전립선암", r"전립선암|prostate cancer"),
    ("신장암", r"신장암|신세포암|renal cell"), ("갑상선암", r"갑상선암|thyroid cancer"),
    ("미만성거대B세포림프종", r"미만성\s?거대\s?B\s?세포\s?림프종|DLBCL|diffuse large b-cell"),
    ("급성골수성백혈병", r"급성\s?골수성\s?백혈병|\bAML\b|acute myeloid"), ("다발골수종", r"다발\s?골수종|multiple myeloma"),
)
_MARKERS = (
    (r"\b(KRAS|NRAS|BRAF|EGFR)\s?([A-Z]\d{2,4}[A-Z]?)\b", r"\1 \2"),
    (r"\bEGFR\s?ex(?:on)?\s?(19\s?del|20\s?ins)\w*", r"EGFR ex\1"),
    (r"PD-L1\s?CPS\s?(?:≥|>=)?\s?(\d+)(?:\s?이상)?", r"PD-L1 CPS≥\1"),
    (r"PD-L1\s?TPS\s?(?:≥|>=)?\s?(\d+)\s?%?(?:\s?이상)?", r"PD-L1 TPS≥\1"),
    (r"HER2[- ]?(?:low|저발현)", "HER2-low"), (r"HER2[- ]?(?:음성|negative)", "HER2-"),
    (r"HER2[- ]?(?:양성|positive)", "HER2+"),
    (r"\b(CD19|CD20|BCMA|GPC3|ALK|ROS1|HRD)[- ]?(?:양성|positive)", r"\1+"),
    (r"\b(ALK|ROS1|RET|NTRK|FGFR2|FGFR3)[- ]?(?:융합|fusion)", r"\1 융합"),
    (r"\b(BRCA1|BRCA2|IDH1|FLT3|PIK3CA)\b", r"\1"), (r"\bMSI-H\b|\bdMMR\b", "MSI-H/dMMR"),
    (r"\bRAS\s?(?:야생형|wild[- ]?type)", "RAS 야생형"), (r"CLDN18\.2[- ]?(?:양성|positive)", "CLDN18.2+"),
)
_MARKER_NAMES = r"\b(?:HER2|PD-L1|(?-i:EGFR)|ALK|ROS1|RET|NTRK|KRAS|NRAS|BRAF|FGFR\d?|MSI|MMR|CLDN18)\b|바이오마커|biomarker"
_PER = r"(\d+)\s?(?:가지|회|차례|개|차)"

Reader = Callable[[str, Section], "Reading | None"]


def _has(pattern: str, text: str) -> bool:
    return re.search(pattern, text, _FLAGS) is not None


def _find(pattern: str, fmt: Callable[[re.Match], Any] = lambda m: m[1]) -> Reader:
    compiled = re.compile(pattern, _FLAGS)

    def read(text: str, section: Section) -> Reading | None:
        match = compiled.search(text)
        return Reading(fmt(match)) if match else None
    return read


def _negated(pattern: str, text: str) -> bool:
    return _has(rf"(?:{pattern})[^,.;]{{0,8}}(?:아닌|아니|없는|없어야|제외|이외)|"
                rf"\b(?:not|without|no|other than|excluding|except)\s(?:[\w-]+\s){{0,2}}(?:{pattern})", text)


def _phase(text: str, section: Section) -> Reading | None:
    m = re.search(r"제?\s?(\d[ab]?(?:/\d[ab]?)?)\s?상(?!\s?한)|Phase\s?(\d[ab]?(?:/\d[ab]?)?|I{1,3}V?(?:/I{1,3})?)\b",
                  text, _FLAGS)
    if not m:
        return None
    roman = {"I": "1", "II": "2", "III": "3", "IV": "4"}
    return Reading("/".join(roman.get(p.upper(), p.lower()) for p in (m[1] or m[2]).split("/")) + "상")


def _cancer(text: str, section: Section) -> Reading | None:
    found = [name for name, p in _CANCERS if _has(p, text)]
    if "비소세포폐암" in found or "소세포폐암" in found:
        found = [f for f in found if f != "폐암"]
    if not found:
        return MENTIONED if _has(r"암종|고형암|solid tumou?r|carcinoma|lymphoma|림프종|백혈병|육종", text) else None
    if any(_negated(p, text) for name, p in _CANCERS if name in found):
        return Reading(problem="암종을 부정하는 표현이 있음")
    return Reading("/".join(found), "위식도 접합부암이 함께 적혀 있음" if _has(r"접합부|junction", text) else None)


def _biomarker(text: str, section: Section) -> Reading | None:
    found = list(dict.fromkeys(m.expand(fmt) for p, fmt in _MARKERS for m in re.finditer(p, text, _FLAGS)))
    if not found:
        return MENTIONED if _has(_MARKER_NAMES, text) else None
    if any(_negated(p, text) for p, _ in _MARKERS):
        return Reading(problem="바이오마커를 부정하는 표현이 있음")
    either = len(found) == 1 or (_has(r"또는|\bor\b|/", text) and not _has(r"이며|이고|\band\b", text))
    return Reading(tuple(found), None if either else "바이오마커 조건이 여러 개임 (모두 만족해야 하는지 확인)")


def _line(text: str, section: Section) -> Reading | None:
    if _has(r"유지\s?요법|maintenance", text):
        return Reading("유지")
    if _has(r"재발\S*\s?(?:또는|이거나|/|및)\s?불응|relapsed\s?(?:or|/|and)\s?refractory", text):
        return Reading("재발/불응")
    if _has(r"치료를?\s?(?:한 번도\s?)?받(?:은 적이 없|지 않)|previously untreated|treatment[- ]na[iï]ve|"
            r"no prior (?:systemic|line|chemo|anti)", text):
        return Reading("1차")
    m = re.search(rf"{_PER}\s?이상의?.{{0,25}}(?:치료|요법)|(?:치료|요법)\S*\s?{_PER}\s?이상|"
                  r"at least (\d+) prior (?:line|systemic|chemo)", text, _FLAGS)
    if m:
        return Reading(f"{int(m[1] or m[2] or m[3]) + 1}차 이상")
    return MENTIONED if _has(r"\d차\s?(?:치료|요법)|이전\s?(?:전신\s?)?(?:치료|요법)|prior (?:line|systemic|therap)", text) else None


def _age(pattern: str, unclear: str) -> Reader:
    compiled = re.compile(pattern, _FLAGS)

    def read(text: str, section: Section) -> Reading | None:
        m = compiled.search(text)
        if m:
            return Reading(int(next(g for g in m.groups() if g)))
        return MENTIONED if _has(unclear, text) else None
    return read


_AGE_MIN = (r"(\d{2})\s?세\s?(?:이상|부터)|\bage[sd]?\s?(?:≥|>=)\s?(\d{2})|(\d{2}) years (?:of age )?(?:or|and) older|"
            r"(\d{2})\s?[-–~]\s?\d{2}\s?세")
_AGE_MAX = r"(\d{2})\s?세\s?(?:이하|까지)|\bage[sd]?\s?(?:≤|<=)\s?(\d{2})|\d{2}\s?[-–~]\s?(\d{2})\s?세"


def _ecog(text: str, section: Section) -> Reading | None:
    label = re.search(r"ECOG|수행\s?능력", text, _FLAGS)
    if not label:
        return None
    rest = text[label.end():]
    listed = re.search(r"(?<![\d.])([0-4])((?:\s?(?:[-–~,/]|또는|or|to|and)\s?[0-4](?![\d.]))+)", rest, _FLAGS)
    if listed:
        return Reading(max(int(d) for d in re.findall(r"\d", listed[0])))
    m = re.search(r"(?:≤|<=)\s?([0-4])|([0-4])\s?점?\s?이하", rest)
    return Reading(int(m[1] or m[2])) if m else MENTIONED


def _washout(text: str, section: Section) -> Reading | None:
    if _has(r"스테로이드|steroid|백신|vaccine|수술|surgery|방사선|radiation", text):
        return None
    m = re.search(r"(\d+)\s?(주|일|개월)\s?이내|within (\d+) (weeks?|days?|months?)", text, _FLAGS)
    if not _has(r"항암|화학요법|anti-?cancer|chemotherapy|systemic therapy", text):
        return None
    if not m:
        return MENTIONED if _has(r"\d+\s?(?:주|일|개월)|\d+ (?:week|day|month)|반감기|half-li", text) else None
    number, unit = int(m[1] or m[3]), (m[2] or m[4]).lower()
    if unit[0] in "주w":
        weeks = number
    elif unit[0] in "일d" and number % 7 == 0:
        weeks = number // 7
    else:
        return Reading(problem=f"휴약 기간 '{m[0]}'을 주 단위로 바꿀 수 없음")
    return Reading(weeks, "반감기 조건이 함께 있음" if _has(r"반감기|half-li", text) else None)


def _immune(text: str, section: Section) -> Reading | None:
    found = [name for name, p in (("자가면역", r"자가\s?면역|autoimmune"), ("이식", r"이식|transplant")) if _has(p, text)]
    if not found:
        return None
    return Reading(tuple(found), "예외 조건이 있음" if _has(r"제외|단,|다만|허용|except|unless|allowed", text) else None)


def _brain(text: str, section: Section) -> Reading | None:
    if not _has(r"뇌\s?전이|중추\s?신경계|brain metast|CNS (?:metast|involve)", text):
        return None
    if _has(r"(?:안정|stable).*(?:허용|가능|allowed|permitted|eligible)", text):
        return Reading("treated")
    vague = _has(r"조절되지|치료받지|증상|untreated|symptomatic|uncontrolled", text)
    return Reading("none", "치료 후 안정된 뇌전이를 허용하는지 적혀 있지 않음" if vague else None)


def _measurable(text: str, section: Section) -> Reading | None:
    if not _has(r"측정\s?가능|measurable", text):
        return None
    return Reading(not _has(r"평가\s?가능|evaluable", text))     # 평가 가능 병변도 되면 측정 병변이 필수가 아님


@dataclass(frozen=True)
class Field:
    name: str
    sections: tuple[Section, ...]
    read: Reader
    query: str                           # 검색어
    multiple: bool = False               # 여러 조각의 값을 합치는 항목


def _lab_reader(code: str) -> Reader:
    return lambda text, section: _read_lab(code, text, section)


FIELDS: dict[str, Field] = {f.name: f for f in (
    Field("irbNo", (H,), _find(r"(?:과제번호|IRB No\.?)\s?:\s?([\w-]+)"), "IRB 과제번호 IRB No"),
    Field("protocolNo", (H,), _find(r"(?:계획서 번호|Protocol (?:Number|No\.?))\s?:\s?([\w-]+)"), "계획서 번호 Protocol Number"),
    Field("version", (H,), _find(r"Version (\d+(?:\.\d+)*)"), "계획서 버전 Version"),
    Field("phase", (H,), _phase, "임상시험 단계 제2상 Phase"),
    Field("target", (H,), _find(r"본원\s?(\d+)\s?명|\bsite\s?:\s?(\d+)", lambda m: int(m[1] or m[2])),
          "본원 대상자 수 Target Enrollment site"),
    Field("cancer", (I,), _cancer, "확진된 암 조직학적 전이성 histologically confirmed metastatic cancer"),
    Field("biomarker", (I,), _biomarker, "변이 양성 융합 발현 바이오마커 mutation positive HER2 PD-L1 KRAS EGFR"),
    Field("line", (I,), _line, "이전 전신 치료 후 진행 재발 불응 prior line systemic therapy untreated"),
    Field("ageMin", (I,), _age(_AGE_MIN, r"\d{2}\s?세\s?초과|\bage[sd]?\s?>\s?\d{2}"), "만 나이 세 이상 age years older"),
    Field("ageMax", (I,), _age(_AGE_MAX, r"\d{2}\s?세\s?미만|\bage[sd]?\s?<\s?\d{2}|younger than"), "나이 세 이하 age years"),
    Field("ecog", (I,), _ecog, "ECOG 수행능력 performance status"),
    Field("washout", (E,), _washout, "첫 투여 전 이내 전신 항암치료 anticancer therapy within weeks before first dose"),
    Field("immune", (E,), _immune, "자가면역질환 이식 autoimmune transplant", multiple=True),
    Field("brain", (E,), _brain, "뇌전이 중추신경계 brain metastases CNS"),
    Field("measurable", (I,), _measurable, "측정 가능 병변 RECIST measurable disease"),
    Field("tissue", (I,), _find(r"(?:보관|종양)\s?.{0,6}조직.{0,10}(?:제공|검체)|archival .{0,10}tissue", lambda m: True),
          "보관 종양 조직 검체 archival tissue"),
    *(Field(f"lab.{code}", (I, E), _lab_reader(code), query) for code, query in (
        ("anc", "ANC 절대호중구수 neutrophil"), ("plt", "혈소판 platelet platelets PLT"), ("hb", "헤모글로빈 혈색소 hemoglobin Hb Hgb"),
        ("ast", "AST ALT 간기능"), ("bili", "총 빌리루빈 bilirubin"), ("crcl", "크레아티닌 청소율 creatinine clearance CrCl eGFR"),
        ("lvef", "LVEF 좌심실 박출률"), ("qtc", "QTcF QTcB QTc 심전도"))),
)}


# ---------- 병용금지 ----------

_RULE_WORDS = (
    ("S3I", r"(?:강력한|strong).*CYP3A.*(?:억제|inhibit)"), ("S3D", r"(?:강력한|strong).*CYP3A.*(?:유도|induc)"),
    ("M3I", r"(?:중등도|moderate).*CYP3A.*(?:억제|inhibit)"), ("M3D", r"(?:중등도|moderate).*CYP3A.*(?:유도|induc)"),
    ("PPI", r"양성자\s?펌프|\bPPI\b|proton pump"), ("H2", r"H2\s?(?:수용체|차단|receptor|blocker)"),
    ("QT", r"QT\S*\s?(?:간격\s?)?연장|QT.prolong"), ("PGP", r"P-gp"), ("COAG", r"항응고제|anticoagulant"),
)


@dataclass(frozen=True)
class MedicationRule:
    text: str
    level: str | None                    # prohibited, caution
    rules: tuple[str, ...]               # 금기 규칙 코드 (A5)
    problem: str | None


def read_medication_rules(text: str) -> list[MedicationRule]:
    if _has(r"\d+(?:\.\d+)*\s?절|section \d", text) and _has(r"참조|참고|refer|see", text):
        return [MedicationRule(text, None, (), "원문 추가 필요: 다른 절을 참조함")]
    out = []
    for clause in re.split(r",\s(?=\S+.*(?:금지|주의|prohibit|caution))", text):
        level = ("caution" if _has(r"주의|caution", clause)
                 else "prohibited" if _has(r"금지|금기|사용할 수 없|prohibit|not (?:allowed|permitted)", clause) else None)
        rules = tuple(code for code, p in _RULE_WORDS if _has(p, clause))
        both = all(_has(p, clause) for p in (r"강력|strong", r"중등도|moderate", r"억제|inhibit", r"유도|induc"))
        problem = ("부정하는 표현이 있음" if _has(r"금지(?:하지|되지|는 아)|금기(?:는|가) 아|not (?:be )?prohibited", clause)
                   else "강도와 억제·유도의 짝이 분명하지 않음" if both
                   else "예외 조건이 있음" if _has(r"외\s?금지|제외|except|unless|용량", clause)
                   else None if level and rules else "금기 규칙으로 옮길 수 없음")
        out.append(MedicationRule(clause.strip(), level, rules, problem))
    return out
