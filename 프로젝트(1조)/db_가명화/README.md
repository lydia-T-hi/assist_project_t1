# 매칭 플랫폼 데이터 가명화 DB (PostgreSQL)

`매칭플랫폼_설명문서와_데이터/데이터`의 CSV를 PostgreSQL에 적재하면서 환자번호(`PT-A`, `PT-2341` 등)를 무작위 가명 키(UUID)로 바꿉니다. 에이전트는 가명 키만 보이는 영역을 읽고, 원래 번호와의 대응표는 권한이 있는 관리자만 볼 수 있습니다.

> 데이터는 모두 합성 자료입니다. 실제 원내 데이터에도 같은 구조를 적용할 수 있도록 설계했습니다.

## 구조

```
CSV 원본 ──▶ staging (원본 임시 적재, 가명화 후 비움)
                │
                ├──▶ vault    : 원래 환자번호 ↔ 가명 키 대응표, 재식별 기록   (관리자만)
                └──▶ research : 가명 키만 있는 데이터, 매칭 입력 뷰        (에이전트 읽기 전용)
```

| 영역 | 주요 테이블 | 접근 |
|---|---|---|
| `vault` | `patient_identity`, `pseudonym_map`, `reid_log` | `pseudo_admin`만 |
| `research` | `trial`, `trial_criteria`, `trial_lab_criterion`, `cohort`, `patient`, `patient_lab`, `patient_medication`, `waitlist`, `enrollment`, `adverse_event`, `match_result`, `match_item`, 뷰 `v_patient_for_matching` | `agent_reader` 읽기 |
| `staging` | CSV별 적재 테이블 | `pseudo_admin`만, 평소에는 비어 있음 |

`research`의 모든 환자 FK는 `pseudo_id`(UUID)를 씁니다. 같은 환자는 등록, 이상사례, 대기 명단, 매칭 결과 어디서나 같은 가명 키를 쓰므로 JOIN이 그대로 됩니다.

## 실행 순서

PostgreSQL 14 이상과 `psql`이 필요합니다. `<DB>`는 쓰실 데이터베이스 이름입니다.

```powershell
cd "C:\인공지능\서울종합과학대학원(aSSIST)\구정은(AI프로젝트)\프로젝트(1조)\db_가명화"
psql -d <DB> -f 01_schema.sql        # 스키마 생성 (재실행 시 초기화)
psql -d <DB> -f 02_access.sql        # 역할·권한·재식별 함수

cd "..\매칭플랫폼_설명문서와_데이터\데이터"
psql -d <DB> -f "..\..\db_가명화\03_load.sql"   # CSV 적재 (반드시 데이터 폴더에서)

cd "..\..\db_가명화"
psql -d <DB> -f 04_pseudonymize.sql  # 가명화 (건수 불일치 시 전체 취소)
psql -d <DB> -f 05_checks.sql        # 점검
```

- `01_schema.sql`을 다시 실행하면 **대응표도 지워집니다.** 데이터만 새로 반영할 때는 `03` → `04`만 다시 실행하세요. 그러면 기존 환자는 같은 가명 키를 유지합니다.
- `01`을 다시 실행했다면 `02`도 다시 실행해야 권한이 복구됩니다.

## 각 파일이 하는 일

| 파일 | 내용 |
|---|---|
| `01_schema.sql` | 세 영역의 테이블, 자유 텍스트 식별자 제거 함수(`vault.scrub_text`), 매칭 입력 뷰 |
| `02_access.sql` | `agent_reader`, `pseudo_admin` 역할, 권한 분리, 사유를 남겨야만 동작하는 재식별 함수 `vault.reidentify` |
| `03_load.sql` | CSV 11개를 staging에 적재 (`05_ongoing_trials.csv`는 `01_trials.csv`의 일부라 제외) |
| `04_pseudonymize.sql` | 대응표 등록 → 가명 키로 치환해 research 적재 → 원본과 건수 대조 → staging 비우기 |
| `05_checks.sql` | 원래 번호 노출 여부, 권한, 재식별, 준식별자 위험 점검 |

## 가명화 방식

