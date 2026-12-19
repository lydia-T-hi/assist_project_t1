"""A3 에이전트: 승인된 기준으로만 판정하고 공통 출력 형식으로 돌려준다."""
from __future__ import annotations

from trial_matching.domain.contracts import AgentResult, CriteriaSnapshot, content_hash
from trial_matching.domain.models import Patient, Status
from trial_matching.engines.matching.engine import ENGINE_VERSION, match_all


def run(run_id: str, patient: Patient, criteria: CriteriaSnapshot) -> AgentResult:
    criteria.require_approved()
    matches = tuple(match_all(patient, criteria.trials))

    def rows(*statuses: Status) -> tuple[dict, ...]:
        return tuple(
            {"trial_id": m.trial_id, "item": i.item, "status": i.status.value, "reason": i.reason, "rule_id": i.rule_id}
            for m in matches for i in m.items if not statuses or i.status in statuses)

    return AgentResult(
        run_id=run_id, agent="A3",
        input_hash=content_hash({"patient": patient, "criteria": criteria.approved_hash}),
        criteria_version=criteria.version, kb_version=None, engine_version=ENGINE_VERSION,
        result=matches, evidence=rows(),
        needs_review=rows(Status.REVIEW, Status.ASK, Status.NA),
    )
