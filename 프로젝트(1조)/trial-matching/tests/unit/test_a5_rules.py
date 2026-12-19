import re

import pytest

from trial_matching.domain.contracts import CriteriaSnapshot, NotApprovedError
from trial_matching.engines.ddi import agent
from trial_matching.engines.ddi.engine import Level, ListVerdict, UnknownProfileError
from trial_matching.engines.ddi.names import distance, extract_names
from trial_matching.knowledge import agent as knowledge_agent


def level(screener, text, profile="CYP3A_SUB"):
    return screener.screen(text, profile).lines[0].level.value


# ---------- 목록 판정 ----------

@pytest.mark.parametrize("text, verdict", [
    ("Metformin 500mg BID\nItraconazole 200mg\n홍삼정 1포", "FAIL"),
    ("Metformin 500mg BID\n홍삼정 1포\nDiltiazem 90mg", "REVIEW"),
    ("Metformin 500mg BID\nDiltiazem 90mg", "CONDITIONAL"),
    ("Metformin 500mg BID", "PASS"), ("복용약 없음", "PASS"), ("none", "PASS"),
    (None, "NOT_PROVIDED"), ("", "NOT_PROVIDED"), (" \n ", "NOT_PROVIDED"), ("500mg BID", "REVIEW"),
])
def test_list_verdict(screener, text, verdict):
    assert screener.screen(text, "CYP3A_SUB").verdict.value == verdict


def test_unknown_profile_is_an_error(screener):
    for profile in ("", "NEW_TYPE"):
        with pytest.raises(UnknownProfileError):
            screener.screen("Metformin", profile)


# ---------- 한 줄에 섞인 내용을 버리지 않는다 ----------

@pytest.mark.parametrize("text, names", [
    ("타이레놀정500밀리그램(아세트아미노펜)", ["타이레놀정", "아세트아미노펜"]),
    ("Aspirin 100mg QD, Itraconazole 200mg BID", ["Aspirin", "Itraconazole"]),
    ("Aspirin 100mg Itraconazole 200mg 식후 30분", ["Aspirin", "Itraconazole"]),
    ("Amlodipine/Valsartan 5/160mg 1일 1회 1정씩", ["Amlodipine", "Valsartan"]),
    ("1. Metformin 1,000mg PO BID x 7 days", ["Metformin"]), ("프레드니솔론 5mg 정 1T", ["프레드니솔론"]),
    ("St. John's wort 1T BID", ["St. John's wort"]), ("오메가3 1C QD", ["오메가3"]),
])
def test_extract_names(text, names):
    assert [n for n, _ in extract_names(text)] == names


@pytest.mark.parametrize("text", [
    "Aspirin 100mg, Itraconazole 200mg", "Aspirin 100mg Itraconazole 200mg", "Aspirin (Itraconazole)",
    "Aspirin+Itraconazole", "Aspirin / Itraconazole", "Aspirin & 스포라녹스 1C"])
def test_second_drug_on_a_line_is_judged(screener, text):
    assert level(screener, text) == "금지"


# ---------- J1 이름 인식 ----------

@pytest.mark.parametrize("text, method, key", [
    ("Biaxin 500mg", "정확 일치", "clarithromycin"), ("Clarithromycine", "접미사 제거 후 일치|유사도", "clarithromycin"),
    ("Metformin HCl", "접미사 제거 후 일치", "metformin"), ("소론도정 5mg", "접미사 제거 후 일치", "prednisolone"),
    ("Hydrocort", "고유 접두어", "hydrocortisone"), ("Clari", "약어의 신뢰도가 낮음", None),
    ("Predniso", "약어의 후보가 여럿", None), ("Xyzamab 10mg", "미인식", None), ("마이카민", "정확 일치", "micafungin"),
])
def test_name_resolution(screener, text, method, key):
    r = screener.screen(text, "LOW").lines[0].findings[0].resolution
    assert re.fullmatch(method, r.method)
    assert r.composition == (frozenset([key]) if key else None)


@pytest.mark.parametrize("name", ["nifedipine", "nicardipine", "hydroxyzine", "hydralazine", "cyclophosphamide", "cyclobenzaprine", "triamcinolone", "budesonide", "fludrocortisone", "temsirolimus", "simvastatin", "lovastatin", "pravastatin", "levocetirizine", "citalopram", "dexlansoprazole", "fosaprepitant", "darunavir", "lopinavir", "clindamycin", "roxithromycin", "josamycin", "rifabutin", "rifaximin", "rifapentine", "methimazole", "oxcarbazepine", "eslicarbazepine", "fosphenytoin", "tofacitinib", "leflunomide", "dabigatran", "edoxaban", "enoxaparin", "nizatidine", "ranitidine", "domperidone", "moxifloxacin", "ofloxacin", "norfloxacin", "sulfasalazine", "mercaptopurine", "carvedilol", "bisacodyl"])
def test_real_drug_outside_the_knowledge_base_is_not_mistaken(screener, name):
    """지식베이스에 없는 실제 약을 이름이 비슷한 다른 약으로 확정하면 안 된다."""
    assert screener.screen(name, "LOW").verdict is ListVerdict.REVIEW


