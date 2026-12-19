"""바이오마커 표기 해석과 비교 (03_판정기준.md 2-3절)."""
from __future__ import annotations

import re
from dataclasses import dataclass
from decimal import Decimal
from enum import Enum

from trial_matching.domain.models import Status


class Kind(Enum):
    ANY = "any"            # 유전자만 적음
    MUTATED = "mutated"    # 변이 있음, 변이형 미상
    POSITIVE = "positive"
    NEGATIVE = "negative"
    WILD = "wild"
    HIGH = "high"          # TMB-H, MSI-H
    IHC = "ihc"            # 0, 1+, 2+, 3+
    LOW = "low"            # HER2-low
    SCORE = "score"        # CPS, TPS
    VARIANT = "variant"    # G12C, V600E, 융합, 증폭, 과발현 등


@dataclass(frozen=True)
class Marker:
    gene: str | None    # None이면 인식하지 못한 표기
    kind: Kind = Kind.ANY
    detail: str = ""
    value: Decimal | None = None


_GENES = ("CLDN18.2", "PIK3CA", "FGFR2b", "FGFR2", "FGFR3", "FGFR1", "BRCA1", "BRCA2", "PD-L1", "HER2",
          "KRAS", "NRAS", "BRAF", "EGFR", "ROS1", "NTRK", "IDH1", "IDH2", "GPC3", "FLT3", "CD19", "CD20",
          "BCMA", "HRD", "RAS", "ALK", "MET", "RET", "TMB", "MSI", "HR")
_GENE = re.compile(r"^(" + "|".join(map(re.escape, _GENES)) + r")(?![A-Za-z0-9.])(.*)$", re.IGNORECASE)
_CANON = {g.upper(): g for g in _GENES}
_UNKNOWN = {"", "미상", "미확인", "모름", "미입력", "검사중", "검사 중", "결과 대기", "unknown"}
_NO_LIMIT = "없음"
_RAS = {"KRAS", "NRAS"}
_WORDS = {
    "+": Kind.POSITIVE, "양성": Kind.POSITIVE, "positive": Kind.POSITIVE,
    "-": Kind.NEGATIVE, "음성": Kind.NEGATIVE, "negative": Kind.NEGATIVE,
    "야생형": Kind.WILD, "wt": Kind.WILD, "wild type": Kind.WILD, "wild-type": Kind.WILD,
    "변이": Kind.MUTATED, "mutation": Kind.MUTATED, "mutated": Kind.MUTATED,
    "h": Kind.HIGH, "high": Kind.HIGH, "l": Kind.NEGATIVE, "low": Kind.LOW,
}
_VARIANTS = {"융합": "융합", "fusion": "융합", "재배열": "융합", "증폭": "증폭", "amplification": "증폭",
             "과발현": "과발현", "overexpression": "과발현"}


def _alteration(gene: str, text: str) -> Marker:
    rest = re.sub(r"^IHC\s*", "", text.strip(), flags=re.IGNORECASE)
    if re.match(r"^-[A-Za-z]", rest):      # FLT3-ITD, TMB-H
        rest = rest[1:]
    low = rest.lower()
    if not rest:
        return Marker(gene)
    if low in _WORDS:
        return Marker(gene, _WORDS[low])
    if low in _VARIANTS:
        return Marker(gene, Kind.VARIANT, _VARIANTS[low])
    if re.fullmatch(r"[0-3]\+?", rest):
        return Marker(gene, Kind.IHC, value=Decimal(rest[0]))
    score = re.fullmatch(r"(CPS|TPS)\s*(?:≥|>=)?\s*(\d+(?:\.\d+)?)\s*%?", rest, re.IGNORECASE)
    if score:
        return Marker(gene, Kind.SCORE, score.group(1).upper(), Decimal(score.group(2)))
    return Marker(gene, Kind.VARIANT, re.sub(r"\s+", "", rest).upper().replace("EXON", "EX"))


def parse(text: str) -> list[Marker]:
    """"EGFR ex19del/L858R"처럼 유전자명이 생략된 뒤쪽 표기는 앞의 유전자를 이어받는다."""
    text = re.sub(r"BRCA\s*1/2", "BRCA1/BRCA2", text, flags=re.IGNORECASE)
    markers: list[Marker] = []
    gene: str | None = None
    for piece in re.split(r"[,;/\n]", text):
        piece = piece.strip()
        if not piece:
            continue
        mmr = {"dmmr": Kind.HIGH, "pmmr": Kind.NEGATIVE, "mss": Kind.NEGATIVE}.get(piece.lower())
        if mmr:
            gene = "MSI"
            markers.append(Marker(gene, mmr))
            continue
        found = _GENE.match(piece)
        if found:
            gene = _CANON[found.group(1).upper()]
            markers.append(_alteration(gene, found.group(2)))
        elif gene and re.fullmatch(r"[A-Z]\d+[A-Z]?|ex(?:on)?\s*\d+\w*", piece, re.IGNORECASE):
            markers.append(_alteration(gene, piece))
        else:
            gene = None
            markers.append(Marker(None, detail=piece))
    return markers


def _same_gene(patient: Marker, criterion: Marker) -> bool:
    return patient.gene == criterion.gene or (criterion.gene == "RAS" and patient.gene in _RAS)


