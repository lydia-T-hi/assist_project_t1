-- =====================================================================
-- 임상시험 매칭 플랫폼: 가명화 DB 스키마 (PostgreSQL 14 이상)
--
-- 세 영역으로 나눕니다.
--   staging  : CSV 원본을 잠시 적재하는 곳. 가명화가 끝나면 비웁니다.
--   vault    : 원래 환자번호와 가명 키의 대응표. 관리자만 접근합니다.
--   research : 가명 키만 있는 데이터. 에이전트는 여기만 읽습니다.
--
-- 개발용 스크립트입니다. 다시 실행하면 세 영역을 지우고 새로 만듭니다.
-- =====================================================================

DROP SCHEMA IF EXISTS research CASCADE;
DROP SCHEMA IF EXISTS vault    CASCADE;
DROP SCHEMA IF EXISTS staging  CASCADE;

CREATE SCHEMA staging;
CREATE SCHEMA vault;
CREATE SCHEMA research;


-- ---------------------------------------------------------------------
-- 1. vault: 식별 정보와 대응표
-- ---------------------------------------------------------------------

-- 원래 환자번호. 실제 데이터라면 이름·주민번호 등을 암호화해 여기에만 둡니다.
CREATE TABLE vault.patient_identity (
    source_patient_no  TEXT PRIMARY KEY,          -- 원내 환자번호 (예: PT-2341)
    name_enc           BYTEA,                     -- 실제 데이터에서만 사용 (암호화 값)
    rrn_enc            BYTEA,                     -- 실제 데이터에서만 사용 (암호화 값)
    first_seen_source  TEXT NOT NULL,             -- 처음 발견된 원본 파일 구분
    created_at         TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 가명 대응표: 원래 번호 1개 = 가명 키 1개.
-- 가명 키는 무작위 UUID라서 대응표 없이는 되돌릴 수 없습니다.
-- 한 번 만든 가명 키는 다시 적재해도 바뀌지 않습니다 (FK 일관성 유지).
CREATE TABLE vault.pseudonym_map (
    source_patient_no  TEXT PRIMARY KEY REFERENCES vault.patient_identity (source_patient_no),
    pseudo_id          UUID NOT NULL UNIQUE DEFAULT gen_random_uuid(),
    -- 환자별 날짜 이동 일수. 0이 아니면 그 환자의 모든 날짜를 같은 만큼 옮겨
    -- 간격(PFS 등)은 보존하고 실제 날짜는 감춥니다. 자료 기준일과의 비교가
    -- 필요해서 기본값은 0으로 두었습니다.
    date_shift_days    INT NOT NULL DEFAULT 0,
    key_version        INT NOT NULL DEFAULT 1,
    created_at         TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 재식별 요청 기록 (추가만 가능하도록 권한에서 제한)
CREATE TABLE vault.reid_log (
    log_id        BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    pseudo_id     UUID NOT NULL,
    requested_by  TEXT NOT NULL,
    reason        TEXT NOT NULL,
    requested_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 자유 텍스트 속 식별자 제거 (주민번호, 휴대전화, 원내 환자번호 형식)
CREATE FUNCTION vault.scrub_text(t TEXT) RETURNS TEXT
LANGUAGE sql IMMUTABLE AS $$
    SELECT regexp_replace(
             regexp_replace(
               regexp_replace(t,
                 '\d{6}-?[1-4]\d{6}',          '[주민번호]', 'g'),
                 '01[016789]-?\d{3,4}-?\d{4}', '[전화번호]', 'g'),
                 'PT-[A-Z0-9]+',               '[환자번호]', 'g')
$$;


-- ---------------------------------------------------------------------
-- 2. research: 가명 데이터 (에이전트가 읽는 영역)
-- ---------------------------------------------------------------------

-- 과제: 모집 과제(T001–T040)와 종료 과제(C001–C020)
CREATE TABLE research.trial (
    trial_id      TEXT PRIMARY KEY,
    source        TEXT NOT NULL CHECK (source IN ('current', 'archive')),
    name          TEXT,
    alias         TEXT,
    cancer        TEXT,
    biomarker     TEXT,
    line          TEXT,
    moa           TEXT,
    moa_cat       TEXT,
    profile_type  TEXT,                 -- 병용금기 프로파일 유형
    phase         TEXT,                 -- 종료 과제만
    status        TEXT,
    slots         INT,
    enrolled      INT,
    target        INT,
    n             INT,                  -- 종료 과제 원본의 n 열
    start_date    DATE,
    end_date      DATE
);

-- 과제별 판정 기준 (검사수치는 아래 별도 표)
CREATE TABLE research.trial_criteria (
    trial_id             TEXT PRIMARY KEY REFERENCES research.trial (trial_id),
    age_min              INT,
    age_max              INT,
    ecog_max             INT,
    washout_weeks        NUMERIC,
    tissue_required      BOOLEAN,
    brain_allowed        TEXT,
    measurable_required  BOOLEAN,
    io                   BOOLEAN,
    hep_tox              BOOLEAN
);

-- 검사 항목 정의 (기준 방향은 03_판정기준.md를 따름)
CREATE TABLE research.lab_code (
    lab_code      TEXT PRIMARY KEY,
    label         TEXT NOT NULL,
    criterion_op  TEXT NOT NULL CHECK (criterion_op IN ('>=', '<=')),
    unit          TEXT NOT NULL
);

INSERT INTO research.lab_code VALUES
    ('anc',  'ANC',        '>=', '×10³/μL'),
    ('plt',  '혈소판',     '>=', '×10³/μL'),
    ('hb',   'Hb',         '>=', 'g/dL'),
    ('ast',  'AST/ALT',    '<=', '×ULN'),
    ('bili', 'Bilirubin',  '<=', '×ULN'),
    ('crcl', 'CrCl',       '>=', 'mL/min'),
    ('lvef', 'LVEF',       '>=', '%'),
    ('qtc',  'QTcF',       '<=', 'ms');

CREATE TABLE research.trial_lab_criterion (
    trial_id   TEXT NOT NULL REFERENCES research.trial (trial_id),
    lab_code   TEXT NOT NULL REFERENCES research.lab_code (lab_code),
    threshold  NUMERIC NOT NULL,
    PRIMARY KEY (trial_id, lab_code)
);

CREATE TABLE research.cohort (
    trial_id   TEXT NOT NULL REFERENCES research.trial (trial_id),
    cohort_id  TEXT NOT NULL,
    cancer     TEXT,
    target     INT,
    enrolled   INT,
    slots      INT,
    PRIMARY KEY (trial_id, cohort_id)
);

-- 환자: 가명 키가 PK. 원래 번호는 이 영역 어디에도 없습니다.
CREATE TABLE research.patient (
    pseudo_id     UUID PRIMARY KEY,
    label         TEXT,
    cancer        TEXT,
    biomarker     TEXT,
    line          TEXT,
    age           INT,
    ecog          INT,
    brain         TEXT,
    measurable    TEXT,
    viral         TEXT,
    imm           TEXT,
    last_tx_days  INT,
    tissue        TEXT
);

CREATE TABLE research.patient_lab (
    pseudo_id  UUID NOT NULL REFERENCES research.patient (pseudo_id),
    lab_code   TEXT NOT NULL REFERENCES research.lab_code (lab_code),
    value      NUMERIC NOT NULL,
    PRIMARY KEY (pseudo_id, lab_code)
);

CREATE TABLE research.patient_medication (
    pseudo_id  UUID NOT NULL REFERENCES research.patient (pseudo_id),
    line_no    INT  NOT NULL,
    med_text   TEXT NOT NULL,                     -- scrub_text 처리된 복용약 한 줄
    PRIMARY KEY (pseudo_id, line_no)
);

-- 대기 명단 (원본의 "T001 | T003"을 과제별 행으로 분리)
CREATE TABLE research.waitlist (
    pseudo_id      UUID NOT NULL REFERENCES research.patient (pseudo_id),
    trial_id       TEXT NOT NULL REFERENCES research.trial (trial_id),
    consent        TEXT,
    registered_on  DATE,
    reason         TEXT,
    PRIMARY KEY (pseudo_id, trial_id)
);

-- 진행·종료 과제의 등록 환자 추적
CREATE TABLE research.enrollment (
    enrollment_id    BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    trial_id         TEXT NOT NULL REFERENCES research.trial (trial_id),
    pseudo_id        UUID NOT NULL REFERENCES research.patient (pseudo_id),
    cohort_id        TEXT,
    cancer           TEXT,
    line             TEXT,
    first_dose       DATE,
    last_assessment  DATE,
    pd_date          DATE,
    pd_event         SMALLINT,
    pfs_days         INT,
    status           TEXT,
    best_response    TEXT,
    cycles           INT,
    ae_count         INT,
    max_grade        INT,
    sae              SMALLINT,
    UNIQUE (trial_id, pseudo_id)
);

CREATE TABLE research.adverse_event (
    ae_id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    enrollment_id  BIGINT NOT NULL REFERENCES research.enrollment (enrollment_id),
    term           TEXT NOT NULL,
    grade          INT,
    onset_day      INT,
    sae            SMALLINT
);

-- 매칭 판정 결과 (엔진 v12 출력)
CREATE TABLE research.match_result (
    pseudo_id        UUID NOT NULL REFERENCES research.patient (pseudo_id),
    trial_id         TEXT NOT NULL REFERENCES research.trial (trial_id),
    source           TEXT,
    rank             INT,
    verdict          TEXT NOT NULL,
    score            NUMERIC,
    slots            INT,
    operation        TEXT,
    fail_reasons     TEXT,
    pending_reasons  TEXT,
    engine_version   TEXT NOT NULL DEFAULT 'v12',
    PRIMARY KEY (pseudo_id, trial_id)
);

CREATE TABLE research.match_item (
    item_id    BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    pseudo_id  UUID NOT NULL,
    trial_id   TEXT NOT NULL,
    layer      TEXT NOT NULL,
    item       TEXT NOT NULL,
    status     TEXT NOT NULL CHECK (status IN ('PASS', 'REVIEW', 'ASK', 'FAIL', 'NA')),
    reason     TEXT,
    FOREIGN KEY (pseudo_id, trial_id) REFERENCES research.match_result (pseudo_id, trial_id)
);

-- FK 조회용 인덱스
CREATE INDEX ON research.enrollment (pseudo_id);
CREATE INDEX ON research.adverse_event (enrollment_id);
CREATE INDEX ON research.waitlist (trial_id);
CREATE INDEX ON research.match_result (trial_id);
CREATE INDEX ON research.match_item (pseudo_id, trial_id);

-- 에이전트용 뷰: 매칭 입력 한 줄 = 환자 프로필 + 검사수치 + 복용약
CREATE VIEW research.v_patient_for_matching AS
SELECT p.*,
       (SELECT jsonb_object_agg(l.lab_code, l.value)
          FROM research.patient_lab l
         WHERE l.pseudo_id = p.pseudo_id)                    AS labs,
       (SELECT array_agg(m.med_text ORDER BY m.line_no)
          FROM research.patient_medication m
         WHERE m.pseudo_id = p.pseudo_id)                    AS meds
  FROM research.patient p;


-- ---------------------------------------------------------------------
-- 3. staging: CSV 원본 적재용 (열 순서 = CSV 열 순서, 모두 TEXT)
-- ---------------------------------------------------------------------

CREATE TABLE staging.trials (
    id TEXT, name TEXT, alias TEXT, cancer TEXT, biomarker TEXT, line TEXT,
    slots TEXT, status TEXT, moa TEXT, enrolled TEXT, target TEXT,
    moa_cat TEXT, profile_type TEXT, is_virtual TEXT,
    crit_age_min TEXT, crit_age_max TEXT, crit_ecog_max TEXT,
    crit_labs_anc TEXT, crit_labs_plt TEXT, crit_labs_hb TEXT, crit_labs_ast TEXT,
    crit_labs_bili TEXT, crit_labs_crcl TEXT, crit_labs_lvef TEXT, crit_labs_qtc TEXT,
    crit_washout_weeks TEXT, crit_tissue TEXT, crit_brain TEXT,
    crit_measurable TEXT, crit_io TEXT, crit_hep_tox TEXT
);

CREATE TABLE staging.cohorts (
    trial TEXT, id TEXT, cancer TEXT, target TEXT, enrolled TEXT, slots TEXT
);

CREATE TABLE staging.example_patients (
    id TEXT, label TEXT, cancer TEXT, biomarker TEXT, line TEXT, age TEXT, ecog TEXT,
    brain TEXT, meas TEXT, viral TEXT, imm TEXT,
    labs_anc TEXT, labs_plt TEXT, labs_hb TEXT, labs_ast TEXT,
    labs_bili TEXT, labs_crcl TEXT, labs_lvef TEXT, labs_qtc TEXT,
    last_tx TEXT, tissue TEXT, meds TEXT
);

CREATE TABLE staging.pool_patients (
    id TEXT, cancer TEXT, biomarker TEXT, age TEXT, ecog TEXT, line TEXT,
    wait TEXT, consent TEXT, reg TEXT, reason TEXT, meds TEXT
);

CREATE TABLE staging.ongoing_patients (
    trial TEXT, pid TEXT, cohort TEXT, cancer TEXT, line TEXT,
    first_dose TEXT, last_assessment TEXT, pd_date TEXT, pd_event TEXT, pfs_days TEXT,
    status TEXT, best_response TEXT, cycles TEXT, ae_count TEXT, max_grade TEXT, sae TEXT
);
CREATE TABLE staging.archive_patients (LIKE staging.ongoing_patients);

CREATE TABLE staging.ongoing_adverse_events (
    trial TEXT, pid TEXT, term TEXT, grade TEXT, onset_day TEXT, sae TEXT
);
CREATE TABLE staging.archive_adverse_events (LIKE staging.ongoing_adverse_events);

CREATE TABLE staging.archive_trials (
    id TEXT, alias TEXT, cancer TEXT, biomarker TEXT, moa TEXT, phase TEXT, line TEXT,
    target TEXT, n TEXT, start_date TEXT, end_date TEXT, enrolled TEXT
);

CREATE TABLE staging.match_results (
    source TEXT, patient TEXT, trial TEXT, rank TEXT, verdict TEXT, score TEXT,
    slots TEXT, operation TEXT, fail TEXT, pending TEXT
);

CREATE TABLE staging.match_items (
    patient TEXT, trial TEXT, layer TEXT, item TEXT, status TEXT, reason TEXT
);
