"""검사수치 8종 판정 (03_판정기준.md 2-5절).

허용폭은 v12의 잠정값이며 기관 확정이 필요하다. 값은 이 파일에서만 정의한다.
"""
from __future__ import annotations

from collections.abc import Mapping
from dataclasses import dataclass
from decimal import Decimal

from trial_matching.domain.models import ItemResult, Layer, Status


@dataclass(frozen=True)
class LabRule:
    code: str
    label: str
    at_least: bool                       # True면 기준 이상, False면 기준 이하
    unit: str
    absolute_margin: Decimal | None = None   # 없으면 기준값의 10%


RELATIVE_MARGIN = Decimal("0.10")
LAB_RULES = (
    LabRule("anc", "ANC", True, "×10³/μL"),
    LabRule("plt", "Platelet", True, "×10³/μL"),
    LabRule("hb", "Hb", True, "g/dL"),
    LabRule("ast", "AST/ALT", False, "×ULN"),
    LabRule("bili", "Bilirubin", False, "×ULN"),
    LabRule("crcl", "CrCl", True, "mL/min"),
    LabRule("lvef", "LVEF", True, "%", Decimal(5)),
    LabRule("qtc", "QTcF", False, "ms", Decimal(10)),
)


def number(value: Decimal) -> str:
    return format(value.normalize(), "f")


def margin(rule: LabRule, threshold: Decimal) -> Decimal:
    return threshold * RELATIVE_MARGIN if rule.absolute_margin is None else rule.absolute_margin


def judge(rule: LabRule, value: Decimal | None, threshold: Decimal) -> ItemResult:
    limit = f"기준 {'≥' if rule.at_least else '≤'} {number(threshold)} {rule.unit}"
    if value is None:
        status, reason = Status.NA, f"미확인 ({limit})"
    else:
        shortfall = threshold - value if rule.at_least else value - threshold
        if shortfall <= 0:
            status, reason = Status.PASS, f"{number(value)} ({limit})"
        elif shortfall <= margin(rule, threshold):
            status, reason = Status.REVIEW, f"{number(value)} → {limit} 경계 · 재검 확인"
        else:
            status, reason = Status.FAIL, f"{number(value)} → {limit} 불충족"
    return ItemResult(Layer.LAB, rule.label, status, reason, f"A3-LAB-{rule.code.upper()}")


def evaluate(values: Mapping[str, Decimal], thresholds: Mapping[str, Decimal]) -> list[ItemResult]:
    return [judge(r, values.get(r.code), thresholds[r.code]) for r in LAB_RULES if r.code in thresholds]
