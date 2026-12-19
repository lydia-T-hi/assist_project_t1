"""추출 결과를 사람이 만든 정답표와 비교해 Recall과 Precision을 센다.

- 값을 정하지 못하고 사람에게 넘긴 항목은 놓친 것으로 센다.
- 정답이 상위 암종(폐암)이면 하위 유형(비소세포폐암)도 맞은 것으로 센다.
"""
from __future__ import annotations

from collections.abc import Mapping
from dataclasses import dataclass
from decimal import Decimal
from typing import Any

from trial_matching.engines.matching.cancer import Relation, relation
from trial_matching.rag.document import read_document
from trial_matching.rag.extract import Extraction, State, extract
from trial_matching.rag.llm import LlmClient

_LAB_NAMES = {"ANC": "anc", "Platelet": "plt", "Hb": "hb", "AST/ALT": "ast", "Bilirubin": "bili", "CrCl": "crcl",
              "LVEF": "lvef", "QTc": "qtc"}
_PLAIN = ("irbNo", "protocolNo", "phase", "target", "cancer", "biomarker", "line", "ageMin", "ecog", "washout", "immune")


@dataclass(frozen=True)
class Score:
    correct: int
    gold: int
    predicted: int
    review: int                          # 값을 정하지 못하고 사람에게 넘긴 항목
    errors: tuple[str, ...]


def _same(name: str, gold: Any, value: Any) -> bool:
    if name.startswith("lab."):          # 정답표의 숫자는 원문 단위
        return Decimal(str(gold)) == value
    if name == "ecog":
        return gold == f"0–{value}"
    if name == "washout":
        return gold == f"{value}주"
    if name == "cancer":
        return all(relation(v, gold) in (Relation.SAME, Relation.CHILD) for v in value.split("/"))
    if name in ("biomarker", "immune"):  # 정답표는 "CPS"처럼 대표 값 하나만 적혀 있다
        return any(gold in v for v in value)
    return str(gold) == str(value)


def compare(extraction: Extraction, gold: Mapping[str, Any]) -> Score:
    pairs = [(name, gold[name]) for name in _PLAIN]
    pairs += [(f"lab.{code}", gold["labs"].get(label)) for label, code in _LAB_NAMES.items()]
    correct = total = predicted = review = 0
    errors = []
    for name, expected in pairs:
        got = extraction[name]
        value = got.value.raw_value if name.startswith("lab.") and got.value else got.value
        total += expected is not None
        predicted += value is not None
        review += got.state is State.CHECK and value is None
        if expected is None and value is None:
            continue
        if None not in (expected, value) and _same(name, expected, value):
            correct += 1
        else:
            errors.append(f"{name}: 정답 {expected}, 추출 {value}" + (f" ({'; '.join(got.reasons)})" if got.reasons else ""))
    return Score(correct, total, predicted, review, tuple(errors))


def evaluate(examples: list[Mapping[str, Any]], llm: LlmClient | None = None) -> dict[str, Score]:
    return {e["id"]: compare(extract(read_document(e["text"]), llm), e["gold"]) for e in examples}
