"""A3 적합성 판정 엔진 (03_판정기준.md 2절). 같은 입력이면 항상 같은 결과를 낸다."""
from __future__ import annotations

import re
from collections.abc import Iterable

from trial_matching.domain.models import (
    Brain,
    Immune,
    ItemResult,
    Layer,
    Patient,
    Status,
    Trial,
    TrialMatch,
    Verdict,
    Viral,
)
from trial_matching.engines.matching import biomarker, cancer, labs
from trial_matching.engines.matching.cancer import Relation

ENGINE_VERSION = "a3-0.1.0"

# (충족 점수, 확인 필요 점수). 정렬에만 쓰고 판정에는 쓰지 않는다.
_SCORES = {"암종": (10, 5), "바이오마커": (40, 20), "치료선": (20, 10), "나이": (15, 0), "ECOG": (15, 0)}
_ORDER = (Verdict.ELIGIBLE, Verdict.NEEDS_CHECK, Verdict.NOT_ELIGIBLE, Verdict.NOT_OPEN)
_RELAPSED = "재발/불응"
_MAINTENANCE = "유지"


def _item(layer: Layer, name: str, status: Status, reason: str, rule: str) -> ItemResult:
    return ItemResult(layer, name, status, reason, rule)


# ---------- 기준 항목 ----------

def _cancer_item(patient: Patient, trial: Trial) -> ItemResult | None:
    """암종이 맞지 않으면 None (후보가 아님)."""
    terms, agnostic = cancer.trial_terms(trial.cancer)
    rel, term = cancer.best_relation(patient.cancer, terms)
    if rel is Relation.NONE:
        return None
    name = cancer.label(patient.cancer)
    if agnostic:
        status = Status.PASS
        reason = f"종양 불문(tumor-agnostic) · {name} · 바이오마커 {trial.biomarker} 확인 시 대상"
    elif rel is Relation.BROADER:
        status, reason = Status.REVIEW, f"{name} → 시험 기준 {term}, 세부 유형 확인"
    elif trial.cohorts and _cohort(patient, trial) is None:
        status, reason = Status.FAIL, f"{name} 코호트 없음"
    elif rel is Relation.CHILD:
        status, reason = Status.PASS, f"{name} ⊂ 시험 기준 {term}"
    else:
        status, reason = Status.PASS, f"{name} 포함"
    return _item(Layer.CRITERIA, "암종", status, reason, "A3-CANCER")


def _line_item(patient: Patient, trial: Trial) -> ItemResult:
    need, have = trial.line, patient.line
    numeric = re.fullmatch(r"(\d+)차( 이상)?", need)
    have_n = re.fullmatch(r"(\d+)차(?: 이상)?", have or "")
    mismatch = f"기준 {need} · 환자 {have}"

    if not have:
        status, reason = Status.ASK, "미입력 → 확인 필요"
    elif have == need:
        status, reason = Status.PASS, f"{need} 충족"
    elif need == _MAINTENANCE:
        status, reason = Status.REVIEW, "유지요법 대상 여부 확인"
    elif need == _RELAPSED:
        relapsed_likely = have_n and int(have_n[1]) >= 2
        status = Status.REVIEW if relapsed_likely else Status.FAIL
        reason = f"{mismatch} → 재발/불응 여부 확인" if relapsed_likely else mismatch
    elif numeric and have == _RELAPSED:
        status, reason = Status.REVIEW, f"{mismatch} → 이전 치료 차수 확인"
    elif numeric and have_n:
        need_n, n = int(numeric[1]), int(have_n[1])
        ok = n >= need_n if numeric[2] else n == need_n
        status, reason = (Status.PASS, f"{need} 충족") if ok else (Status.FAIL, mismatch)
    elif numeric and have == _MAINTENANCE:
        status, reason = Status.FAIL, mismatch
    else:
        status, reason = Status.REVIEW, f"{mismatch} → 해석 필요"
    return _item(Layer.CRITERIA, "치료선", status, reason, "A3-LINE")


