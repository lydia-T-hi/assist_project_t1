-- =====================================================================
-- CSV 원본을 staging에 적재 (psql 전용 명령)
-- 반드시 "데이터" 폴더로 이동한 뒤 psql에서 실행합니다:
--   cd "..\매칭플랫폼_설명문서와_데이터\데이터"
--   psql -d <DB이름> -f "..\..\db_가명화\03_load.sql"
-- CSV는 UTF-8(BOM 포함)이며, 첫 줄(헤더)은 건너뜁니다.
-- 05_ongoing_trials.csv는 01_trials.csv의 일부라서 적재하지 않습니다.
-- =====================================================================

\set ON_ERROR_STOP on

TRUNCATE staging.trials, staging.cohorts, staging.example_patients, staging.pool_patients,
         staging.ongoing_patients, staging.archive_patients,
         staging.ongoing_adverse_events, staging.archive_adverse_events,
         staging.archive_trials, staging.match_results, staging.match_items;

\copy staging.trials                 FROM '01_trials.csv'                     WITH (FORMAT csv, HEADER true, ENCODING 'UTF8')
\copy staging.cohorts                FROM '02_cohorts.csv'                    WITH (FORMAT csv, HEADER true, ENCODING 'UTF8')
\copy staging.example_patients       FROM '03_example_patients.csv'           WITH (FORMAT csv, HEADER true, ENCODING 'UTF8')
\copy staging.pool_patients          FROM '04_pool_patients.csv'              WITH (FORMAT csv, HEADER true, ENCODING 'UTF8')
\copy staging.ongoing_patients       FROM '05_ongoing_patients.csv'           WITH (FORMAT csv, HEADER true, ENCODING 'UTF8')
\copy staging.ongoing_adverse_events FROM '05_ongoing_adverse_events.csv'     WITH (FORMAT csv, HEADER true, ENCODING 'UTF8')
\copy staging.archive_trials         FROM '06_archive_trials.csv'             WITH (FORMAT csv, HEADER true, ENCODING 'UTF8')
\copy staging.archive_patients       FROM '06_archive_patients.csv'           WITH (FORMAT csv, HEADER true, ENCODING 'UTF8')
\copy staging.archive_adverse_events FROM '06_archive_adverse_events.csv'     WITH (FORMAT csv, HEADER true, ENCODING 'UTF8')
\copy staging.match_results          FROM '07_matching_expected_results.csv'  WITH (FORMAT csv, HEADER true, ENCODING 'UTF8')
\copy staging.match_items            FROM '07_matching_expected_items.csv'    WITH (FORMAT csv, HEADER true, ENCODING 'UTF8')
