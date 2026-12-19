"""A5 약물 스크리닝 엔진: 복용약 목록과 과제의 금기 프로파일을 대조한다 (03_판정기준.md 3절).

원칙: 확정하지 못했거나 평가한 적 없는 위험을 '허용'으로 내보내지 않는다.
"""
from __future__ import annotations

import re
from dataclasses import dataclass
from enum import Enum

from trial_matching.engines.ddi.names import NameResolver, Resolution, extract_names
from trial_matching.knowledge.drugs import Composition, Fact, Ingredient, KnowledgeBase, Rule

ENGINE_VERSION = "a5-0.1.0"


class Level(str, Enum):
    PROHIBITED = "금지"
    REVIEW = "검토"
    CAUTION = "주의"
    PERMITTED = "허용"


class ListVerdict(str, Enum):
    FAIL = "FAIL"
    REVIEW = "REVIEW"
    CONDITIONAL = "CONDITIONAL"
    PASS = "PASS"
    NOT_PROVIDED = "NOT_PROVIDED"        # 복용약 정보가 비어 있음. 통과가 아니다


_SEVERITY = (Level.PROHIBITED, Level.REVIEW, Level.CAUTION, Level.PERMITTED)
_LIST_VERDICT = {Level.PROHIBITED: ListVerdict.FAIL, Level.REVIEW: ListVerdict.REVIEW,
                 Level.CAUTION: ListVerdict.CONDITIONAL, Level.PERMITTED: ListVerdict.PASS}
_LEVEL = {"prohibited": Level.PROHIBITED, "caution": Level.CAUTION}
_NO_MEDICATION = re.compile(r"\s*(?:복용\s?약\s*)?(?:없음|none|no medications?)\s*\.?\s*", re.IGNORECASE)

# 약효분류만으로는 계열을 확정하지 않는다 (부신호르몬제 분류에는 에피네프린도 있다). 성분명 어간을 함께 본다
_STEMS = {
    "systemic corticosteroid": re.compile(
        r"솔론|놀론|메타손|코르티|코티손|프레드|자코트|자코르트|플루티카손|소니드|시노니드|클로베타솔"),
    "calcineurin inhibitor": re.compile(r"크로리무스|클로스포린"),
    "mTOR inhibitor": re.compile(r"시롤리무스|베로리무스"),
    "antimetabolite immunosuppressant": re.compile(r"아자티오프린|미코페놀|메토트렉세이트|미조리빈"),
}


@dataclass(frozen=True)
class Finding:
    """약 하나의 판정."""
    name: str
    level: Level
    reasons: tuple[str, ...]
    rule_ids: tuple[str, ...]
    resolution: Resolution | None = None
    alternatives: tuple[str, ...] = ()   # 같은 과제에서 허용되는 대체 후보. 전문가 검토용


@dataclass(frozen=True)
class LineResult:
    text: str
    level: Level
    findings: tuple[Finding, ...]


@dataclass(frozen=True)
class ListResult:
    profile: str
    verdict: ListVerdict
    lines: tuple[LineResult, ...]


def worst(levels) -> Level:
    return min(levels, key=_SEVERITY.index, default=Level.PERMITTED)


class UnknownProfileError(ValueError):
    """등록되지 않은 금기 프로파일. 규칙 없음(모두 허용)으로 처리하지 않는다."""