def _age_item(patient: Patient, trial: Trial) -> ItemResult:
    lo, hi = trial.criteria.age_min, trial.criteria.age_max
    limit = " ".join(t for t in (f"{lo}세 이상" if lo is not None else "", f"{hi}세 이하" if hi is not None else "") if t)
    if patient.age is None:
        status, reason = Status.ASK, "미입력 → 확인 필요"
    elif (lo is not None and patient.age < lo) or (hi is not None and patient.age > hi):
        status, reason = Status.FAIL, f"{patient.age}세 → 기준 {limit} 불충족"
    else:
        status, reason = Status.PASS, f"{patient.age}세 ({limit or '제한 없음'})"
    return _item(Layer.CRITERIA, "나이", status, reason, "A3-AGE")


def _ecog_item(patient: Patient, trial: Trial) -> ItemResult:
    limit = f"기준 0–{trial.criteria.ecog_max}"
    if patient.ecog is None:
        status, reason = Status.ASK, "미입력 → 확인 필요"
    elif patient.ecog <= trial.criteria.ecog_max:
        status, reason = Status.PASS, f"{patient.ecog} ({limit})"
    else:
        status, reason = Status.FAIL, f"{patient.ecog} → {limit} 불충족"
    return _item(Layer.CRITERIA, "ECOG", status, reason, "A3-ECOG")


# ---------- Hard-stop ----------

_UNKNOWN = (Status.NA, "미확인")


def _brain(patient: Patient, trial: Trial) -> tuple[Status, str]:
    if patient.brain is None:
        return _UNKNOWN
    if patient.brain is Brain.NONE:
        return Status.PASS, "없음"
    if patient.brain is Brain.LEPTOMENINGEAL:
        return Status.FAIL, "연수막 전이"
    if patient.brain is Brain.UNTREATED:
        return Status.FAIL, "미치료·증상성 뇌전이"
    if trial.criteria.brain_allowed == "treated":
        return Status.PASS, "치료 후 안정 → 허용"
    if trial.criteria.brain_allowed is None:
        return Status.REVIEW, "치료 후 안정 · 과제 기준 미기재 → 확인 필요"
    return Status.FAIL, "뇌전이 이력 → 과제 불허"


def _measurable(patient: Patient, trial: Trial) -> tuple[Status, str]:
    if patient.measurable is None:       # v12: 요구하지 않는 과제라도 값이 없으면 미확인
        return _UNKNOWN
    if not trial.criteria.measurable_required:
        return Status.PASS, "측정 병변 불요"
    return (Status.PASS, "있음") if patient.measurable else (Status.FAIL, "측정 병변 없음")


def _viral(patient: Patient, trial: Trial) -> tuple[Status, str]:
    if patient.viral is None:
        return _UNKNOWN
    if patient.viral is Viral.HBV_ACTIVE and trial.criteria.hepatotoxicity:
        return Status.FAIL, "활동성 HBV · 간독성 우려 과제"
    return {
        Viral.NEGATIVE: (Status.PASS, "음성"),
        Viral.HBV_CONTROLLED: (Status.REVIEW, "HBV 조절 중 → HBV DNA 확인"),
        Viral.HBV_ACTIVE: (Status.REVIEW, "활동성 HBV → 확인 필요"),
        Viral.HCV: (Status.REVIEW, "HCV → 확인 필요"),
        Viral.HIV_CONTROLLED: (Status.REVIEW, "HIV 조절 중 → 확인 필요"),
    }[patient.viral]


def _immune(patient: Patient, trial: Trial) -> tuple[Status, str]:
    if patient.immune is None:
        return _UNKNOWN
    if patient.immune is Immune.NONE:
        return Status.PASS, "해당 없음"
    name = "자가면역질환(전신치료)" if patient.immune is Immune.AUTOIMMUNE else "이식 이력"
    if trial.criteria.immunotherapy or trial.moa_category == "Cell":
        return Status.FAIL, f"{name} · 면역요법·세포치료 과제"
    return Status.REVIEW, f"{name} → 확인 필요"


def _hard_stops(patient: Patient, trial: Trial) -> list[ItemResult]:
    checks = (("뇌전이", _brain, "A3-BRAIN"), ("측정병변", _measurable, "A3-MEASURABLE"),
              ("바이러스", _viral, "A3-VIRAL"), ("면역·이식", _immune, "A3-IMMUNE"))
    return [_item(Layer.HARD_STOP, name, *check(patient, trial), rule) for name, check, rule in checks]


