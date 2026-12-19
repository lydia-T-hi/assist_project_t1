"""모든 에이전트가 함께 쓰는 출력 형식과 기준 묶음."""
from __future__ import annotations

import hashlib
import json
from dataclasses import asdict, dataclass, is_dataclass
from decimal import Decimal
from enum import Enum
from typing import Any

from trial_matching.domain.models import Trial


def _plain(value: Any) -> Any:
    if isinstance(value, Enum):
        return value.value
    if isinstance(value, Decimal):
        # 1.5와 1.50은 같은 값이므로 해시도 같아야 한다
        return format(value.normalize(), "f")
    if is_dataclass(value) and not isinstance(value, type):
        return _plain(asdict(value))
    if isinstance(value, dict):
        return {str(k): _plain(v) for k, v in value.items()}
    if isinstance(value, (list, tuple)):
        return [_plain(v) for v in value]
    return value


def content_hash(value: Any) -> str:
    text = json.dumps(_plain(value), ensure_ascii=False, sort_keys=True, separators=(",", ":"))
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


class NotApprovedError(RuntimeError):
    """승인되지 않았거나 승인 뒤 내용이 바뀐 기준을 쓰려고 할 때."""


@dataclass(frozen=True)
class CriteriaSnapshot:
    """한 시점의 과제 기준 묶음. 승인할 때의 해시를 함께 보관한다."""

    version: str
    trials: tuple[Trial, ...]
    approved_hash: str | None = None

    def approve(self) -> CriteriaSnapshot:
        """사람 확인 ①을 마친 뒤에만 호출한다. 승인자 기록은 A2가 맡는다."""
        return CriteriaSnapshot(self.version, self.trials, content_hash(self.trials))

    def require_approved(self) -> None:
        if self.approved_hash is None:
            raise NotApprovedError(f"승인되지 않은 기준입니다: {self.version}")
        if self.approved_hash != content_hash(self.trials):
            raise NotApprovedError(f"승인 뒤 기준 내용이 바뀌었습니다: {self.version}")


@dataclass(frozen=True)
class AgentResult:
    run_id: str
    agent: str
    input_hash: str
    criteria_version: str | None
    kb_version: str | None
    engine_version: str
    result: Any
    evidence: tuple[dict, ...]
    needs_review: tuple[dict, ...]
