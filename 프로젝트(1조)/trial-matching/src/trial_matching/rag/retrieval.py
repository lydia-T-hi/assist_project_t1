"""항목 단위 조각 검색 (BM25). 과제와 버전으로 먼저 한정한 뒤 찾는다.

한국어와 영어, 약어가 섞여 있어 한글은 글자 두 개씩 묶은 단위로 비교한다. 임베딩 검색은
Retriever와 같은 형태로 추가해 함께 쓸 수 있다.
"""
from __future__ import annotations

import math
import re
from collections import Counter
from collections.abc import Mapping, Sequence
from typing import Protocol

from trial_matching.rag.document import Block, Section

K1, B = 1.5, 0.75
DocumentKey = tuple[str, str]            # (계획서 번호, 버전)


class Retriever(Protocol):
    def search(self, key: DocumentKey, query: str, sections: Sequence[Section], k: int) -> list[Block]: ...


def _tokens(text: str) -> list[str]:
    out = []
    for word in re.findall(r"[a-z0-9.]+|[가-힣]+", text.lower()):
        if re.match(r"[a-z0-9]", word) or len(word) == 1:
            out.append(word)
        else:
            out += [word[i:i + 2] for i in range(len(word) - 1)]
    return out


class Bm25Retriever:
    def __init__(self, documents: Mapping[DocumentKey, Sequence[Block]]) -> None:
        self._docs = {key: [(b, Counter(_tokens(b.text))) for b in blocks] for key, blocks in documents.items()}

    def search(self, key: DocumentKey, query: str, sections: Sequence[Section], k: int) -> list[Block]:
        rows = [(b, c) for b, c in self._docs[key] if b.section in sections]
        if not rows:
            return []
        average = sum(c.total() for _, c in rows) / len(rows) or 1
        having = {t: sum(t in c for _, c in rows) for t in sorted(set(_tokens(query)))}
        scored = []
        for block, counts in rows:
            length = K1 * (1 - B + B * counts.total() / average)
            score = sum(math.log(1 + (len(rows) - n + 0.5) / (n + 0.5)) * counts[t] * (K1 + 1) / (counts[t] + length)
                        for t, n in having.items() if counts[t])
            scored.append((-score, block.start, block))
        return [b for _, _, b in sorted(scored, key=lambda s: s[:2])[:k]]