# ---------- 일정, 운영 ----------

def _schedule(patient: Patient, trial: Trial) -> list[ItemResult]:
    out = []
    weeks = trial.criteria.washout_weeks
    if weeks is not None:
        days = patient.last_tx_days
        if days is None:
            status, reason = Status.NA, f"마지막 치료일 미확인 (기준 {weeks}주)"
        elif days >= weeks * 7:
            status, reason = Status.PASS, f"{days}일 경과 (기준 {weeks}주)"
        else:
            status, reason = Status.REVIEW, f"{weeks * 7 - days}일 뒤 충족 (기준 {weeks}주)"
        out.append(_item(Layer.SCHEDULE, "Washout", status, reason, "A3-WASHOUT"))
    if trial.criteria.tissue_required:
        status, reason = {
            None: (Status.NA, "조직 요건 있음 · 미확인"),
            True: (Status.PASS, "보관 조직 있음"),
            False: (Status.REVIEW, "보관 조직 없음 → 생검 필요"),
        }[patient.tissue]
        out.append(_item(Layer.SCHEDULE, "조직", status, reason, "A3-TISSUE"))
    return out


def _cohort(patient: Patient, trial: Trial):
    matches = (Relation.SAME, Relation.CHILD)
    return next((c for c in trial.cohorts if cancer.relation(patient.cancer, c.cancer) in matches), None)


def _operation(patient: Patient, trial: Trial) -> tuple[int | None, str | None]:
    """(환자에게 해당하는 잔여 자리, 등록할 수 없는 이유)"""
    cohort = _cohort(patient, trial)
    slots = cohort.slots if cohort else trial.slots
    if trial.status != "open":
        return slots, "모집 마감"
    if slots is None:
        return slots, "슬롯 미입력"
    if slots <= 0:
        return slots, f"코호트 {cohort.cohort_id}({cohort.cancer}) 슬롯 0" if cohort else "잔여 슬롯 0"
    return slots, None


# ---------- 최종 판정 ----------

def _verdict(items: Iterable[ItemResult], operation: str | None) -> Verdict:
    statuses = {i.status for i in items}
    if Status.FAIL in statuses:
        return Verdict.NOT_ELIGIBLE
    if operation:
        return Verdict.NOT_OPEN
    if statuses & {Status.REVIEW, Status.ASK}:
        return Verdict.NEEDS_CHECK
    return Verdict.ELIGIBLE


def _score(items: Iterable[ItemResult]) -> int:
    total = 0
    for i in items:
        if i.layer is Layer.CRITERIA:
            full, partial = _SCORES[i.item]
            total += full if i.status is Status.PASS else partial if i.status is Status.REVIEW else 0
    return total


def match_trial(patient: Patient, trial: Trial) -> TrialMatch | None:
    """후보가 아니면 None."""
    cancer_item = _cancer_item(patient, trial)
    if cancer_item is None:
        return None
    marker_status, marker_reason = biomarker.evaluate(patient.biomarker, trial.biomarker)
    if marker_status is Status.FAIL and cancer.trial_terms(trial.cancer)[1]:
        return None                      # 종양 불문 과제는 바이오마커가 맞아야 후보
    items = (
        cancer_item,
        _item(Layer.CRITERIA, "바이오마커", marker_status, marker_reason, "A3-BIOMARKER"),
        _line_item(patient, trial), _age_item(patient, trial), _ecog_item(patient, trial),
        *_hard_stops(patient, trial),
        *labs.evaluate(patient.labs, trial.criteria.labs),
        *_schedule(patient, trial),
    )
    slots, operation = _operation(patient, trial)
    return TrialMatch(trial.trial_id, _verdict(items, operation), _score(items), slots, operation, items)


def match_all(patient: Patient, trials: Iterable[Trial]) -> list[TrialMatch]:
    """모든 후보를 판정 분류, 점수, 잔여 자리, 과제 번호 순으로 정렬한다."""
    found = [m for m in (match_trial(patient, t) for t in trials) if m is not None]
    return sorted(found, key=lambda m: (_ORDER.index(m.verdict), -m.score, -(m.slots or 0), m.trial_id))
