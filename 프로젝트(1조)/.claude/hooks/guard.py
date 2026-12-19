"""PreToolUse hook: 원본 데이터, 가명 대응표, 에이전트 경계를 실수로 어기는 것을 막는다.

실수 방지용이며 보안 경계가 아니다. 실제 보안은 DB 권한과 서버 권한이 맡는다.
"""
import json
import re
import sys
import unicodedata

SOURCE_DIR = "매칭플랫폼_설명문서와_데이터"
SRC = "/src/trial_matching/"

SECRET = re.compile(r"sk-ant-[\w-]{10,}|sk-[A-Za-z0-9_-]{32,}|AKIA[0-9A-Z]{16}|-----BEGIN [A-Z ]*PRIVATE KEY-----")
RRN = re.compile(r"(?<!\d)\d{6}-[1-4]\d{6}(?!\d)")
PHONE = re.compile(r"(?<!\d)01[016789]-\d{3,4}-\d{4}(?!\d)")
PATIENT_NO = re.compile(r"\bPT-(?:\d{3,}|[A-H])\b")
LLM_IMPORT = re.compile(
    r"^\s*(?:from|import)\s+(?:anthropic|openai|google\.generativeai|google\.genai|ollama|transformers|"
    r"langchain(?:_\w+)?|llama_index)\b", re.M)
OUTER_IMPORT = re.compile(
    r"^\s*(?:from|import)\s+(?:sqlalchemy|psycopg2?|fastapi|requests|httpx|"
    r"trial_matching\.(?:infra|api|rag|orchestrator))\b", re.M)
VAULT = re.compile(r"\bvault\.\w+")

DESTRUCTIVE = re.compile(
    r"(?:^|\s)(?:rm|mv|rmdir|del|truncate|Remove-Item|Move-Item|Rename-Item|Clear-Content|"
    r"Set-Content|Add-Content|Out-File|sed\s+-i)(?:\s|$)", re.I)


def norm(text):
    return unicodedata.normalize("NFC", text or "").replace("\\", "/")


def check_write(path, text):
    """(결정, 이유) 또는 None."""
    path = norm(path)
    if f"/{SOURCE_DIR}/" in path:
        return "deny", "원본 설명문서·데이터는 읽기 전용입니다. 가공한 결과는 다른 폴더에 만드세요."
    if SECRET.search(text):
        return "deny", "비밀키로 보이는 값이 있습니다. 환경 변수로 읽으세요."

    if "/trial-matching/" in path:
        if "/tests/" not in path and PATIENT_NO.search(text):
            return "deny", "원래 환자번호(PT-...)는 시험 코드에서만 쓸 수 있습니다. 가명 키를 쓰세요."
        if "/tests/" not in path and (RRN.search(text) or PHONE.search(text)):
            return "deny", "주민번호나 전화번호 형식의 값이 있습니다."

    if SRC in path:
        inner = path.split(SRC, 1)[1]
        if not inner.startswith(("rag/", "infra/llm")) and LLM_IMPORT.search(text):
            return "deny", "LLM은 A1(rag/)과 infra/llm에서만 쓸 수 있습니다."
        if inner.startswith(("domain/", "engines/")) and OUTER_IMPORT.search(text):
            return "deny", "도메인과 판정 엔진은 DB·네트워크·API 코드에 의존할 수 없습니다."
        if VAULT.search(text):
            return "deny", "제품 코드는 vault(가명 대응표)에 접근할 수 없습니다."
    return None


def check_shell(command, cwd):
    command = norm(command)
    in_source = f"/{SOURCE_DIR}" in norm(cwd)
    if re.search(r"\bpsql\b", command):
        if "01_schema.sql" in command:
            return "ask", "01_schema.sql은 가명 대응표를 지우고 새로 만듭니다. 모든 가명 키가 바뀝니다."
        if VAULT.search(command):
            return "ask", "vault(가명 대응표)에 접근하는 명령입니다. 관리자 작업이 맞는지 확인하세요."
    for part in re.split(r"[;|&\n]+", command):
        if DESTRUCTIVE.search(part) and (SOURCE_DIR in part or in_source):
            return "ask", "원본 데이터 폴더의 파일을 바꾸거나 지울 수 있는 명령입니다."
    if re.search(r">\s*[\"']?[^\"'|;&\n]*" + SOURCE_DIR, command):
        return "ask", "원본 데이터 폴더에 파일을 쓰는 명령입니다."
    return None


def main():
    event = json.loads(sys.stdin.buffer.read().decode("utf-8"))
    tool, data = event.get("tool_name"), event.get("tool_input") or {}
    if tool in ("Bash", "PowerShell"):
        found = check_shell(data.get("command"), event.get("cwd"))
    else:
        text = data.get("content") or data.get("new_string") or data.get("new_source") or ""
        found = check_write(data.get("file_path") or data.get("notebook_path"), text)
    if found:
        decision, reason = found
        print(json.dumps({"hookSpecificOutput": {
            "hookEventName": "PreToolUse",
            "permissionDecision": decision,
            "permissionDecisionReason": reason,
        }}))


if __name__ == "__main__":
    main()
