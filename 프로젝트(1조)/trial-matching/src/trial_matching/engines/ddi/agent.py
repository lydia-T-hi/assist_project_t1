"""A5 에이전트: 승인된 기준의 과제마다 복용약을 확인하고 공통 출력 형식으로 돌려준다."""
from __future__ import annotations

from trial_matching.domain.contracts import AgentResult, CriteriaSnapshot, content_hash
from trial_matching.engines.ddi.engine import ENGINE_VERSION, Level, Screener


def run(run_id: str, medications: str | None, criteria: CriteriaSnapshot, screener: Screener) -> AgentResult:
    criteria.require_approved()
    by_profile = {p: screener.screen(medications, p) for p in sorted({t.interaction_profile for t in criteria.trials})}
    result = tuple((t.trial_id, by_profile[t.interaction_profile]) for t in criteria.trials)

    evidence = tuple(
        {"trial_id": trial_id, "text": line.text, "drug": f.name, "level": f.level.value, "reasons": f.reasons,
         "rule_ids": f.rule_ids, "method": f.resolution.method if f.resolution else None,
         "confidence": round(f.resolution.confidence, 3) if f.resolution else None}
        for trial_id, r in result for line in r.lines for f in line.findings)
    needs_review = tuple(e for e in evidence if e["level"] in (Level.REVIEW.value, Level.CAUTION.value))
    if medications is None or not medications.strip():
        needs_review = ({"reason": "복용약 정보 없음"},)
    return AgentResult(
        run_id=run_id, agent="A5",
        input_hash=content_hash({"medications": medications, "criteria": criteria.approved_hash, "kb": screener.kb.version}),
        criteria_version=criteria.version, kb_version=screener.kb.version, engine_version=ENGINE_VERSION,
        result=result, evidence=evidence, needs_review=needs_review,
    )