def test_one_syllable_difference_is_not_accepted_in_korean(kb_without_telithromycin):
    """지식 축소 분석에서 나온 사고: 텔리트로마이신이 에리트로마이신으로 채택됨 (유사도 0.857)."""
    finding = kb_without_telithromycin.screen("텔리트로마이신 1정", "CYP3A_SUB").lines[0].findings[0]
    assert finding.level is Level.REVIEW


def test_typo_close_to_two_drugs_is_not_accepted(screener):
    """prednisolne은 prednisolone(0.917)과 prednisone(0.909) 모두에 가깝다."""
    r = screener.screen("Prednisolne 5mg", "LOW").lines[0].findings[0].resolution
    assert r.composition is None and r.confidence > 0.85
    assert {frozenset(["prednisolone"]), frozenset(["prednisone"])} <= set(r.candidates)


def test_distance_counts_transposition_once():
    assert (distance("asiprin", "aspirin"), distance("abc", "abc"), distance("abc", "")) == (1, 0, 3)


# ---------- J3, J4 ----------

@pytest.mark.parametrize("text, profile, expected", [
    ("자몽주스", "CYP3A_SUB", "주의"), ("와파린", "IMMUNE_COAG", "주의"), ("오메프라졸", "CYP3A_ACID", "금지"),
    ("파모티딘", "CYP3A_ACID", "주의"), ("Escitalopram", "CYP3A_QT", "주의"), ("Itraconazole", "CHEMO", "주의"),
    ("캘코트", "IMMUNE", "금지"), ("캘코트", "CYP3A_SUB", "허용"),
    ("트리암시놀론", "IMMUNE", "금지"),        # 평가된 적 없지만 약효분류와 성분명이 모두 스테로이드
    ("에피네프린", "IMMUNE", "검토"),          # 부신호르몬제 분류지만 스테로이드가 아님
    ("부데소니드", "IMMUNE", "검토"), ("템시롤리무스", "IMMUNE", "검토"), ("토파시티닙", "IMMUNE", "검토"),
    ("시메티딘", "CYP3A_ACID", "검토"),        # H2 차단제지만 지식베이스에 계열이 비어 있음
    ("덱사메타손 점안액", "IMMUNE", "검토"), ("프레드니솔론 연고", "IMMUNE", "검토"),
    ("와파린", "LOW", "허용"), ("홍삼정", "LOW", "검토"),
])
def test_relations(screener, text, profile, expected):
    assert level(screener, text, profile) == expected


def test_no_steroid_in_the_register_is_permitted_for_immunotherapy(kb, screener):
    steroid = re.compile(r"프레드니|메타손|코르티손|트리암시놀론|부데소니드|플루티카손|클로베타솔|데소니드|시클레소니드")
    names = [i.name for i in kb.ingredients.values() if steroid.search(i.name)]
    assert len(names) >= 12
    assert [n for n in names if level(screener, n, "IMMUNE") == "허용"] == []


def test_alternatives_are_permitted_for_the_same_trial(kb, screener):
    finding = screener.screen("Clarithromycin 500mg", "CYP3A_QT").lines[0].findings[0]
    assert finding.alternatives == ()             # 아지트로마이신, 레보플록사신은 QT 주의
    assert screener.screen("Clarithromycin", "CYP3A_SUB").lines[0].findings[0].alternatives == ("azithromycin", "levofloxacin")


def test_answer_key_is_not_loaded_as_knowledge(kb):
    assert "triamcinolone" not in kb.names


# ---------- 에이전트 ----------

def test_agents_use_the_common_format(trials, kb, screener):
    draft = CriteriaSnapshot("v1", tuple(trials.values()))
    with pytest.raises(NotApprovedError):
        agent.run("r1", "Aspirin", draft, screener)
    criteria, meds = draft.approve(), "클래리시드 500mg BID\n홍삼정 1포 QD"
    a, b = agent.run("r1", meds, criteria, screener), agent.run("r2", meds, criteria, screener)
    assert (a.input_hash, a.result, a.evidence) == (b.input_hash, b.result, b.evidence)
    assert a.kb_version == kb.version and len(a.result) == 40
    assert all(e["rule_ids"] and e["reasons"] for e in a.evidence)
    assert agent.run("r3", None, criteria, screener).needs_review == ({"reason": "복용약 정보 없음"},)

    info = knowledge_agent.run("r4", ["clarithromycin", "dur:트리암시놀론", "없는약"], kb)
    assert {e["source"] for e in info.evidence} == {"시연용 KB", "FDA 예시표", "초기 시연표"}
    assert [n["ingredient"] for n in info.needs_review] == ["없는약", "dur:트리암시놀론"]
