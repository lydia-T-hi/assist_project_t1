-- =====================================================================
-- 가명화 실행: staging(원본) → vault(대응표) + research(가명 데이터)
--
-- 한 트랜잭션으로 실행합니다. 건수 검증이 하나라도 실패하면 전부 취소됩니다.
-- 다시 실행해도 같은 환자는 같은 가명 키를 받습니다 (대응표는 지우지 않음).
-- 끝나면 staging을 비워 원본이 남지 않게 합니다.
-- =====================================================================

\set ON_ERROR_STOP on
BEGIN;

-- ---------------------------------------------------------------------
-- 1단계. 원본 전체에서 환자번호를 모아 대응표에 등록
--        모든 파일의 환자번호를 한곳에 모아야 FK 일관성이 지켜집니다.
-- ---------------------------------------------------------------------
INSERT INTO vault.patient_identity (source_patient_no, first_seen_source)
SELECT DISTINCT ON (pid) pid, src
  FROM (
        SELECT id,      '03_example' FROM staging.example_patients
  UNION ALL SELECT id,      '04_pool'    FROM staging.pool_patients
  UNION ALL SELECT pid,     '05_ongoing' FROM staging.ongoing_patients
  UNION ALL SELECT pid,     '05_ae'      FROM staging.ongoing_adverse_events
  UNION ALL SELECT pid,     '06_archive' FROM staging.archive_patients
  UNION ALL SELECT pid,     '06_ae'      FROM staging.archive_adverse_events
  UNION ALL SELECT patient, '07_result'  FROM staging.match_results
  UNION ALL SELECT patient, '07_item'    FROM staging.match_items
       ) s (pid, src)
 WHERE pid IS NOT NULL AND pid <> ''
 ORDER BY pid, src
ON CONFLICT (source_patient_no) DO NOTHING;

-- 새 환자에게만 가명 키 발급 (기존 환자는 그대로)
INSERT INTO vault.pseudonym_map (source_patient_no)
SELECT source_patient_no FROM vault.patient_identity
ON CONFLICT (source_patient_no) DO NOTHING;


-- ---------------------------------------------------------------------
-- 2단계. research 영역을 비우고 다시 채움 (기준표 lab_code는 유지)
-- ---------------------------------------------------------------------
TRUNCATE research.match_item, research.match_result,
         research.adverse_event, research.enrollment, research.waitlist,
         research.patient_medication, research.patient_lab, research.patient,
         research.trial_lab_criterion, research.trial_criteria,
         research.cohort, research.trial
RESTART IDENTITY;


-- ---------------------------------------------------------------------
-- 3단계. 과제 (환자 정보가 없으므로 그대로 옮김)
-- ---------------------------------------------------------------------
INSERT INTO research.trial
       (trial_id, source, name, alias, cancer, biomarker, line, moa, moa_cat,
        profile_type, status, slots, enrolled, target)
SELECT id, 'current', name, alias, cancer, biomarker, line, moa, moa_cat,
       profile_type, status,
       NULLIF(slots, '')::int, NULLIF(enrolled, '')::int, NULLIF(target, '')::int
  FROM staging.trials;

INSERT INTO research.trial
       (trial_id, source, alias, cancer, biomarker, line, moa, phase,
        target, n, enrolled, start_date, end_date, status)
SELECT id, 'archive', alias, cancer, biomarker, line, moa, phase,
       NULLIF(target, '')::int, NULLIF(n, '')::int, NULLIF(enrolled, '')::int,
       NULLIF(start_date, '')::date, NULLIF(end_date, '')::date, 'closed'
  FROM staging.archive_trials;

INSERT INTO research.trial_criteria
       (trial_id, age_min, age_max, ecog_max, washout_weeks, tissue_required,
        brain_allowed, measurable_required, io, hep_tox)
SELECT id,
       NULLIF(crit_age_min, '')::int, NULLIF(crit_age_max, '')::int,
       NULLIF(crit_ecog_max, '')::int, NULLIF(crit_washout_weeks, '')::numeric,
       NULLIF(crit_tissue, '')::boolean, NULLIF(crit_brain, ''),
       NULLIF(crit_measurable, '')::boolean, NULLIF(crit_io, '')::boolean,
       NULLIF(crit_hep_tox, '')::boolean
  FROM staging.trials;

INSERT INTO research.trial_lab_criterion (trial_id, lab_code, threshold)
SELECT t.id, v.lab_code, v.val::numeric
  FROM staging.trials t
 CROSS JOIN LATERAL (VALUES
        ('anc',  t.crit_labs_anc),  ('plt',  t.crit_labs_plt),
        ('hb',   t.crit_labs_hb),   ('ast',  t.crit_labs_ast),
        ('bili', t.crit_labs_bili), ('crcl', t.crit_labs_crcl),
        ('lvef', t.crit_labs_lvef), ('qtc',  t.crit_labs_qtc)
       ) v (lab_code, val)
 WHERE NULLIF(v.val, '') IS NOT NULL;

