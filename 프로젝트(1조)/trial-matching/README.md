# trial-matching

임상시험 과제 매칭 플랫폼의 백엔드 저장소입니다. 환자 정보와 과제 기준을 항목별로 대조해 후보 과제와 근거를 보여 주며, 최종 확인은 연구진이 합니다.

> 모든 환자·과제 자료는 합성 자료입니다. 실제 진료나 등록 결정에 사용할 수 없습니다.

## 시작하기

Python 3.12를 기준으로 개발합니다 (3.10 이상이면 동작). PowerShell에서 이 폴더를 열고 실행합니다.

```powershell
uv venv --python 3.12
uv pip install "pytest>=8,<9" ruff
.venv\Scripts\python -m pytest
.venv\Scripts\python -m ruff check .
```

- uv가 없으면 Python 3.12로 `python -m venv .venv`를 실행한 뒤 `.venv\Scripts\python -m pip install "pytest>=8,<9" ruff`로 설치합니다.
- 시험 데이터는 상위 폴더의 `매칭플랫폼_설명문서와_데이터/데이터`에서 읽습니다. 다른 곳에 있으면 환경 변수 `TRIAL_DATA_DIR`로 지정합니다.
- `pip install -e .`는 쓰지 않습니다. 폴더 경로에 한글이 있으면 UTF-8 모드(`PYTHONUTF8=1`)의 Python이 시작하지 못합니다.
- pytest 9.2.0은 Python 3.10.0에서 시작하지 못해 9 미만을 씁니다.

## 사용 예

```python
from pathlib import Path
from trial_matching.domain.contracts import CriteriaSnapshot
from trial_matching.engines.matching import agent
from trial_matching.infra.dataset import load_patients, load_trials

data = Path("../매칭플랫폼_설명문서와_데이터/데이터")
criteria = CriteriaSnapshot("v12-data", load_trials(data)).approve()  # 실제로는 연구진 승인 뒤에만 호출
result = agent.run("run-1", load_patients(data)[0], criteria)
for match in result.result:
    print(match.trial_id, match.display, match.score)
```

실행할 때 `src`가 Python 경로에 있어야 합니다 (`$env:PYTHONPATH = "src"`).

## 폴더

| 폴더 (`src/trial_matching/`) | 담당 | 상태 |
|---|---|---|
| `domain` | 자료 구조, 공통 출력 형식, 기준 승인 확인 | 구현 |
| `engines/matching` | A3 적합성 판정 | 구현 |
| `engines/ddi` | A5 약물 스크리닝 (이름 인식, 금기 판정) | 구현 (음차 다리 제외) |
| `engines/lab_review` | A7 임상병리 검토 | 예정 |
| `knowledge` | A4 약물 지식 (성분 2,176개) | 구현 |
| `rag` | A1 프로토콜 분석 (LLM은 여기서만 사용) | 규칙 방식과 LLM 안전장치 구현. 실제 LLM은 연결 전 |
| `trials` | A2 과제 관리 | 예정 |
| `orchestrator` | A0 오케스트레이터 | 예정 |
| `reporting` | A6 결과 통합 | 예정 |
| `infra` | 자료 읽기 (DB, LLM 연결, 감사 로그는 예정) | 일부 |
| `api` | FastAPI | 예정 |

`domain`과 `engines`는 DB, LLM, API 라이브러리에 의존하지 않습니다. `tests/unit/test_architecture.py`가 이 규칙을 확인합니다.

## 시험

| 시험 | 확인하는 것 |
|---|---|
| `tests/golden/test_a3_parity.py` | v12 출력과 같은 답을 내는지 (07번 결과·항목, V1, V2) |
| `tests/golden/test_a5_lists.py` | 병용약 시험 목록 1,155줄에서 위험한 자동 허용이 없는지 |
| `tests/mvp` | MVP 6개 사례 |
| `tests/unit/test_a3_rules.py` | 판정 원칙, 경계값, 바이오마커 표기, 승인 확인 |
| `tests/unit/test_a5_rules.py` | 약 이름 인식, 한 줄에 여러 약, 국소 제형, 미평가 성분 처리 |
| `tests/golden/test_a1_extraction.py` | 프로토콜 예시 5건과 새 표현 문서 4건의 추출 결과, 근거 줄 연결, 검색 |
| `tests/unit/test_a1_values.py` | 검사 단위 변환, 조건부 기준, 읽지 못한 값을 사람에게 넘기는지 |
| `tests/unit/test_a1_safety.py` | 개인정보 차단, 프롬프트 인젝션, 근거 없는 인용 반려 (가짜 LLM 사용) |
| `tests/unit/test_architecture.py` | 폴더 간 의존 규칙, LLM 사용 위치 |

