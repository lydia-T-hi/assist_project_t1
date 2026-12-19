"""A1 에이전트: 문서에서 기준 후보와 근거 줄을 뽑는다.

기준을 활성화하지 않는다. 모든 결과는 사람 확인 ①을 거친다.
"""
from __future__ import annotations

from trial_matching.domain.contracts import AgentResult, content_hash
from trial_matching.rag.document import read_document
from trial_matching.rag.extract import State, extract
from trial_matching.rag.llm import GuardedClient, LlmClient

AGENT_VERSION = "a1-0.1.0"


def run(run_id: str, text: str, llm: LlmClient | None = None) -> AgentResult:
    """환자 정보로 보이는 값이 있으면 PersonalDataError로 중단한다."""
    guarded = GuardedClient(llm) if llm is not None else None
    result = extract(read_document(text), guarded)
    evidence = tuple({"field": f.field, "lines": (e.start, e.end), "quote": e.quote} for f in result.fields for e in f.evidence)
    needs_review = [{"field": f.field, "reasons": f.reasons, "lines": [(e.start, e.end) for e in f.evidence]}
                    for f in result.fields if f.state is State.CHECK]
    needs_review += [{"field": "medication", "reasons": (rule.problem,), "lines": [(e.start, e.end)]}
                     for e, rule in result.medications if rule.problem]
    needs_review += [{"field": "document", "reasons": ("AI에게 하는 지시로 보이는 문장이라 추출에서 뺌",),
                      "lines": [(e.start, e.end)]} for e in result.flagged]
    return AgentResult(
        run_id=run_id, agent="A1", input_hash=content_hash({"text": text}), criteria_version=None, kb_version=None,
        engine_version=f"{AGENT_VERSION}+{guarded.name if guarded else 'rules'}",
        result=result, evidence=evidence, needs_review=tuple(needs_review))
