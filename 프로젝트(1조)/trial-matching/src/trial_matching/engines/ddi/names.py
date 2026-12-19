"""J1 이름 인식: 처방 문구에서 약 이름을 뽑아 성분으로 확정한다 (03_판정기준.md 3-2절).

확정하지 못하면 추측하지 않고 이유와 후보를 남긴다. 5단계 '음차 다리'는 아직 구현하지 않았으며,
그 대상(지식베이스에 없는 영문명)은 미인식으로 남아 검토로 간다.
"""
from __future__ import annotations

import re
from collections import Counter
from dataclasses import dataclass

from trial_matching.knowledge.drugs import Composition, KnowledgeBase, normalize

# 기관 확정이 필요한 값
EN_THRESHOLD, KO_THRESHOLD = 0.85, 0.90
PREFIX_THRESHOLD, PREFIX_MIN_LENGTH = 0.85, 5
MARGIN, SUGGEST_THRESHOLD = 0.10, 0.60
_EPS = 1e-9

_UNIT = (r"밀리그램|밀리그람|마이크로그램|그램|밀리리터|단위|퍼센트|캡슐|방울|개월|시간|정|포|회|일|번|알|병|매|주|분|"
         r"mg|mcg|µg|μg|ug|g|kg|ml|cc|iu|units?|u|meq|%|tab(?:let)?s?|t|caps?(?:ule)?s?|c|ea|pk|puffs?|amp|vial")
_DOSE = re.compile(
    rf"\d[\d.,]*\s*(?:{_UNIT})(?:씩|정|캡슐)?(?![a-z가-힣])"
    r"|(?<![a-z가-힣])(?:qd|bid|tid|qid|qod|prn|hs|ac|pc|po|iv|im|sc|sl|od|am|pm|x|stat|daily|days?|weekly|weeks?|q\s?\d+\s?h|"
    r"식후|식전|식사|아침|점심|저녁|취침\s?전|취침|매일|하루|격일|필요\s?시|경구|복용\s?중|복용|투여\s?중|투여)(?![a-z가-힣])"
    r"|(?<![a-z가-힣\d])\d[\d.,/~-]*(?![a-z가-힣\d])", re.IGNORECASE)
_TOPICAL = re.compile(
    r"점안|안연고|연고|크림|로션|외용|도포|흡입|점비|비강|나잘|점이|패취|패치|플라스타|좌제|좌약|질정|가글|스프레이|네뷸|"
    r"(?:겔|젤|파스)(?![가-힣])|eye\s?drop|ophthalm|ointment|cream|lotion|\bgel\b|inhal|nasal|topical|patch|supposit|spray",
    re.IGNORECASE)
_SPLIT = re.compile(r"(?<!\d),|,(?!\d)|[;+&\n]|\s/\s|(?<=[a-z가-힣)])/(?=[a-z가-힣])", re.IGNORECASE)
_BULLET = re.compile(r"^\s*(?:[-*•·]|\d+[.)](?=\s))\s*")
_SUFFIXES = sorted(map(normalize, ["염산염", "나트륨", "칼륨", "칼슘", "마그네슘", "수화물", "말레산염", "베실산염", "메실산염", "타르타르산염", "푸마르산염", "숙신산염", "인산염", "황산염", "아세테이트", "서방정", "장용정", "확산정", "필름코팅정", "정", "캡슐", "연질캡슐", "서방캡슐", "주사액", "주사", "주", "시럽", "건조시럽", "현탁액", "과립", "산", "액", "서방", "점안액", "안연고", "연고", "크림", "로션", "겔", "젤", "외용액", "흡입액", "흡입제", "패취", "패치", "좌제", "스프레이", "hydrochloride", "hcl", "hydrobromide", "sodium", "potassium", "calcium", "magnesium", "maleate", "besylate", "mesylate", "tartrate", "succinate", "fumarate", "phosphate", "sulfate", "acetate", "tablets", "tablet", "tabs", "tab", "capsules", "capsule", "caps", "cap", "syrup", "suspension", "injection", "inj", "xr", "er", "sr", "cr", "xl", "ec", "odt", "ointment", "cream", "lotion", "gel", "patch", "inhaler", "spray"]), key=len, reverse=True)
_FORM_ONLY = {"정", "캡슐", "주사", "시럽", "tab", "tabs", "tablet", "cap", "caps", "capsule", "inj", "syrup"}
_KOREAN = re.compile(r"[가-힣]")
_LATIN = re.compile(r"[a-z]")


@dataclass(frozen=True)
class Resolution:
    text: str                                  # 원문에서 뽑은 이름
    composition: Composition | None            # 확정한 성분 (복합제는 여러 개). None이면 확정하지 못함
    method: str
    confidence: float
    candidates: tuple[Composition, ...] = ()
    topical: bool = False