class Screener:
    def __init__(self, kb: KnowledgeBase) -> None:
        self.kb = kb
        self._names = NameResolver(kb)

    def screen(self, medications: str | None, profile: str) -> ListResult:
        if profile not in self.kb.profiles:
            raise UnknownProfileError(f"등록되지 않은 금기 프로파일입니다: {profile!r}")
        if medications is None or not medications.strip():
            return ListResult(profile, ListVerdict.NOT_PROVIDED, ())
        if _NO_MEDICATION.fullmatch(medications):
            return ListResult(profile, ListVerdict.PASS, ())
        lines = tuple(self._line(t.strip(), profile) for t in medications.splitlines() if t.strip())
        return ListResult(profile, _LIST_VERDICT[worst(x.level for x in lines)], lines)

    def _line(self, text: str, profile: str) -> LineResult:
        findings = tuple(self._finding(self._names.resolve(name, topical), profile)
                         for name, topical in extract_names(text))
        if not findings:
            findings = (Finding(text, Level.REVIEW, ("약 이름을 찾지 못함",), ("A5-J1",)),)
        return LineResult(text, worst(f.level for f in findings), findings)

    def _finding(self, r: Resolution, profile: str) -> Finding:
        if r.composition is None:
            reasons = [f"{r.method} → 약 이름 확인 필요"]
            if r.candidates:
                reasons.append("후보: " + " / ".join(self._label(c) for c in r.candidates[:3]))
            if any(self._judge(c, profile)[0] is Level.PROHIBITED for c in r.candidates):
                reasons.append("후보 중 이 과제의 금지약이 있음")
            return Finding(r.text, Level.REVIEW, tuple(reasons), ("A5-J1",), r)
        level, reasons, rule_ids = self._judge(r.composition, profile)
        if r.topical:
            return Finding(r.text, Level.REVIEW, ("국소 제형 → 전신 흡수 여부 확인", *reasons), ("A5-TOPICAL", *rule_ids), r)
        alternatives = self._alternatives(r.composition, profile) if level in (Level.PROHIBITED, Level.CAUTION) else ()
        return Finding(r.text, level, reasons, rule_ids, r, alternatives)

    def _label(self, composition: Composition) -> str:
        return " + ".join(sorted(self.kb.ingredients[k].name for k in composition))

    def _judge(self, composition: Composition, profile: str) -> tuple[Level, tuple[str, ...], tuple[str, ...]]:
        found = []
        for key in sorted(composition):
            ing = self.kb.ingredients[key]
            for rule, level in self.kb.profiles[profile]:
                relation = self._relation(ing, rule)
                if relation:
                    hit, reason = relation
                    found.append((_LEVEL[level] if hit else Level.REVIEW, f"{ing.name}: {reason}", rule.rule_id))
        if not found:
            return Level.PERMITTED, (f"{self._label(composition)}: 과제 규칙과 관계 없음",), ("A5-NO-RELATION",)
        found.sort(key=lambda f: _SEVERITY.index(f[0]))
        return found[0][0], tuple(dict.fromkeys(f[1] for f in found)), tuple(dict.fromkeys(f[2] for f in found))

    def _relation(self, ing: Ingredient, rule: Rule) -> tuple[bool, str] | None:
        """(확정 여부, 이유). 관계가 없다고 평가된 경우에만 None."""
        match = rule.matches(ing)
        if match:
            return True, f"{rule.label} ({match.source})" if isinstance(match, Fact) else rule.label
        if rule.mech:
            assessed = ing.mechanism_assessed
        elif rule.tag in ("ppi", "h2ra") or rule.cls:
            assessed = ing.cls is not None
        else:
            assessed = ing.tags_assessed
        if assessed:
            return None
        if rule.cls in _STEMS:
            by_stem = bool(_STEMS[rule.cls].search(ing.name))
            by_class = any(rule.cls in self.kb.class_map.get(no, ()) for no in ing.dur_classes)
            if by_stem and by_class:
                return True, f"{rule.label} (약효분류와 성분명으로 확인)"
            if by_stem or by_class:
                return False, f"{rule.label} 의심 ({'성분명' if by_stem else '약효분류'}만 일치)"
        if not ing.dur_classes:
            return False, f"{rule.label} 여부를 평가한 적 없음"
        if ing.dur_classes & self.kb.risk_classes[rule.code]:
            return False, f"평가한 적 없는 성분 · {rule.label}와 같은 약효분류"
        return None

    def _alternatives(self, composition: Composition, profile: str) -> tuple[str, ...]:
        names = dict.fromkeys(a for k in sorted(composition) for a in self.kb.alternatives.get(k, ()))
        return tuple(a for a in names if self._judge(frozenset([a]), profile)[0] is Level.PERMITTED)
