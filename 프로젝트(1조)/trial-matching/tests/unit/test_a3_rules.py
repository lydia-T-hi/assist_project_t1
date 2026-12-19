from dataclasses import replace
from decimal import Decimal

import pytest

from trial_matching.domain.contracts import CriteriaSnapshot, NotApprovedError
from trial_matching.domain.models import Brain, Immune, Patient, Status, Verdict, Viral
from trial_matching.engines.matching import agent, biomarker, cancer, labs
from trial_matching.engines.matching.engine import match_all, match_trial

OPTIONAL = ("biomarker", "line", "age", "ecog", "brain", "measurable", "viral", "immune", "last_tx_days", "tissue")


def status_of(match, item):
    return next(i.status for i in match.items if i.item == item)


# ---------- 원칙 ----------

def test_removing_any_value_never_creates_a_fail(patients, tailored, trials):
    for p in [*patients.values(), *tailored.values()]:
        variants = [replace(p, **{f: None}) for f in OPTIONAL]
        variants += [replace(p, labs={k: v for k, v in p.labs.items() if k != code}) for code in p.labs]
        before = {m.trial_id: m for m in match_all(p, trials.values())}
        for v in variants:
            for m in match_all(v, trials.values()):
                old = before.get(m.trial_id)
                new = {i.item for i in m.items if i.status is Status.FAIL}
                assert old is None or new <= {i.item for i in old.items if i.status is Status.FAIL}


def test_patient_with_only_cancer_is_never_rejected(trials):
    for m in match_all(Patient("x", "폐암"), trials.values()):
        assert m.verdict is not Verdict.NOT_ELIGIBLE


def test_result_does_not_depend_on_trial_order(patients, trials):
    for p in patients.values():
        assert match_all(p, trials.values()) == match_all(p, reversed(list(trials.values())))


def test_unknown_count_is_shown(patients, trials):
    assert match_trial(patients["PT-2341"], trials["T001"]).display == "등록 가능 · 미확인 12건"
    assert match_trial(patients["PT-A"], trials["T004"]).display == "등록 가능"


# ---------- 승인 ----------

def test_agent_requires_approved_and_unchanged_criteria(patients, trials):
    p, draft = patients["PT-A"], CriteriaSnapshot("v1", tuple(trials.values()))
    with pytest.raises(NotApprovedError):
        agent.run("r1", p, draft)
    approved = draft.approve()
    changed = (replace(approved.trials[0], slots=99), *approved.trials[1:])
    with pytest.raises(NotApprovedError):
        agent.run("r1", p, replace(approved, trials=changed))
    a, b = agent.run("r1", p, approved), agent.run("r2", p, approved)
    assert (a.input_hash, a.result, a.evidence) == (b.input_hash, b.result, b.evidence)
    assert a.criteria_version == "v1" and all(e["rule_id"] for e in a.evidence)


# ---------- 검사수치 경계 ----------

@pytest.mark.parametrize("code, limit, value, expected", [
    ("hb", "9", "9", "PASS"), ("hb", "9", "8.99", "REVIEW"), ("hb", "9", "8.1", "REVIEW"), ("hb", "9", "8.09", "FAIL"),
    ("ast", "2.5", "2.5", "PASS"), ("ast", "2.5", "2.75", "REVIEW"), ("ast", "2.5", "2.76", "FAIL"),
    ("bili", "1.5", "1.65", "REVIEW"), ("bili", "1.5", "1.651", "FAIL"),
    ("lvef", "50", "45", "REVIEW"), ("lvef", "50", "44.9", "FAIL"),
    ("qtc", "470", "480", "REVIEW"), ("qtc", "470", "481", "FAIL"),
])
def test_lab_boundaries(code, limit, value, expected):
    rule = next(r for r in labs.LAB_RULES if r.code == code)
    assert labs.judge(rule, Decimal(value), Decimal(limit)).status.value == expected


# ---------- 바이오마커 ----------

