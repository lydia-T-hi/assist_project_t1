"""v12 데이터 묶음(CSV, JSON)을 도메인 자료로 읽는다. 시험과 시연용이며 원본은 바꾸지 않는다."""
from __future__ import annotations

import csv
import hashlib
import json
from collections.abc import Mapping
from decimal import Decimal
from pathlib import Path
from typing import Any

from trial_matching.domain.models import LAB_CODES, Brain, Cohort, Criteria, Immune, Patient, Trial, Viral
from trial_matching.knowledge.drugs import KnowledgeBase, build


def read_csv(path: Path) -> list[dict[str, str]]:
    with path.open(encoding="utf-8-sig", newline="") as f:
        return list(csv.DictReader(f))


def _read_json(path: Path) -> Any:
    return json.loads(path.read_text(encoding="utf-8-sig"), parse_float=Decimal)


def _blank(value: Any) -> bool:
    return value is None or value == ""


def _int(value: Any) -> int | None:
    return None if _blank(value) else int(value)


def _yes_no(value: Any) -> bool | None:
    if _blank(value):
        return None
    return {"yes": True, "no": False}[value]


def _labs(raw: Mapping[str, Any]) -> dict[str, Decimal]:
    return {k: Decimal(str(v)) for k, v in raw.items() if not _blank(v)}


def patient_from(raw: Mapping[str, Any]) -> Patient:
    """JSON(labs가 묶음)과 CSV(labs.anc 같은 열)를 모두 받는다."""
    labs = raw.get("labs")
    if labs is None:
        labs = {c: raw.get(f"labs.{c}") for c in LAB_CODES}
    return Patient(
        patient_id=raw["id"], cancer=raw["cancer"],
        biomarker=raw.get("biomarker") or None, line=raw.get("line") or None,
        age=_int(raw.get("age")), ecog=_int(raw.get("ecog")),
        brain=Brain(raw["brain"]) if raw.get("brain") else None,
        measurable=_yes_no(raw.get("meas")),
        viral=Viral(raw["viral"]) if raw.get("viral") else None,
        immune=Immune(raw["imm"]) if raw.get("imm") else None,
        labs=_labs(labs), last_tx_days=_int(raw.get("lastTx")), tissue=_yes_no(raw.get("tissue")),
    )


def load_patients(data_dir: Path) -> list[Patient]:
    return [patient_from(r) for name in ("03_example_patients.json", "04_pool_patients.json")
            for r in _read_json(data_dir / name)]


def load_trials(data_dir: Path) -> tuple[Trial, ...]:
    cohorts: dict[str, list[Cohort]] = {}
    for r in read_csv(data_dir / "02_cohorts.csv"):
        cohorts.setdefault(r["trial"], []).append(Cohort(r["id"], r["cancer"], _int(r["slots"])))
    trials = []
    for t in _read_json(data_dir / "01_trials.json"):
        c = t["crit"]
        trials.append(Trial(
            trial_id=t["id"], cancer=t["cancer"], biomarker=t["biomarker"], line=t["line"],
            status=t["status"], slots=_int(t["slots"]), moa_category=t["moaCat"],
            criteria=Criteria(
                age_min=c["ageMin"], age_max=c["ageMax"], ecog_max=c["ecogMax"], labs=_labs(c["labs"]),
                washout_weeks=c["washoutWeeks"], tissue_required=c["tissue"], brain_allowed=c["brain"],
                measurable_required=c["measurable"], immunotherapy=c["io"], hepatotoxicity=c["hepTox"]),
            cohorts=tuple(cohorts.get(t["id"], ())), interaction_profile=t["profileType"],
        ))
    return tuple(trials)


def load_medications(data_dir: Path) -> dict[str, str | None]:
    """복용약은 A5만 쓰므로 환자 자료와 따로 읽는다."""
    return {r["id"]: r.get("meds") or None for name in ("03_example_patients.json", "04_pool_patients.json")
            for r in _read_json(data_dir / name)}


def load_knowledge(data_dir: Path) -> KnowledgeBase:
    paths = [data_dir / n for n in ("13_ddi_kb_demo.json", "14_ddi_knowledge_base_full.json", "12_ddi_profiles_rules.json")]
    version = hashlib.sha256(b"".join(p.read_bytes() for p in paths)).hexdigest()[:12]
    return build(*(_read_json(p) for p in paths), version=version)
