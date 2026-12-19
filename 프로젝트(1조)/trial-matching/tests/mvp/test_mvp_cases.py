"""MVP 6개 사례. 앞의 4개는 A3, 금기와 미인식 약물은 A5가 맡는다."""
import pytest

from trial_matching.domain.models import Verdict
from trial_matching.engines.matching.engine import match_trial
from trial_matching.infra.dataset import load_medications


@pytest.mark.parametrize("patient_id, trial_id, verdict, unknown, operation", [
    pytest.param("PT-A", "T004", Verdict.ELIGIBLE, 0, None, id="normal"),
    # 불충족이 운영 사유보다 먼저 판정되고, 운영 사유는 함께 표시된다
    pytest.param("PT-A", "T001", Verdict.NOT_ELIGIBLE, 0, "코호트 C(폐암) 슬롯 0", id="not-eligible"),
    pytest.param("PT-2341", "T001", Verdict.ELIGIBLE, 12, None, id="missing-values"),
    pytest.param("EX-T009", "T009", Verdict.NOT_OPEN, 0, "모집 마감", id="closed"),
])
def test_mvp_case(patients, tailored, trials, patient_id, trial_id, verdict, unknown, operation):
    everyone = {**patients, **{p.patient_id: p for p in tailored.values()}}
    match = match_trial(everyone[patient_id], trials[trial_id])
    assert (match.verdict, len(match.unknown_items), match.operation) == (verdict, unknown, operation)


def test_mvp_medications(data_dir, trials, screener):
    result = screener.screen(load_medications(data_dir)["PT-A"], trials["T004"].interaction_profile)
    levels = {line.text: line.level.value for line in result.lines}
    assert result.verdict.value == "FAIL"
    assert levels["클래리시드 500mg BID"] == "금지"
    assert levels["홍삼정 1포 QD"] == "검토"      # 미인식 약물


def test_missing_medications_are_not_a_pass(data_dir, screener):
    meds = load_medications(data_dir)
    empty = [p for p, m in meds.items() if m is None]
    assert len(empty) == 12
    assert {screener.screen(meds[p], "LOW").verdict.value for p in empty} == {"NOT_PROVIDED"}
