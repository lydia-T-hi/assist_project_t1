"""v12와 같은 답을 내는지 확인한다. 07번은 사람의 정답이 아니라 v12의 출력이다."""
from dataclasses import replace
from decimal import Decimal

from trial_matching.domain.models import Brain, Status, Verdict
from trial_matching.engines.matching.engine import match_all, match_trial
from trial_matching.engines.matching.labs import LAB_RULES, margin
from trial_matching.infra.dataset import read_csv


def test_07_results_match_v12(data_dir, patients, trials):
    expected = [
        (r["patient"], r["trial"], int(r["rank"]), r["verdict"], int(r["score"]), int(r["slots"]),
         r["operation"], r["fail"], r["pending"])
        for r in read_csv(data_dir / "07_matching_expected_results.csv")]

    def reasons(m, *statuses):
        return " | ".join(f"{i.item}: {i.reason}" for i in m.items if i.status in statuses)

    actual = [
        (p.patient_id, m.trial_id, rank, m.verdict.value, m.score, m.slots, m.operation or "",
         reasons(m, Status.FAIL), reasons(m, Status.REVIEW, Status.ASK))
        for p in patients.values() for rank, m in enumerate(match_all(p, trials.values()), 1)]

    assert len(expected) == 91
    assert actual == expected


def test_07_items_match_v12_including_reason_text(data_dir, patients, trials):
    keys = ("patient", "trial", "layer", "item", "status", "reason")
    expected = [tuple(r[k] for k in keys) for r in read_csv(data_dir / "07_matching_expected_items.csv")]
    actual = [
        (p.patient_id, m.trial_id, i.layer.value, i.item, i.status.value, i.reason)
        for p in patients.values() for m in match_all(p, trials.values()) for i in m.items]

    assert len(expected) == 1454
    assert actual == expected


def test_v1_self_match(v1_rows, tailored, trials):
    assert len(v1_rows) == 40
    wrong = [(r["trial"], r["result"]) for r in v1_rows
             if match_trial(tailored[r["trial"]], trials[r["trial"]]).verdict.value != r["result"]]
    assert wrong == []


# ---------- V2: 09번에는 변형 이름만 있으므로 08번 맞춤 환자에서 입력을 다시 만든다 ----------

def _lab_value(name, rule, limit):
    sign = -1 if rule.at_least else 1
    if "QTcF 기준 +20" in name:
        return limit + 20
    if "LVEF 기준 −7" in name:
        return limit - 7
    if "크게 벗어남" in name:
        return limit * (1 + sign * Decimal("0.3"))
    if "경계" in name:
        return limit + sign * margin(rule, limit) / 2
    if "정상" in name:
        return limit * (1 - sign * Decimal("0.2"))
    assert "미입력" in name, name
    return None


def _vary(name, where, patient, trial):
    """(바꾼 환자, 확인할 항목)"""
    c = trial.criteria
    if name.startswith(("검사수치", "QTcF", "LVEF")):
        label = where.split()[1] if " " in where else name.split()[0]
        rule = next(r for r in LAB_RULES if r.label == label)
        labs = dict(patient.labs)
        value = _lab_value(name, rule, c.labs[rule.code])
        labs.pop(rule.code)
        if value is not None:
            labs[rule.code] = value
        return replace(patient, labs=labs), label
    if name.startswith("종양 불문"):
        other = None if "미상" in name else "KRAS G12C"
        return replace(patient, cancer="위암", biomarker=other), "바이오마커"
    changes = {
        "나이 하한 미달": ({"age": c.age_min - 1}, "나이"),
        "나이 상한 초과": ({"age": (c.age_max or 0) + 1}, "나이"),
        "ECOG 초과": ({"ecog": c.ecog_max + 1}, "ECOG"),
        "ECOG 미입력": ({"ecog": None}, "ECOG"),
        "바이오마커 미입력": ({"biomarker": None}, "바이오마커"),
        "washout 미충족": ({"last_tx_days": (c.washout_weeks or 1) * 7 - 3}, "Washout"),
        "washout 미입력": ({"last_tx_days": None}, "Washout"),
        "측정 병변 없음": ({"measurable": False}, "측정병변"),
        "미치료 뇌전이": ({"brain": Brain.UNTREATED}, "뇌전이"),
        "치료선: 재발/불응 환자": ({"line": "재발/불응"}, "치료선"),
        "유전자명 오타": ({"biomarker": "KRAD G12C"}, "바이오마커"),
    }
    change, item = next(v for k, v in changes.items() if name.startswith(k))
    return replace(patient, **change), item


def test_v2_variants(data_dir, tailored, trials):
    rows = read_csv(data_dir / "09_validation_V2_variants.csv")
    assert len(rows) == 1297
    wrong = []
    for r in rows:
        trial = trials[r["where"].split()[0]]
        patient, item = _vary(r["variant"], r["where"], tailored[trial.trial_id], trial)
        match = match_trial(patient, trial)
        got = "목록 없음" if match is None else next(i.status.value for i in match.items if i.item == item)
        if got != r["result"]:
            wrong.append((r["variant"], r["where"], r["result"], got))
    assert wrong == []


def test_v1_closed_trials_are_not_open(tailored, trials):
    for trial_id in ("T003", "T009"):
        assert match_trial(tailored[trial_id], trials[trial_id]).verdict is Verdict.NOT_OPEN