1. **가명 키:** 무작위 UUID (`gen_random_uuid()`). 대응표 없이는 되돌릴 수 없습니다. 주민번호처럼 가능한 값이 적은 식별자를 단순 해시로 바꾸면 전수 대입으로 복원되므로 쓰지 않았습니다.
2. **FK 일관성:** 모든 CSV에서 환자번호를 먼저 모아 대응표를 한 번에 만든 뒤 각 테이블을 치환합니다.
3. **자유 텍스트:** 복용약, 대기 사유, 매칭 사유 등은 `vault.scrub_text`로 주민번호, 휴대전화, `PT-...` 형식을 지웁니다. 이름은 정규식으로 잡을 수 없으므로 실제 데이터에서는 개체명 인식(NER) 단계를 추가해야 합니다.
4. **날짜:** `pseudonym_map.date_shift_days`만큼 환자별로 날짜를 옮길 수 있습니다. 간격(PFS 등)은 유지되지만, 자료 기준일과 비교해야 해서 기본값은 0(이동 안 함)입니다.
5. **원본 제거:** 가명화가 끝나면 staging을 비웁니다. 원래 번호는 `vault`에만 남습니다.

## 점검 결과 (2026-12-18, PostgreSQL 16 테스트 서버)

| 점검 | 결과 |
|---|---|
| 건수 대조 | 과제 40+20, 등록 451, 이상사례 899, 매칭 결과 91, 매칭 항목 1,454: 원본과 모두 일치 |
| research 영역의 원래 환자번호 노출 | 0건 |
| 가명화 후 staging 잔여 행 | 0 |
| `agent_reader`의 대응표 접근 | 차단됨 |
| `agent_reader`의 매칭 입력 뷰 조회 | 가능 |
| 사유 없는 재식별 | 거부됨 / 사유를 남기면 기록 후 반환 |
| 다시 적재했을 때 가명 키 변화 | 471개 중 0개, 매칭 결과 91건도 동일 |
| 준식별자 유일 조합 (암종·바이오마커·나이·치료선) | 프로필이 있는 20명 중 10명 |

마지막 항목은 개선 과제입니다. 조합이 1명뿐인 환자는 다른 정보와 결합하면 누구인지 추정될 수 있으므로, 실제 데이터에서는 나이를 5세 구간으로 바꾸는 등의 일반화를 검토해야 합니다. 다만 나이 기준 판정(`age_min`, `age_max`)에 정확한 나이가 필요하므로, 판정은 research 안에서 하고 리포트에만 구간을 쓰는 방식이 현실적입니다.

## 에이전트에서 쓰는 방법

에이전트용 로그인 계정을 만들어 `agent_reader` 권한만 줍니다.

```sql
CREATE ROLE matching_agent LOGIN PASSWORD '<비밀번호>' IN ROLE agent_reader;
```

에이전트(도구 계층)는 이 계정으로 접속해 `research.v_patient_for_matching`을 읽습니다. 한 줄에 환자 프로필, 검사수치(`labs`, JSON), 복용약(`meds`, 배열)이 함께 들어 있어서 규칙 엔진 입력으로 바로 쓸 수 있습니다.

```sql
SELECT pseudo_id, cancer, biomarker, age, ecog, labs, meds
  FROM research.v_patient_for_matching
 WHERE labs IS NOT NULL;
```

에이전트 출력과 로그에 남는 개인정보는 LangChain `PIIMiddleware` 같은 2차 방어로 한 번 더 막습니다. 이때 미들웨어의 탐지 규칙은 **원래 식별자 형식**(주민번호, `PT-...`)만 잡게 하고, 가명 키(UUID)를 다시 바꾸지 않도록 합니다. 가명 키가 다시 바뀌면 JOIN이 깨집니다.

## 실제 원내 데이터에 적용할 때 추가할 것

- `vault`를 별도 DB나 서버로 분리하고, 에이전트 시스템 계정에서는 네트워크상으로도 닿지 않게 하기
- 이름·주민번호는 `pgcrypto` 등으로 암호화해 `name_enc`, `rrn_enc`에만 보관하기
- 자유 텍스트용 한국어 NER 비식별화 단계 추가하기
- 준식별자 일반화 (나이 구간, 희귀 바이오마커 묶기)
- 기관 IRB·개인정보 보호 담당 부서와 가명처리 절차 확인하기
