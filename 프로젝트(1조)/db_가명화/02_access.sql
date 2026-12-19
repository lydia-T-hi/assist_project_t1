-- =====================================================================
-- 권한 분리: 에이전트는 research만, 관리자만 vault와 staging에 접근
-- 01_schema.sql 다음에 실행합니다.
-- =====================================================================

DO $$
BEGIN
    IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'agent_reader') THEN
        CREATE ROLE agent_reader NOLOGIN;      -- 에이전트·도구 계층이 쓰는 역할
    END IF;
    IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'pseudo_admin') THEN
        CREATE ROLE pseudo_admin NOLOGIN;      -- 가명화·재식별 담당자 역할
    END IF;
END $$;

-- 기본 권한 회수
REVOKE ALL ON SCHEMA staging, vault, research FROM PUBLIC;
REVOKE ALL ON ALL TABLES IN SCHEMA staging, vault, research FROM PUBLIC;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA vault FROM PUBLIC;

-- 에이전트: research 읽기만
GRANT USAGE  ON SCHEMA research TO agent_reader;
GRANT SELECT ON ALL TABLES IN SCHEMA research TO agent_reader;

-- 관리자: 세 영역 모두. 단, 재식별 기록은 추가·조회만 (수정·삭제 불가)
GRANT USAGE ON SCHEMA staging, vault, research TO pseudo_admin;
GRANT ALL   ON ALL TABLES IN SCHEMA staging, research TO pseudo_admin;
GRANT SELECT, INSERT ON vault.patient_identity, vault.pseudonym_map TO pseudo_admin;
GRANT SELECT ON vault.reid_log TO pseudo_admin;
GRANT EXECUTE ON FUNCTION vault.scrub_text(TEXT) TO pseudo_admin;


-- 재식별: 사유를 남겨야만 원래 번호를 돌려줍니다.
-- SECURITY DEFINER라서 호출자는 대응표를 직접 읽지 못해도 이 함수로만 조회할 수 있습니다.
CREATE OR REPLACE FUNCTION vault.reidentify(p_pseudo_id UUID, p_reason TEXT)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = vault, pg_temp
AS $$
DECLARE
    v_no TEXT;
BEGIN
    IF p_reason IS NULL OR length(trim(p_reason)) < 5 THEN
        RAISE EXCEPTION '재식별 사유를 5자 이상 입력해야 합니다';
    END IF;

    SELECT source_patient_no INTO v_no
      FROM vault.pseudonym_map
     WHERE pseudo_id = p_pseudo_id;

    IF v_no IS NULL THEN
        RAISE EXCEPTION '없는 가명 키입니다: %', p_pseudo_id;
    END IF;

    INSERT INTO vault.reid_log (pseudo_id, requested_by, reason)
    VALUES (p_pseudo_id, session_user, p_reason);

    RETURN v_no;
END $$;

REVOKE ALL ON FUNCTION vault.reidentify(UUID, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION vault.reidentify(UUID, TEXT) TO pseudo_admin;
