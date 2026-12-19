"""암종 계층과 포함 관계.

v12의 cancer-tax.js를 받기 전이라 전체 목록이 아니다. 과제·환자 자료와 IRB 예시에
나오는 암종, 국가암등록 구분의 주요 암종만 담았다.
"""
from __future__ import annotations

from enum import Enum

SOLID = "고형암"
BLOOD = "혈액암"

# 이름: (상위 분류, 화면 표기)
_TREE: dict[str, tuple[str | None, str]] = {
    SOLID: (None, "고형암 (세부 미상)"),
    BLOOD: (None, "혈액암 (세부 미상)"),
    "대장암": (SOLID, "대장암 (결장·직장)"),
    "간암": (SOLID, "간암 (간세포암)"),
    "방광암": (SOLID, "방광·요로상피암"),
    **{name: (SOLID, name) for name in (
        "폐암", "위암", "췌장암", "담관암", "유방암", "난소암", "흑색종", "자궁경부암", "자궁체부암",
        "전립선암", "고환암", "신장암", "뇌종양", "갑상선암", "식도암", "후두암", "두경부암", "육종")},
    "비소세포폐암": ("폐암", "비소세포폐암"),
    "소세포폐암": ("폐암", "소세포폐암"),
    "백혈병": (BLOOD, "백혈병 (세부 미상)"),
    "급성골수성백혈병": ("백혈병", "급성골수성백혈병 (AML)"),
    "급성림프구성백혈병": ("백혈병", "급성림프구성백혈병 (ALL)"),
    "만성골수성백혈병": ("백혈병", "만성골수성백혈병 (CML)"),
    "만성림프구성백혈병": ("백혈병", "만성림프구성백혈병 (CLL)"),
    "림프종": (BLOOD, "림프종 (세부 미상)"),
    "호지킨림프종": ("림프종", "호지킨림프종"),
    "비호지킨림프종": ("림프종", "비호지킨림프종"),
    "미만성거대B세포림프종": ("비호지킨림프종", "미만성거대B세포림프종 (DLBCL)"),
    "다발골수종": (BLOOD, "다발골수종"),
}


class UnknownCancerError(ValueError):
    """등록되지 않은 암종. 조용히 후보 0건으로 만들지 않고 입력 오류로 알린다."""


class Relation(Enum):
    SAME = "same"
    CHILD = "child"      # 환자 암종이 과제 암종의 하위 유형
    BROADER = "broader"  # 환자가 상위 분류만 앎
    NONE = "none"


def _require(name: str) -> None:
    if name not in _TREE:
        raise UnknownCancerError(f"등록되지 않은 암종입니다: {name}")


def label(name: str) -> str:
    _require(name)
    return _TREE[name][1]


def _ancestors(name: str) -> list[str]:
    out = []
    parent = _TREE[name][0]
    while parent:
        out.append(parent)
        parent = _TREE[parent][0]
    return out


def relation(patient: str, trial_term: str) -> Relation:
    _require(patient)
    _require(trial_term)
    if patient == trial_term:
        return Relation.SAME
    if trial_term in _ancestors(patient):
        return Relation.CHILD
    if patient in _ancestors(trial_term):
        return Relation.BROADER
    return Relation.NONE


def trial_terms(text: str) -> tuple[list[str], bool]:
    """과제의 암종 표기를 (암종 목록, 종양 불문 여부)로 나눈다."""
    if text.startswith(SOLID):
        return [SOLID], True
    return [t.strip() for t in text.split("/")], False


def best_relation(patient: str, terms: list[str]) -> tuple[Relation, str | None]:
    found = {relation(patient, t): t for t in reversed(terms)}
    for rel in (Relation.SAME, Relation.CHILD, Relation.BROADER):
        if rel in found:
            return rel, found[rel]
    return Relation.NONE, None