INSERT INTO research.cohort (trial_id, cohort_id, cancer, target, enrolled, slots)
SELECT trial, id, cancer,
       NULLIF(target, '')::int, NULLIF(enrolled, '')::int, NULLIF(slots, '')::int
  FROM staging.cohorts;


-- ---------------------------------------------------------------------
-- 4단계. 환자: 원래 번호 대신 가명 키로 치환
-- ---------------------------------------------------------------------

-- (1) 예시 환자: 프로필이 가장 자세함
INSERT INTO research.patient
       (pseudo_id, label, cancer, biomarker, line, age, ecog, brain,
        measurable, viral, imm, last_tx_days, tissue)
SELECT m.pseudo_id, vault.scrub_text(s.label), s.cancer, s.biomarker, s.line,
       NULLIF(s.age, '')::int, NULLIF(s.ecog, '')::int, s.brain,
       s.meas, s.viral, s.imm, NULLIF(s.last_tx, '')::int, s.tissue
  FROM staging.example_patients s
  JOIN vault.pseudonym_map m ON m.source_patient_no = s.id;

-- (2) 대기 환자
INSERT INTO research.patient (pseudo_id, cancer, biomarker, line, age, ecog)
SELECT m.pseudo_id, s.cancer, s.biomarker, s.line,
       NULLIF(s.age, '')::int, NULLIF(s.ecog, '')::int
  FROM staging.pool_patients s
  JOIN vault.pseudonym_map m ON m.source_patient_no = s.id
ON CONFLICT (pseudo_id) DO NOTHING;

-- (3) 진행·종료 과제에만 있는 환자: 암종·치료선만 있음
INSERT INTO research.patient (pseudo_id, cancer, line)
SELECT DISTINCT ON (m.pseudo_id) m.pseudo_id, s.cancer, s.line
  FROM (SELECT pid, cancer, line FROM staging.ongoing_patients
        UNION ALL
        SELECT pid, cancer, line FROM staging.archive_patients) s
  JOIN vault.pseudonym_map m ON m.source_patient_no = s.pid
 ORDER BY m.pseudo_id
ON CONFLICT (pseudo_id) DO NOTHING;

-- (4) 매칭 결과에만 등장하는 환자가 있다면 빈 프로필로 등록 (FK 보장)
INSERT INTO research.patient (pseudo_id)
SELECT DISTINCT m.pseudo_id
  FROM staging.match_results s
  JOIN vault.pseudonym_map m ON m.source_patient_no = s.patient
ON CONFLICT (pseudo_id) DO NOTHING;

-- 검사수치 (예시 환자만 있음)
INSERT INTO research.patient_lab (pseudo_id, lab_code, value)
SELECT m.pseudo_id, v.lab_code, v.val::numeric
  FROM staging.example_patients s
  JOIN vault.pseudonym_map m ON m.source_patient_no = s.id
 CROSS JOIN LATERAL (VALUES
        ('anc',  s.labs_anc),  ('plt',  s.labs_plt),
        ('hb',   s.labs_hb),   ('ast',  s.labs_ast),
        ('bili', s.labs_bili), ('crcl', s.labs_crcl),
        ('lvef', s.labs_lvef), ('qtc',  s.labs_qtc)
       ) v (lab_code, val)
 WHERE NULLIF(v.val, '') IS NOT NULL;

-- 복용약: 여러 줄 텍스트를 한 줄씩 나누고 식별자 제거
INSERT INTO research.patient_medication (pseudo_id, line_no, med_text)
SELECT m.pseudo_id,
       row_number() OVER (PARTITION BY m.pseudo_id ORDER BY s.src, l.n),
       vault.scrub_text(trim(l.txt))
  FROM (SELECT id, meds, 1 AS src FROM staging.example_patients
        UNION ALL
        SELECT id, meds, 2 FROM staging.pool_patients) s
  JOIN vault.pseudonym_map m ON m.source_patient_no = s.id
 CROSS JOIN LATERAL regexp_split_to_table(s.meds, E'\r?\n') WITH ORDINALITY AS l (txt, n)
 WHERE trim(l.txt) <> '';

-- 대기 명단: "T001 | T003" → 과제별 행
INSERT INTO research.waitlist (pseudo_id, trial_id, consent, registered_on, reason)
SELECT m.pseudo_id, trim(w.trial_id), s.consent,
       NULLIF(s.reg, '')::date + m.date_shift_days,
       vault.scrub_text(s.reason)
  FROM staging.pool_patients s
  JOIN vault.pseudonym_map m ON m.source_patient_no = s.id
 CROSS JOIN LATERAL regexp_split_to_table(s.wait, '\s*\|\s*') AS w (trial_id)
 WHERE trim(w.trial_id) <> '';


-- ---------------------------------------------------------------------
-- 5단계. 등록·이상사례: 날짜는 환자별 이동 일수만큼 옮김 (간격 보존)
-- ---------------------------------------------------------------------
INSERT INTO research.enrollment
       (trial_id, pseudo_id, cohort_id, cancer, line, first_dose, last_assessment,
        pd_date, pd_event, pfs_days, status, best_response, cycles, ae_count,
        max_grade, sae)