07번 파일은 사람이 매긴 정답이 아니라 v12의 출력입니다. 따라서 결과는 "정확도"가 아니라 "v12와의 일치"로 적습니다. 09번(V2) 파일에는 입력값이 없어, 08번 맞춤 환자에 변형 이름대로 값을 바꿔 다시 만들었습니다.

## A1 프로토콜 분석

```powershell
.venv\Scripts\python eval\run_a1.py
```

LLM은 기준이 적힌 위치만 인용합니다. 인용문이 원문에 있는지는 코드가 확인하고, 숫자와 단위도 코드가 인용문에서 다시 읽습니다. LLM과 규칙 방식의 값이 다르거나 값을 확정할 수 없으면 "원문에서 확인 필요"로 사람에게 넘깁니다.

규칙 방식의 첫 측정 결과입니다 (합성 자료 기준, 2026-12-19).

| 문서 | Recall | Precision |
|---|---|---|
| 주어진 예시 5건 (10번) | 83/83 | 83/83 |
| 새 표현 문서 4건 (`eval/data`) | 56/56 | 56/56 |

- 10번은 규칙을 만들 때 참고한 자료라 처음 보는 문서의 성능이 아닙니다. 새 표현 문서도 코드 실행 전에 정답을 고정했지만, 규칙을 만든 쪽이 함께 썼습니다. 실제 프로토콜의 성능은 다른 사람이 만든 문서로 다시 재야 합니다.
- 첫 측정 뒤 경고 없이 잘못 읽는 표현(부정문, 일부 환자에게만 적용되는 기준, 유전자 EGFR과 신장기능 eGFR 혼동 등)을 찾아 고쳤습니다. 두 세트의 점수는 그대로입니다.
- 실제 LLM을 붙인 성능, 실제 모델의 인젝션 저항력, RAGAS는 아직 재지 않았습니다. 검색은 BM25만 있고 임베딩 검색은 없습니다.
- A3는 "HER2 음성이면서 CPS 5 이상"처럼 모두 만족해야 하는 바이오마커 조건과 HER2-low 기준을 판정하지 못합니다. A1은 조건이 여러 개인 기준을 사람에게 넘깁니다.

## v12 소스로 확인할 것

v12 소스 없이 `03_판정기준.md`와 데이터만 보고 구현했습니다. 아래는 시험 데이터에 사례가 없어 직접 정한 부분입니다.

- **암종 목록:** `cancer-tax.js`의 전체 목록이 아닙니다. 목록에 없는 암종은 오류로 알립니다.
- **바이오마커:** 인식하지 못한 표기는 오타로 보이지 않아도 모두 "확인 필요"로 둡니다. HER2 2+, HER2-low, PD-L1 양성의 수치 해석도 포함합니다.
- **사유 문구:** 나이·ECOG 불충족, 뇌전이 위반 등 07번에 없는 문구는 새로 썼습니다.
- **병용약 이름 인식:** 5단계 "음차 다리"는 구현하지 않았습니다. 지식베이스에 없는 영문 약 이름은 "검토"로 갑니다.
- **QT, 약효 계열이 비어 있는 성분:** 14번 자료에는 QT 정보가 없고 계열이 비어 있는 성분이 있습니다(시메티딘 등). 해당 규칙을 평가한 적 없는 성분으로 보고, 위험 계열과 같은 약효분류이면 "검토"로 보냅니다.
- **페노바르비탈, 에파비렌즈:** FDA 예시표는 중등도, 초기 시연표는 강력한 CYP3A 유도제입니다. 기준 문서대로 엄격한 쪽을 적용해 "금지"로 판정하며, 11번 정답("주의")과 다릅니다.
- **우루사:** 등록부에 성분명이 두 가지 표기(우르소데옥시콜산, 우루소데옥시콜산)로 들어 있어 "검토"로 나옵니다.
- **검사수치 허용폭:** 10%, QTcF 10 ms, LVEF 5 %p는 v12의 잠정값이며 기관 확정이 필요합니다.
