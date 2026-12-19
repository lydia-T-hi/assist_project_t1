"""A1 기준 추출: 근거 줄을 찾고, 코드로 값을 읽고, 확인하지 못한 것은 사람에게 넘긴다."""
from __future__ import annotations

import re
from collections.abc import Sequence
from dataclasses import dataclass
from enum import Enum
from typing import Any

from trial_matching.rag.document import Block, ProtocolDocument, Section
from trial_matching.rag.llm import SYSTEM_PROMPT, Citation, InvalidResponse, LlmClient, build_request, parse_response
from trial_matching.rag.retrieval import Bm25Retriever
from trial_matching.rag.values import FIELDS, MENTIONED, Field, MedicationRule, Reading, clean, read_medication_rules

TOP_K = 4
MAX_ATTEMPTS = 2                         # 처음 한 번, 반려 뒤 한 번

Found = dict[str, list[tuple["Evidence", Reading]]]


class State(str, Enum):
    EXTRACTED = "추출"
    CHECK = "원문에서 확인 필요"
    ABSENT = "기재 없음"                   # 플랫폼 기본값으로 채우지 않는다


@dataclass(frozen=True)
class Evidence:
    start: int
    end: int
    quote: str


@dataclass(frozen=True)
class FieldResult:
    field: str
    state: State
    value: Any = None
    evidence: tuple[Evidence, ...] = ()
    reasons: tuple[str, ...] = ()


@dataclass(frozen=True)
class Extraction:
    fields: tuple[FieldResult, ...]
    medications: tuple[tuple[Evidence, MedicationRule], ...]
    dropped_lines: tuple[int, ...]
    flagged: tuple[Evidence, ...]
    rejected: tuple[str, ...]            # 반려한 LLM 인용과 이유

    def __getitem__(self, name: str) -> FieldResult:
        return next(f for f in self.fields if f.field == name)


def _evidence(block: Block, quote: str | None = None) -> Evidence:
    return Evidence(block.start, block.end, quote or block.text)


def _combine(field: Field, found: Sequence[tuple[Evidence, Reading]]) -> FieldResult:
    if not found:
        return FieldResult(field.name, State.ABSENT)
    # 다른 줄에서 값을 읽었으면 이름만 나온 줄은 무시한다
    found = [f for f in found if f[1] is not MENTIONED] or found
    evidence = tuple(dict.fromkeys(e for e, _ in found if e.start))
    reasons = tuple(dict.fromkeys(r.problem for _, r in found if r.problem))
    values = list(dict.fromkeys(r.value for _, r in found if r.value is not None))
    if field.multiple and values:
        values = [tuple(dict.fromkeys(v for group in values for v in group))]
    if len(values) > 1:
        return FieldResult(field.name, State.CHECK, None, evidence, (*reasons, "원문에 서로 다른 값이 있음"))
    return FieldResult(field.name, State.CHECK if reasons else State.EXTRACTED, values[0] if values else None, evidence, reasons)


def read_by_rules(document: ProtocolDocument) -> dict[str, FieldResult]:
    """비교 기준이 되는 규칙 방식. 문서의 모든 조각에 읽기 규칙을 적용한다."""
    out = {}
    for field in FIELDS.values():
        found = []
        for block in document.blocks:
            if block.section in field.sections:
                reading = field.read(clean(block.text), block.section)
                if reading:
                    found.append((_evidence(block), reading))
        out[field.name] = _combine(field, found)
    return out


def _check(citation: Citation, shown: Sequence[Block]) -> tuple[Block | None, str]:
    """인용이 실제로 보낸 조각에 글자 그대로 있는지 확인한다."""
    block = next((b for b in shown if b.start <= citation.line <= b.end), None)
    if block is None:
        return None, "보낸 적 없는 줄을 인용함"
    if block.section not in FIELDS[citation.field].sections:
        return None, f"{block.section.value}에서 나올 수 없는 항목"
    quote = re.sub(r"\s+", " ", citation.quote).strip()
    if len(quote) < 2 or quote not in re.sub(r"\s+", " ", block.text):
        return None, "인용문이 원문에 없음"
    return block, ""


def _ask(llm: LlmClient, document: ProtocolDocument) -> tuple[Found, list[str]]:
    key = ("document", "1")
    retriever = Bm25Retriever({key: document.blocks})
    hits = {name: retriever.search(key, f.query, f.sections, TOP_K) for name, f in FIELDS.items()}
    found: Found = {}
    log: list[str] = []
    pending, feedback = list(FIELDS), []
    for attempt in range(1, MAX_ATTEMPTS + 1):
        shown = sorted({b for name in pending for b in hits[name]}, key=lambda b: b.start)
        try:
            citations = parse_response(llm.complete(SYSTEM_PROMPT, build_request(pending, shown, feedback)), pending)
        except InvalidResponse as e:
            log.append(f"{attempt}회: 응답 전체 반려 ({e})")
            feedback = [f"응답 형식 오류: {e}"]
            continue
        failed = []
        for c in citations:
            block, why = _check(c, shown)
            if block is None:
                log.append(f"{attempt}회: {c.field} {c.line}행 반려 ({why})")
                failed.append((c.field, why))
                continue
            reading = FIELDS[c.field].read(clean(c.quote), block.section)
            found.setdefault(c.field, []).append(
                (_evidence(block, c.quote), reading or Reading(problem="인용한 문장에서 값을 읽지 못함")))
        pending = list(dict.fromkeys(name for name, _ in failed))
        feedback = [f"{name}: {why}" for name, why in failed]
        if not pending:
            return found, log
        if attempt == MAX_ATTEMPTS:      # 다시 해도 근거를 찾지 못한 항목
            for name in pending:
                found.setdefault(name, [(Evidence(0, 0, ""), Reading(problem="근거 없는 추출이 반려됨"))])
    return found, log


def _reconcile(field: Field, llm: FieldResult, rule: FieldResult) -> FieldResult:
    """LLM과 규칙 방식을 대조한다. 다르면 어느 쪽도 고르지 않는다."""
    if llm.state is State.ABSENT and rule.state is State.ABSENT:
        return rule
    evidence = tuple(dict.fromkeys((*llm.evidence, *rule.evidence)))
    reasons = tuple(dict.fromkeys((*llm.reasons, *rule.reasons)))
    if llm.value == rule.value and llm.value is not None:
        return FieldResult(field.name, State.CHECK if reasons else State.EXTRACTED, rule.value, evidence, reasons)
    why = ("규칙 방식만 찾음" if llm.state is State.ABSENT else "LLM만 찾음" if rule.state is State.ABSENT
           else "LLM과 규칙 방식의 값이 다름")
    return FieldResult(field.name, State.CHECK, None, evidence, (*reasons, why))


def extract(document: ProtocolDocument, llm: LlmClient | None = None) -> Extraction:
    rules, log = read_by_rules(document), []
    fields = tuple(rules.values())
    if llm is not None:
        found, log = _ask(llm, document)
        fields = tuple(_reconcile(f, _combine(f, found.get(name, [])), rules[name]) for name, f in FIELDS.items())
    medications = tuple((_evidence(b), rule) for b in document.blocks if b.section is Section.CONCOMITANT
                        for rule in read_medication_rules(clean(b.text)))
    return Extraction(fields, medications, document.dropped_lines, tuple(_evidence(b) for b in document.flagged), tuple(log))