def extract_names(line: str) -> list[tuple[str, bool]]:
    """처방 한 줄에서 (약 이름, 국소 제형 여부)를 모두 뽑는다.

    용량·용법을 지우고 남은 글자는 전부 약 이름 후보로 본다. 한 줄에 여러 약이 있거나
    모르는 말이 섞여 있어도 조용히 버리지 않기 위해서다.
    """
    out = []
    for segment in _SPLIT.split(_BULLET.sub("", line)):
        topical = bool(_TOPICAL.search(segment))
        for part in re.split(r"[|()\[\]]", _DOSE.sub("|", segment)):
            if normalize(part) not in _FORM_ONLY and re.search(r"[a-z가-힣]", part, re.IGNORECASE):
                out.append((part.strip(" .,-/:"), topical))
    return out


def distance(a: str, b: str) -> int:
    """인접한 글자의 뒤바뀜을 1로 세는 편집거리."""
    before: list[int] = []
    prev = list(range(len(b) + 1))
    for i, x in enumerate(a, 1):
        row = [i]
        for j, y in enumerate(b, 1):
            cost = min(prev[j] + 1, row[-1] + 1, prev[j - 1] + (x != y))
            if i > 1 and j > 1 and x == b[j - 2] and a[i - 2] == y:
                cost = min(cost, before[j - 2] + 1)
            row.append(cost)
        before, prev = prev, row
    return prev[-1]


class NameResolver:
    def __init__(self, kb: KnowledgeBase) -> None:
        self._kb = kb
        self._latin = [n for n in kb.names if _LATIN.search(n) and not _KOREAN.search(n)]
        self._korean = [(n, Counter(n)) for n in kb.names if _KOREAN.search(n) and not _LATIN.search(n)]
        self._latin_counts = [(n, Counter(n)) for n in self._latin]
        self._cache: dict[tuple[str, bool], Resolution] = {}

    def resolve(self, text: str, topical: bool = False) -> Resolution:
        if (text, topical) not in self._cache:
            self._cache[text, topical] = self._resolve(text, topical)
        return self._cache[text, topical]

    def _resolve(self, text: str, topical: bool) -> Resolution:
        name = normalize(text)
        exact = self._exact(name)
        if exact:
            matched, method, confidence = exact
            topical = topical or matched in self._kb.topical_names
            options = tuple(sorted(self._kb.names[matched], key=sorted))
            if len(options) > 1:
                return Resolution(text, None, "같은 이름이 다른 조성에 쓰임", confidence, options, topical)
            return Resolution(text, options[0], method, confidence, options, topical)
        return self._prefix(text, name, topical) or self._similar(text, name, topical)

    def _exact(self, name: str) -> tuple[str, str, float] | None:
        if name in self._kb.names:
            return name, "정확 일치", 1.0
        queue = [name]
        for current in queue:                  # 접미사를 하나씩 떼며 확인한다
            for suffix in _SUFFIXES:
                rest = current[:-len(suffix)]
                if current.endswith(suffix) and len(rest) >= 2 and rest not in queue:
                    if rest in self._kb.names:
                        return rest, "접미사 제거 후 일치", 0.97
                    queue.append(rest)
        return None

    def _prefix(self, text: str, name: str, topical: bool) -> Resolution | None:
        if len(name) < PREFIX_MIN_LENGTH or _KOREAN.search(name):
            return None
        full = [n for n in self._latin if n.startswith(name)]
        if not full:
            return None
        options = tuple(sorted({c for n in full for c in self._kb.names[n]}, key=sorted))
        confidence = 0.70 + 0.30 * len(name) / max(map(len, full))
        if len(options) > 1:
            return Resolution(text, None, "약어의 후보가 여럿", confidence, options, topical)
        if confidence < PREFIX_THRESHOLD - _EPS:
            return Resolution(text, None, "약어의 신뢰도가 낮음", confidence, options, topical)
        return Resolution(text, options[0], "고유 접두어", confidence, options, topical)

    def _similar(self, text: str, name: str, topical: bool) -> Resolution:
        korean, latin = bool(_KOREAN.search(name)), bool(_LATIN.search(name))
        corpus = [] if korean == latin else self._korean if korean else self._latin_counts
        letters, best = Counter(name), {}
        for other, counts in corpus:
            longest = max(len(name), len(other))
            allowed = longest * (1 - SUGGEST_THRESHOLD) + _EPS
            if abs(len(name) - len(other)) > allowed or longest - (letters & counts).total() > allowed:
                continue
            score = 1 - distance(name, other) / longest
            if score >= SUGGEST_THRESHOLD - _EPS:
                for c in self._kb.names[other]:
                    best[c] = max(best.get(c, 0.0), score)
        if not best:
            return Resolution(text, None, "미인식", 0.0, (), topical)
        ranked = sorted(best.items(), key=lambda kv: (-kv[1], sorted(kv[0])))
        top, score = ranked[0]
        second = ranked[1][1] if len(ranked) > 1 else 0.0
        options = tuple(c for c, _ in ranked[:3])
        if score >= (KO_THRESHOLD if korean else EN_THRESHOLD) - _EPS and score - second >= MARGIN - _EPS:
            return Resolution(text, top, "유사도", score, options, topical)
        return Resolution(text, None, "비슷한 이름만 있음", score, options, topical)
