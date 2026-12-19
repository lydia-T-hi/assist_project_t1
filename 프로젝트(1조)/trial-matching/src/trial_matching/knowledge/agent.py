"""A4 에이전트: 성분의 계열, 기전, 강도, 출처를 돌려준다. 판정은 하지 않는다."""
from __future__ import annotations

from collections.abc import Sequence

from trial_matching.domain.contracts import AgentResult, content_hash
from trial_matching.knowledge.drugs import KnowledgeBase

AGENT_VERSION = "a4-0.1.0"


def run(run_id: str, ingredient_keys: Sequence[str], kb: KnowledgeBase) -> AgentResult:
    found = tuple(kb.ingredients[k] for k in ingredient_keys if k in kb.ingredients)
    return AgentResult(
        run_id=run_id, agent="A4", input_hash=content_hash({"keys": ingredient_keys, "kb": kb.version}),
        criteria_version=None, kb_version=kb.version, engine_version=AGENT_VERSION, result=found,
        evidence=tuple({"ingredient": i.key, "enzyme": f.enzyme, "role": f.role, "strength": f.strength, "source": f.source}
                       for i in found for f in i.facts),
        needs_review=tuple(
            [{"ingredient": k, "reason": "지식베이스에 없음"} for k in ingredient_keys if k not in kb.ingredients]
            + [{"ingredient": i.key, "reason": "상호작용을 평가한 적 없음"} for i in found if not i.mechanism_assessed]),
    )
