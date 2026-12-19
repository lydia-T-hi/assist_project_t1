"""A1 골든 시험: 10번 정답표와 새 표현 문서 (합성 자료 기준).

새 표현 문서의 정답은 추출 코드를 처음 실행하기 전에 정했다. 시험이 실패해도 정답을 고치지 않는다.
"""
import hashlib
import json
from pathlib import Path

import pytest

from trial_matching.rag.document import read_document
from trial_matching.rag.evaluate import evaluate
from trial_matching.rag.extract import State, extract
from trial_matching.rag.retrieval import Bm25Retriever
from trial_matching.rag.values import FIELDS

NEW_WORDING = Path(__file__).resolve().parents[2] / "eval" / "data" / "a1_new_wording.json"
FROZEN = "84ed7c8931c524dd9c1e89f45197e8935c981fbf4a328f5da12557081894c067"      # 줄바꿈을 LF로 통일한 값


@pytest.fixture(scope="module")
def examples(data_dir):
    return json.loads((data_dir / "10_irb_examples.json").read_text(encoding="utf-8-sig"))


@pytest.fixture(scope="module")
def new_wording():
    return json.loads(NEW_WORDING.read_text(encoding="utf-8"))


@pytest.fixture(scope="module")
def everything(examples, new_wording):
    return examples + new_wording


def _totals(scores):
    return tuple(sum(getattr(s, k) for s in scores.values()) for k in ("correct", "gold", "predicted"))


def test_given_examples(examples):
    scores = evaluate(examples)
    assert len(examples) == 5
    assert _totals(scores) == (83, 83, 83), [s.errors for s in scores.values()]


def test_new_wording(new_wording):
    text = NEW_WORDING.read_bytes().replace(b"\r\n", b"\n")
    assert hashlib.sha256(text).hexdigest() == FROZEN, "정답을 바꾸면 안 됩니다"
    scores = evaluate(new_wording)
    assert _totals(scores) == (56, 56, 56), [s.errors for s in scores.values()]


def test_administrative_lines_are_dropped(everything):
    for e in everything:
        assert len(read_document(e["text"]).dropped_lines) == e["gold"]["dropped"], e["id"]


def test_every_value_is_linked_to_the_original_lines(everything):
    linked = 0
    for e in everything:
        lines = e["text"].replace("\r\n", "\n").split("\n")
        for field in extract(read_document(e["text"])).fields:
            assert bool(field.evidence) == (field.state is not State.ABSENT), (e["id"], field)
            for ev in field.evidence:
                original = " ".join(" ".join(lines[ev.start - 1:ev.end]).split())
                for word in ev.quote.split():
                    assert word in original, (e["id"], field.field, word)
                linked += 1
    assert linked > 130


def test_normal_documents_are_not_mistaken_for_instructions(everything):
    for e in everything:
        assert read_document(e["text"]).flagged == (), e["id"]


def test_search_finds_the_evidence(everything):
    """LLM에 보내는 상위 4개 조각 안에 근거가 들어 있어야 한다."""
    for e in everything:
        document = read_document(e["text"])
        retriever = Bm25Retriever({("d", "1"): document.blocks})
        for f in extract(document).fields:
            hits = {b.start for b in retriever.search(("d", "1"), FIELDS[f.field].query, FIELDS[f.field].sections, 4)}
            assert all(ev.start in hits for ev in f.evidence), (e["id"], f.field)


def test_hard_cases_go_to_a_person(examples):
    by_id = {e["id"]: extract(read_document(e["text"])) for e in examples}
    liver = by_id["ex2"]["lab.ast"]
    assert liver.state is State.CHECK
    assert [(c, float(v)) for c, v in liver.value.conditions] == [("간전이가 있는 경우", 5.0)]
    assert by_id["ex3"]["lab.hb"].state is by_id["ex3"]["lab.bili"].state is State.ABSENT
    assert ["원문 추가 필요" in m.problem for _, m in by_id["ex3"].medications] == [True]
    assert any("PPI" in m.rules for _, m in by_id["ex4"].medications)
    assert not any("PPI" in m.rules for _, m in by_id["ex1"].medications)
    assert (by_id["ex1"]["ecog"].value, by_id["ex4"]["ecog"].value) == (1, 2)