def _compare(p: Marker, c: Marker) -> Status:
    """같은 유전자의 환자 값과 과제 기준 하나를 비교한다."""
    absent = p.kind in (Kind.NEGATIVE, Kind.WILD)
    vague = p.kind in (Kind.ANY, Kind.MUTATED, Kind.POSITIVE)

    if c.kind in (Kind.ANY, Kind.MUTATED):
        return Status.FAIL if absent else Status.PASS
    if c.kind is Kind.WILD:
        return Status.PASS if absent else Status.REVIEW if p.kind is Kind.ANY else Status.FAIL
    if c.kind is Kind.NEGATIVE:
        if absent or (p.kind is Kind.IHC and p.value <= 1):
            return Status.PASS
        if p.kind in (Kind.ANY, Kind.LOW) or (p.kind is Kind.IHC and p.value == 2):
            return Status.REVIEW
        return Status.FAIL
    if absent:
        return Status.FAIL
    if c.kind is Kind.POSITIVE:
        if p.kind is Kind.LOW:
            return Status.FAIL
        if p.kind is Kind.IHC:
            return Status.PASS if p.value == 3 else Status.REVIEW if p.value == 2 else Status.FAIL
        if p.kind is Kind.SCORE:           # 양성 기준 점수는 검사법마다 다르다
            return Status.FAIL if p.value == 0 else Status.REVIEW
        return Status.REVIEW if p.kind is Kind.ANY else Status.PASS
    if c.kind is Kind.HIGH:
        return Status.PASS if p.kind in (Kind.HIGH, Kind.POSITIVE) else Status.REVIEW
    if c.kind is Kind.IHC:
        if p.kind is Kind.IHC:
            return Status.PASS if p.value >= c.value else Status.FAIL
        if p.kind is Kind.POSITIVE:        # v12: HER2+ 환자는 HER2 3+ 기준을 충족
            return Status.PASS
        return Status.FAIL if p.kind is Kind.LOW else Status.REVIEW
    if c.kind is Kind.SCORE:
        if p.kind is Kind.SCORE and p.detail == c.detail:
            return Status.PASS if p.value >= c.value else Status.FAIL
        return Status.REVIEW               # 점수 미상, CPS와 TPS는 바꿔 쓰지 않음
    if c.kind is Kind.VARIANT:
        if vague:
            return Status.REVIEW
        if p.kind is not Kind.VARIANT:
            return Status.REVIEW if p.kind in (Kind.IHC, Kind.SCORE) else Status.FAIL
        if p.detail == c.detail:
            return Status.PASS
        codon = r"[A-Z]\d+"                # V600은 V600E를 포함
        if re.fullmatch(codon, c.detail) and re.fullmatch(re.escape(c.detail) + "[A-Z]", p.detail):
            return Status.PASS
        if re.fullmatch(codon, p.detail) and re.fullmatch(re.escape(p.detail) + "[A-Z]", c.detail):
            return Status.REVIEW
        return Status.FAIL
    return Status.REVIEW


def _against(patient: list[Marker], c: Marker) -> Status | None:
    """기준 하나에 대한 환자 값 전체의 결과. 같은 유전자 값이 없으면 None."""
    found = [_compare(p, c) for p in patient if p.gene and _same_gene(p, c)]
    if not found:
        return None
    # 음성·야생형 기준은 어긋난 값이 하나라도 있으면 불충족이다
    order = ((Status.FAIL, Status.REVIEW, Status.PASS) if c.kind in (Kind.NEGATIVE, Kind.WILD)
             else (Status.PASS, Status.REVIEW, Status.FAIL))
    return next(s for s in order if s in found)


def evaluate(patient_text: str | None, criterion_text: str) -> tuple[Status, str]:
    if criterion_text.startswith(_NO_LIMIT):
        return Status.PASS, "바이오마커 제한 없음"
    if patient_text is None or patient_text.strip().lower() in _UNKNOWN:
        return Status.ASK, "미입력 → 확인 필요"

    patient, criteria = parse(patient_text), parse(criterion_text)
    if not criteria or any(c.gene is None for c in criteria):
        return Status.REVIEW, f"과제 기준 해석 필요: {criterion_text}"
    results = [_against(patient, c) for c in criteria]
    unrecognized = [p.detail for p in patient if p.gene is None]

    if {c.gene for c in criteria} == {"HR", "HER2"}:   # HR+/HER2-: 모두 만족해야 함
        if Status.FAIL in results or (not unrecognized and not any(results)):
            return Status.FAIL, f"기준 {criterion_text}"
        if all(r is Status.PASS for r in results):
            return Status.PASS, f"{criterion_text} 일치"
        return Status.REVIEW, f"일부 값 미상 → {criterion_text} 확인 필요"

    if Status.PASS in results:
        return Status.PASS, f"{criterion_text} 일치"
    if Status.REVIEW in results:
        return Status.REVIEW, f"{patient_text} → {criterion_text} 확인 필요"
    if unrecognized:
        return Status.REVIEW, f"인식하지 못한 표기: {', '.join(unrecognized)} → 확인 필요"

    if len(criteria) == 1:
        c = criteria[0]
        same = [p for p in patient if _same_gene(p, c)]
        if same and c.kind is Kind.WILD:
            return Status.FAIL, f"{same[0].gene} 변이 → {criterion_text} 기준 불충족"
        if same and c.kind is Kind.VARIANT and same[0].kind is Kind.VARIANT:
            return Status.FAIL, f"{same[0].gene} {same[0].detail} ≠ 기준 {c.detail}"
    return Status.FAIL, f"기준 {criterion_text}"
