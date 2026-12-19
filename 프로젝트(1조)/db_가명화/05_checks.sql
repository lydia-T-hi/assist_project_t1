-- =====================================================================
-- 가명화 결과 점검
-- 04_pseudonymize.sql 실행 후에 돌립니다. 각 점검의 기대 결과를 주석에 적었습니다.
-- =====================================================================

\set ON_ERROR_STOP on
\pset footer off

\echo '[점검 1] 테이블별 행 수'
SELECT 'trial' AS 테이블, count(*) FROM research.trial
UNION ALL SELECT 'patient',            count(*) FROM research.patient
UNION ALL SELECT 'patient_lab',        count(*) FROM research.patient_lab
UNION ALL SELECT 'patient_medication', count(*) FROM research.patient_medication
UNION ALL SELECT 'waitlist',           count(*) FROM research.waitlist
UNION ALL SELECT 'enrollment',         count(*) FROM research.enrollment
UNION ALL SELECT 'adverse_event',      count(*) FROM research.adverse_event
UNION ALL SELECT 'match_result',       count(*) FROM research.match_result
UNION ALL SELECT 'match_item',         count(*) FROM research.match_item
UNION ALL SELECT 'vault.pseudonym_map', count(*) FROM vault.pseudonym_map;


\echo '[점검 2] research 영역에 원래 환자번호(PT-...)가 남아 있는가  →  기대: 0건'
DO $$
DECLARE
    c RECORD;
    v_hits BIGINT;
    v_total BIGINT := 0;
BEGIN
    FOR c IN
        SELECT table_name, column_name
          FROM information_schema.columns
         WHERE table_schema = 'research'
           AND data_type IN ('text', 'character varying')
           AND table_name IN (SELECT table_name FROM information_schema.tables
                               WHERE table_schema = 'research' AND table_type = 'BASE TABLE')
    LOOP
        EXECUTE format('SELECT count(*) FROM research.%I WHERE %I ~ %L',
                       c.table_name, c.column_name, 'PT-[A-Z0-9]+')
           INTO v_hits;
        IF v_hits > 0 THEN
            RAISE NOTICE '  남아 있음: research.%.% (%건)', c.table_name, c.column_name, v_hits;
        END IF;
        v_total := v_total + v_hits;
    END LOOP;
    RAISE NOTICE '  원래 환자번호 노출: 총 %건', v_total;
END $$;


\echo '[점검 3] staging에 원본이 남아 있는가  →  기대: 0'
SELECT (SELECT count(*) FROM staging.example_patients)
     + (SELECT count(*) FROM staging.pool_patients)
     + (SELECT count(*) FROM staging.ongoing_patients)
     + (SELECT count(*) FROM staging.archive_patients)
     + (SELECT count(*) FROM staging.match_results) AS staging_남은_행;


\echo '[점검 4] FK 연결: 가명 키로 JOIN해도 환자 단위 분석이 되는가 (환자별 과제·이상사례 수 상위 5명)'
SELECT left(e.pseudo_id::text, 8) || '…' AS 가명키,
       count(DISTINCT e.trial_id)        AS 등록_과제수,
       count(a.ae_id)                    AS 이상사례수,
       max(a.grade)                      AS 최고등급
  FROM research.enrollment e
  LEFT JOIN research.adverse_event a ON a.enrollment_id = e.enrollment_id
 GROUP BY e.pseudo_id
 ORDER BY 이상사례수 DESC
 LIMIT 5;


\echo '[점검 5] 에이전트 권한: agent_reader는 대응표를 읽을 수 없어야 함  →  기대: 권한 없음'
SET ROLE agent_reader;
DO $$
BEGIN
    PERFORM 1 FROM vault.pseudonym_map LIMIT 1;
    RAISE NOTICE '  실패: agent_reader가 대응표를 읽었습니다';
EXCEPTION WHEN insufficient_privilege THEN
    RAISE NOTICE '  통과: agent_reader는 vault.pseudonym_map을 읽을 수 없습니다';
END $$;

\echo '         agent_reader는 매칭 입력 뷰를 읽을 수 있어야 함  →  기대: 환자 1명 출력'
SELECT left(pseudo_id::text, 8) || '…' AS 가명키, cancer, biomarker, age, labs, meds
  FROM research.v_patient_for_matching
 WHERE labs IS NOT NULL
 ORDER BY pseudo_id
 LIMIT 1;
RESET ROLE;


\echo '[점검 6] 재식별: 사유 없이 요청하면 거부, 사유가 있으면 기록 후 반환'
DO $$
DECLARE
    v_id UUID;
    v_no TEXT;
BEGIN
    SELECT pseudo_id INTO v_id FROM vault.pseudonym_map ORDER BY source_patient_no LIMIT 1;

    BEGIN
        PERFORM vault.reidentify(v_id, '');
        RAISE NOTICE '  실패: 사유 없이 재식별되었습니다';
    EXCEPTION WHEN raise_exception THEN
        RAISE NOTICE '  통과: 사유 없는 재식별 거부';
    END;

    v_no := vault.reidentify(v_id, '점검 스크립트 동작 확인');
    RAISE NOTICE '  통과: 사유를 남기고 재식별됨 (기록 %건)',
                 (SELECT count(*) FROM vault.reid_log WHERE pseudo_id = v_id);
END $$;


\echo '[점검 7] 준식별자 위험: 암종·바이오마커·나이·치료선 조합이 1명뿐인 환자 수'
\echo '         (1명뿐인 조합은 다른 정보와 결합하면 재식별될 수 있어 나이를 구간으로 바꾸는 등의 처리를 검토)'
SELECT count(*) AS 유일조합_환자수,
       (SELECT count(*) FROM research.patient WHERE age IS NOT NULL) AS 프로필_있는_환자수
  FROM (SELECT cancer, biomarker, age, line
          FROM research.patient
         WHERE age IS NOT NULL
         GROUP BY cancer, biomarker, age, line
        HAVING count(*) = 1) g;