SELECT s.trial, m.pseudo_id, NULLIF(s.cohort, ''), s.cancer, s.line,
       NULLIF(s.first_dose, '')::date      + m.date_shift_days,
       NULLIF(s.last_assessment, '')::date + m.date_shift_days,
       NULLIF(s.pd_date, '')::date         + m.date_shift_days,
       NULLIF(s.pd_event, '')::smallint, NULLIF(s.pfs_days, '')::int,
       s.status, s.best_response, NULLIF(s.cycles, '')::int,
       NULLIF(s.ae_count, '')::int, NULLIF(s.max_grade, '')::int,
       NULLIF(s.sae, '')::smallint
  FROM (SELECT * FROM staging.ongoing_patients
        UNION ALL
        SELECT * FROM staging.archive_patients) s
  JOIN vault.pseudonym_map m ON m.source_patient_no = s.pid;

INSERT INTO research.adverse_event (enrollment_id, term, grade, onset_day, sae)
SELECT e.enrollment_id, a.term, NULLIF(a.grade, '')::int,
       NULLIF(a.onset_day, '')::int, NULLIF(a.sae, '')::smallint
  FROM (SELECT * FROM staging.ongoing_adverse_events
        UNION ALL
        SELECT * FROM staging.archive_adverse_events) a
  JOIN vault.pseudonym_map m ON m.source_patient_no = a.pid
  JOIN research.enrollment e ON e.trial_id = a.trial AND e.pseudo_id = m.pseudo_id;


-- ---------------------------------------------------------------------
-- 6단계. 매칭 판정 결과
-- ---------------------------------------------------------------------
INSERT INTO research.match_result
       (pseudo_id, trial_id, source, rank, verdict, score, slots, operation,
        fail_reasons, pending_reasons)
SELECT m.pseudo_id, s.trial, s.source, NULLIF(s.rank, '')::int, s.verdict,
       NULLIF(s.score, '')::numeric, NULLIF(s.slots, '')::int,
       vault.scrub_text(NULLIF(s.operation, '')),
       vault.scrub_text(NULLIF(s.fail, '')),
       vault.scrub_text(NULLIF(s.pending, ''))
  FROM staging.match_results s
  JOIN vault.pseudonym_map m ON m.source_patient_no = s.patient;

INSERT INTO research.match_item (pseudo_id, trial_id, layer, item, status, reason)
SELECT m.pseudo_id, s.trial, s.layer, s.item, s.status, vault.scrub_text(s.reason)
  FROM staging.match_items s
  JOIN vault.pseudonym_map m ON m.source_patient_no = s.patient;


-- ---------------------------------------------------------------------
-- 7단계. 건수 검증: 원본과 가명 데이터의 행 수가 다르면 전체 취소
--        (JOIN에서 조용히 빠진 행이 없는지 확인)
-- ---------------------------------------------------------------------
DO $$
DECLARE
    r RECORD;
    v_fail INT := 0;
BEGIN
    FOR r IN
        SELECT * FROM (VALUES
          ('과제(현재)',
           (SELECT count(*) FROM staging.trials),
           (SELECT count(*) FROM research.trial WHERE source = 'current')),
          ('과제(종료)',
           (SELECT count(*) FROM staging.archive_trials),
           (SELECT count(*) FROM research.trial WHERE source = 'archive')),
          ('등록 환자',
           (SELECT count(*) FROM staging.ongoing_patients) + (SELECT count(*) FROM staging.archive_patients),
           (SELECT count(*) FROM research.enrollment)),
          ('이상사례',
           (SELECT count(*) FROM staging.ongoing_adverse_events) + (SELECT count(*) FROM staging.archive_adverse_events),
           (SELECT count(*) FROM research.adverse_event)),
          ('매칭 결과',
           (SELECT count(*) FROM staging.match_results),
           (SELECT count(*) FROM research.match_result)),
          ('매칭 항목',
           (SELECT count(*) FROM staging.match_items),
           (SELECT count(*) FROM research.match_item))
        ) t (label, src_count, dst_count)
    LOOP
        RAISE NOTICE '%: 원본 % / 가명 %', r.label, r.src_count, r.dst_count;
        IF r.src_count <> r.dst_count THEN
            v_fail := v_fail + 1;
        END IF;
    END LOOP;

    IF v_fail > 0 THEN
        RAISE EXCEPTION '건수 불일치 %건: 가명화를 취소합니다', v_fail;
    END IF;
END $$;


-- ---------------------------------------------------------------------
-- 8단계. 원본 비우기: 원래 환자번호는 이제 vault에만 남습니다
-- ---------------------------------------------------------------------
TRUNCATE staging.trials, staging.cohorts, staging.example_patients, staging.pool_patients,
         staging.ongoing_patients, staging.archive_patients,
         staging.ongoing_adverse_events, staging.archive_adverse_events,
         staging.archive_trials, staging.match_results, staging.match_items;

COMMIT;
