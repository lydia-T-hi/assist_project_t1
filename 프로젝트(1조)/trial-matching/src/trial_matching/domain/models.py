"""과제, 환자, 판정의 자료 구조. 표준 라이브러리 외에는 의존하지 않는다."""
from __future__ import annotations

from collections.abc import Mapping
from dataclasses import dataclass, field
from decimal import Decimal
from enum import Enum


class Status(str, Enum):
    PASS = "PASS"
    REVIEW = "REVIEW"  # 값은 있으나 사람이 확인해야 함
    ASK = "ASK"        # 기준 항목의 값이 비어 있음
    FAIL = "FAIL"
    NA = "NA"          # Hard-stop·검사수치·일정의 환자 값이 비어 있음


class Verdict(str, Enum):
    ELIGIBLE = "등록 가능"
    NEEDS_CHECK = "확인 후 가능"
    NOT_ELIGIBLE = "기준 불충족"
    NOT_OPEN = "운영상 등록 불가"


class Layer(str, Enum):
    CRITERIA = "기준"
    HARD_STOP = "Hard-stop"
    LAB = "검사수치"
    SCHEDULE = "일정"


class Brain(str, Enum):
    NONE = "none"
    TREATED = "treated"            # 치료 후 안정
    UNTREATED = "untreated"        # 미치료 또는 증상성
    LEPTOMENINGEAL = "leptomeningeal"


class Viral(str, Enum):
    NEGATIVE = "neg"
    HBV_CONTROLLED = "hbv_ctrl"
    HBV_ACTIVE = "hbv_active"
    HCV = "hcv"
    HIV_CONTROLLED = "hiv_ctrl"


class Immune(str, Enum):
    NONE = "none"
    AUTOIMMUNE = "autoimmune"      # 전신 치료가 필요한 자가면역질환
    TRANSPLANT = "transplant"


LAB_CODES = ("anc", "plt", "hb", "ast", "bili", "crcl", "lvef", "qtc")


@dataclass(frozen=True)
class Patient:
    """빈 값은 모두 None이다. 빈 문자열이나 0으로 대신하지 않는다."""

    patient_id: str
    cancer: str
    biomarker: str | None = None
    line: str | None = None
    age: int | None = None
    ecog: int | None = None
    brain: Brain | None = None
    measurable: bool | None = None
    viral: Viral | None = None
    immune: Immune | None = None
    labs: Mapping[str, Decimal] = field(default_factory=dict)
    last_tx_days: int | None = None
    tissue: bool | None = None

    def __post_init__(self) -> None:
        if not self.cancer:
            raise ValueError("암종은 필수 입력입니다")
        if self.age is not None and not 0 <= self.age <= 120:
            raise ValueError(f"나이 범위를 벗어났습니다: {self.age}")
        if self.ecog is not None and not 0 <= self.ecog <= 5:
            raise ValueError(f"ECOG 범위를 벗어났습니다: {self.ecog}")
        if self.last_tx_days is not None and self.last_tx_days < 0:
            raise ValueError("마지막 치료 후 일수는 0 이상이어야 합니다")
        for code, value in self.labs.items():
            if code not in LAB_CODES:
                raise ValueError(f"모르는 검사 항목입니다: {code}")
            if not value.is_finite() or value < 0:
                raise ValueError(f"검사수치가 올바르지 않습니다: {code}={value}")


@dataclass(frozen=True)
class Cohort:
    cohort_id: str
    cancer: str
    slots: int | None


@dataclass(frozen=True)
class Criteria:
    age_min: int | None
    age_max: int | None
    ecog_max: int
    labs: Mapping[str, Decimal]          # 기준이 있는 항목만 담는다
    washout_weeks: int | None
    tissue_required: bool
    brain_allowed: str | None         # "treated" 허용, "none" 불허, None 미기재
    measurable_required: bool
    immunotherapy: bool
    hepatotoxicity: bool


@dataclass(frozen=True)
class Trial:
    trial_id: str
    cancer: str                          # 여러 암종은 "/"로 구분
    biomarker: str
    line: str
    status: str
    slots: int | None
    moa_category: str
    criteria: Criteria
    cohorts: tuple[Cohort, ...] = ()
    interaction_profile: str = ""        # 병용금기 프로파일 (A5)


@dataclass(frozen=True)
class ItemResult:
    layer: Layer
    item: str
    status: Status
    reason: str
    rule_id: str


@dataclass(frozen=True)
class TrialMatch:
    trial_id: str
    verdict: Verdict
    score: int
    slots: int | None
    operation: str | None             # 운영상 등록할 수 없는 이유
    items: tuple[ItemResult, ...]

    @property
    def unknown_items(self) -> tuple[ItemResult, ...]:
        return tuple(i for i in self.items if i.status is Status.NA)

    @property
    def display(self) -> str:
        n = len(self.unknown_items)
        return f"{self.verdict.value} · 미확인 {n}건" if n else self.verdict.value