@pytest.mark.parametrize("patient, criterion, expected", [
    ("KRAS", "KRAS G12C", "REVIEW"), ("KRAS 변이", "KRAS G12C", "REVIEW"), ("KRAS G12D", "KRAS G12C", "FAIL"),
    ("BRAF V600E", "BRAF V600", "PASS"), ("BRAF V600", "BRAF V600E", "REVIEW"),
    ("NRAS Q61K", "RAS 야생형", "FAIL"), ("KRAS 야생형, NRAS Q61K", "RAS 야생형", "FAIL"),
    ("PD-L1 CPS 5", "PD-L1 CPS≥5", "PASS"), ("PD-L1 CPS 4", "PD-L1 CPS≥5", "FAIL"),
    ("PD-L1 TPS 50", "PD-L1 CPS≥5", "REVIEW"), ("PD-L1+", "PD-L1 CPS≥5", "REVIEW"),
    ("HR+, HER2-", "HR+/HER2-", "PASS"), ("HR+", "HR+/HER2-", "REVIEW"), ("HR+, HER2+", "HR+/HER2-", "FAIL"),
    ("PD-L1+", "TMB-H/PD-L1+", "PASS"), ("dMMR", "MSI-H/dMMR", "PASS"), ("MSS", "MSI-H/dMMR", "FAIL"),
    ("EGFR L858R", "EGFR ex19del/L858R", "PASS"), ("EGFR T790M", "EGFR ex19del/L858R", "FAIL"),
    ("HER2 2+", "HER2+", "REVIEW"), ("HER2-low", "HER2+", "FAIL"), ("HER2 음성", "HER2+", "FAIL"),
    ("FGFR2 융합", "FGFR2b 과발현", "FAIL"), ("HRD+", "HR+/HER2-", "FAIL"),
    ("KRAD G12C", "KRAS G12C", "REVIEW"), ("검사 중", "KRAS G12C", "ASK"),
    ("", "KRAS G12C", "ASK"), ("", "없음(전체)", "PASS"),
])
def test_biomarkers(patient, criterion, expected):
    assert biomarker.evaluate(patient, criterion)[0].value == expected


# ---------- 암종, 치료선, Hard-stop ----------

def test_cancer_hierarchy(tailored, trials):
    base = tailored["T004"]
    child = match_trial(replace(base, cancer="비소세포폐암"), trials["T004"])
    broad = match_trial(replace(base, cancer="고형암"), trials["T004"])
    assert status_of(child, "암종") is Status.PASS
    assert status_of(broad, "암종") is Status.REVIEW
    assert match_trial(replace(base, cancer="혈액암"), trials["T019"]) is None
    with pytest.raises(cancer.UnknownCancerError):
        match_trial(replace(base, cancer="폐암종"), trials["T004"])


@pytest.mark.parametrize("trial_id, line, expected", [
    ("T001", "3차", "PASS"), ("T004", "3차", "FAIL"), ("T004", "재발/불응", "REVIEW"),
    ("T023", "2차", "REVIEW"), ("T023", "1차", "FAIL"), ("T006", "2차", "REVIEW"), ("T006", None, "ASK"),
])
def test_lines(tailored, trials, trial_id, line, expected):
    match = match_trial(replace(tailored[trial_id], line=line), trials[trial_id])
    assert status_of(match, "치료선").value == expected


@pytest.mark.parametrize("trial_id, change, item, expected", [
    ("T004", {"brain": Brain.LEPTOMENINGEAL}, "뇌전이", "FAIL"),
    ("T040", {"brain": Brain.TREATED}, "뇌전이", "FAIL"),
    ("T004", {"viral": Viral.HBV_ACTIVE}, "바이러스", "FAIL"),
    ("T007", {"viral": Viral.HBV_ACTIVE}, "바이러스", "REVIEW"),
    ("T004", {"viral": Viral.HCV}, "바이러스", "REVIEW"),
    ("T007", {"immune": Immune.AUTOIMMUNE}, "면역·이식", "FAIL"),
    ("T040", {"immune": Immune.TRANSPLANT}, "면역·이식", "FAIL"),
    ("T004", {"immune": Immune.AUTOIMMUNE}, "면역·이식", "REVIEW"),
    ("T001", {"tissue": False}, "조직", "REVIEW"),
])
def test_hard_stops_and_tissue(tailored, trials, trial_id, change, item, expected):
    match = match_trial(replace(tailored[trial_id], **change), trials[trial_id])
    assert status_of(match, item).value == expected


def test_operation_reasons(tailored, trials):
    p, t = tailored["T004"], trials["T004"]
    assert match_trial(p, replace(t, slots=None)).operation == "슬롯 미입력"
    assert match_trial(p, replace(t, slots=0)).operation == "잔여 슬롯 0"
    assert match_trial(replace(p, ecog=3), replace(t, slots=0)).verdict is Verdict.NOT_ELIGIBLE


@pytest.mark.parametrize("bad", [{"age": -1}, {"ecog": 9}, {"last_tx_days": -3}, {"labs": {"anc": Decimal(-1)}},
                                 {"labs": {"abc": Decimal(1)}}, {"labs": {"anc": Decimal("NaN")}}])
def test_invalid_input_is_rejected(bad):
    with pytest.raises(ValueError):
        Patient("x", "폐암", **bad)
