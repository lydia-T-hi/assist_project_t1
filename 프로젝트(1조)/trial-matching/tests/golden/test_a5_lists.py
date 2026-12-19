"""11번 시험 목록 1,155줄 (합성 자료). 정답은 선택한 성분에 규칙을 적용해 만든 값이다."""
from collections import Counter

import pytest

from trial_matching.infra.dataset import read_csv

GOLD = {"prohibited": "금지", "caution": "주의", "permitted": "허용"}


@pytest.fixture(scope="module")
def compared(data_dir, screener):
    return [(r, screener.screen(r["text"], r["profile"]).lines[0]) for r in read_csv(data_dir / "11_ddi_test_lists.csv")]


def test_no_dangerous_auto_permit(compared):
    assert len(compared) == 1155
    assert [r["text"] for r, line in compared if r["gold"] != "permitted" and line.level.value == "허용"] == []


def test_every_prohibited_line_is_caught(compared):
    """금지로 확정하거나 검토로 보낸다. 검토로 간 줄은 짧은 약어뿐이어야 한다."""
    prohibited = [(r, line) for r, line in compared if r["gold"] == "prohibited"]
    assert Counter(line.level.value for _, line in prohibited) == {"금지": 211, "검토": 25}
    assert {r["scenario"] for r, line in prohibited if line.level.value == "검토"} == {"abbr"}


def test_never_resolves_to_a_wrong_ingredient(compared):
    wrong = [(r["text"], f.resolution.composition) for r, line in compared for f in line.findings
             if r["gold_ingredient"] and f.resolution.composition not in (None, frozenset([r["gold_ingredient"]]))]
    # 트리암시놀론은 식약처 등록부에만 있어 한글 이름이 키가 된다
    assert {w for w in wrong if w[1] != frozenset(["dur:트리암시놀론"]) or "트리암시놀론" not in w[0]} == set()


def test_known_differences_from_the_answer_key(compared):
    """정답보다 엄격한 쪽으로만 다르다. 건수가 달라지면 원인을 확인한다."""
    differ = Counter((GOLD[r["gold"]], line.level.value) for r, line in compared if GOLD[r["gold"]] != line.level.value)
    assert differ == {("금지", "검토"): 25, ("주의", "검토"): 3, ("주의", "금지"): 10, ("허용", "검토"): 44}
    stricter = {line.findings[0].name for r, line in compared if (r["gold"], line.level.value) == ("caution", "금지")}
    assert stricter == {"Efavirenz", "에파비렌즈", "Phenobarbital", "페노바르비탈"}   # FDA 중등도, 초기 시연표 강력
    over = {line.findings[0].name for r, line in compared if (r["gold"], line.level.value) == ("permitted", "검토")}
    assert over == {"홍삼정", "무코스타", "우루사"}
