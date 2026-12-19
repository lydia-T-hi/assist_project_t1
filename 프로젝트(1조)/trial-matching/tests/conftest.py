import os
from dataclasses import replace
from pathlib import Path

import pytest

from trial_matching.engines.ddi.engine import Screener
from trial_matching.infra.dataset import load_knowledge, load_patients, load_trials, patient_from, read_csv

DEFAULT = Path(__file__).resolve().parents[2] / "매칭플랫폼_설명문서와_데이터" / "데이터"


@pytest.fixture(scope="session")
def data_dir() -> Path:
    path = Path(os.environ.get("TRIAL_DATA_DIR", DEFAULT))
    if not (path / "01_trials.json").exists():
        # 건너뛰면 골든 테스트가 통과한 것처럼 보이므로 실패로 처리한다
        pytest.fail(f"데이터 폴더가 없습니다: {path}. TRIAL_DATA_DIR로 위치를 지정하세요.")
    return path


@pytest.fixture(scope="session")
def trials(data_dir):
    return {t.trial_id: t for t in load_trials(data_dir)}


@pytest.fixture(scope="session")
def patients(data_dir):
    return {p.patient_id: p for p in load_patients(data_dir)}


@pytest.fixture(scope="session")
def v1_rows(data_dir):
    return read_csv(data_dir / "08_validation_V1_self_match.csv")


@pytest.fixture(scope="session")
def tailored(v1_rows):
    """과제별 맞춤 환자 40명."""
    return {r["trial"]: patient_from(r) for r in v1_rows}


@pytest.fixture(scope="session")
def kb(data_dir):
    return load_knowledge(data_dir)


@pytest.fixture(scope="session")
def screener(kb):
    return Screener(kb)


@pytest.fixture(scope="session")
def kb_without_telithromycin(kb):
    names = {n: c for n, c in kb.names.items() if frozenset(["telithromycin"]) not in c}
    return Screener(replace(kb, names=names))
