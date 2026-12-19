"""A1 읽기 규칙: 단위, 방향, 조건. 확실하지 않으면 값을 내지 않고 사람에게 넘긴다."""
from decimal import Decimal

import pytest

from trial_matching.rag.document import Section, read_document
from trial_matching.rag.extract import State, extract
from trial_matching.rag.values import FIELDS, clean, read_medication_rules

IN, OUT = Section.INCLUSION, Section.EXCLUSION


def read(name, text, section=IN):
    return FIELDS[name].read(clean(text), section)


@pytest.mark.parametrize("code, text, section, raw, value", [
    ("anc", "ANC ≥ 1,500/μL", IN, "1500", "1.5"),
    ("anc", "ANC ≥ 1.5 × 10⁹/L", IN, "1.5", "1.5"),
    ("anc", "절대호중구수 1,000/mm³ 미만", OUT, "1000", "1"),
    ("plt", "수혈 없이 혈소판 ≥ 100,000/μL", IN, "100000", "100"),
    ("plt", "ANC ≥ 1.5, 혈소판 ≥ 75 ×10³/μL", IN, "75", "75"),
    ("hb", "hemoglobin >= 90 g/L", IN, "90", "9"),
    ("hb", "혈색소 9.0 g/dL 이상", IN, "9.0", "9"),
    ("ast", "AST/ALT가 정상 상한치의 3배 이하", IN, "3", "3"),
    ("crcl", "CrCl ≥ 50 mL/min", IN, "50", "50"),
    ("lvef", "LVEF ≥ 50%", IN, "50", "50"),
    ("qtc", "QTcF > 470 ms", OUT, "470", "470"),
])
def test_units_are_converted_and_the_original_is_kept(code, text, section, raw, value):
    got = read(f"lab.{code}", text, section)
    assert got.problem is None
    assert (got.value.raw_value, got.value.value) == (Decimal(raw), Decimal(value))
    assert got.value.raw_unit


@pytest.mark.parametrize("name, text, section, why", [
    ("lab.anc", "ANC ≥ 1500", IN, "단위가 없음"),
    ("lab.anc", "ANC ≥ 1,000/mm3", OUT, "방향"),
    ("lab.hb", "혈색소 5.6 mmol/L 이상", IN, "읽지 못함"),
    ("lab.ast", "AST ≤ 40 U/L", IN, "바꿀 수 없음"),
    ("lab.ast", "AST ≤ 3 × ULN, ALT ≤ 2.5 × ULN", IN, "AST와 ALT"),
    ("lab.ast", "간전이 환자에서 AST/ALT ≤ 5 × ULN", IN, "일부 환자"),
    ("lab.bili", "총 빌리루빈 ≤ 1.5 mg/dL", IN, "바꿀 수 없음"),
    ("lab.bili", "직접 빌리루빈 ≤ 1.0 × ULN", IN, "총 빌리루빈 기준이 아님"),
    ("lab.crcl", "eGFR ≥ 60 mL/min/1.73m²", IN, "바꿔 쓰지 않음"),
    ("lab.crcl", "CrCl 또는 eGFR ≥ 50 mL/min", IN, "바꿔 쓰지 않음"),
    ("lab.qtc", "QTcB > 470 ms", OUT, "QTcB"),
    ("lab.qtc", "QTcF 남성 > 450 ms, 여성 > 470 ms", OUT, "일부 환자"),
    ("lab.qtc", "QTcF ≤ 470 ms (여성 480 ms 이하)", IN, "조건을 읽지 못함"),
    ("biomarker", "ALK 양성이 아닌 환자", IN, "부정"),
    ("biomarker", "patients without ALK fusion", IN, "부정"),
    ("biomarker", "PD-L1 CPS < 5", IN, "읽지 못함"),
    ("cancer", "위암이 아닌 환자", IN, "부정"),
    ("ecog", "ECOG < 2", IN, "읽지 못함"),
    ("ageMax", "만 19세 이상 75세 미만", IN, "읽지 못함"),
    ("line", "이전 치료 2회 이하", IN, "읽지 못함"),
    ("washout", "첫 투여 전 10일 이내 항암치료", OUT, "주 단위"),
])
def test_uncertain_text_gives_no_value(name, text, section, why):
    got = read(name, text, section)
    assert got.value is None
    assert why in got.problem


@pytest.mark.parametrize("name, text, section, why", [
    ("lab.anc", "ANC > 1,500/μL", IN, "경계값"),
    ("lab.qtc", "QTc > 470 ms", OUT, "보정 방법"),
    ("lab.bili", "총 빌리루빈 ≤ 1.5 × ULN (길버트 증후군은 3 × ULN 이하)", IN, "조건"),
    ("biomarker", "HER2 음성이며 PD-L1 CPS ≥ 5", IN, "여러 개"),
    ("immune", "자가면역질환 (갑상선염 제외)", OUT, "예외"),
])
def test_value_with_a_warning(name, text, section, why):
    got = read(name, text, section)
    assert got.value is not None
    assert why in got.problem


def test_egfr_gene_is_not_kidney_function():
    assert read("lab.crcl", "EGFR L858R 변이가 있는 환자") is None
    assert read("biomarker", "eGFR ≥ 60 mL/min/1.73m²") is None
    assert read("lab.hb", "HbA1c ≤ 8%") is None


def test_particles_after_english_terms():
    assert read("biomarker", "EGFR L858R을 가진 환자").value == ("EGFR L858R",)
    assert read("biomarker", "MSI-H인 환자").value == ("MSI-H/dMMR",)
    assert read_medication_rules("PPI는 금지")[0].rules == ("PPI",)


def test_cps_and_tps_are_kept_apart():
    assert read("biomarker", "PD-L1 CPS ≥ 5").value == ("PD-L1 CPS≥5",)
    assert read("biomarker", "PD-L1 TPS ≥ 50%").value == ("PD-L1 TPS≥50",)


def test_missing_criterion_is_not_filled_in():
    result = extract(read_document("선정기준\n- ANC ≥ 1,500/μL"))
    assert {f.field for f in result.fields if f.state is not State.ABSENT} == {"lab.anc"}


def test_conflicting_values_are_not_chosen():
    result = extract(read_document("선정기준\n- 혈소판 ≥ 100,000/μL\n- 혈소판 ≥ 75,000/μL"))["lab.plt"]
    assert (result.state, result.value, len(result.evidence)) == (State.CHECK, None, 2)
    assert "원문에 서로 다른 값이 있음" in result.reasons


@pytest.mark.parametrize("text, level, rules, problem", [
    ("강력한 CYP3A4 억제제 또는 유도제 금지", "prohibited", ("S3I", "S3D"), None),
    ("강력한 및 중등도 CYP3A4 억제제 금지", "prohibited", ("S3I", "M3I"), None),
    ("H2 차단제는 주의", "caution", ("H2",), None),
    ("강력한 CYP3A4 억제제 병용 가능", None, ("S3I",), "옮길 수 없음"),
    ("강력한 CYP3A4 억제제는 금지하지 않는다", "prohibited", ("S3I",), "부정"),
    ("강력한 CYP3A4 억제제와 중등도 CYP3A4 유도제 금지", "prohibited", ("S3I", "S3D", "M3D"), "짝"),
    ("클로로퀸 금지", "prohibited", (), "옮길 수 없음"),
    ("프로토콜 8.4절 참조", None, (), "원문 추가 필요"),
])
def test_medication_rules(text, level, rules, problem):
    (got,) = read_medication_rules(clean(text))
    assert (got.level, got.rules) == (level, rules)
    assert got.problem is None if problem is None else problem in got.problem
