"""계층 규칙: 도메인과 엔진은 바깥 계층이나 외부 라이브러리에 의존하지 않고, LLM은 A1에서만 쓴다."""
import ast
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2] / "src" / "trial_matching"
LLM = {"anthropic", "openai", "ollama", "transformers", "llama_index", "google"}


def imports(path):
    for node in ast.walk(ast.parse(path.read_text(encoding="utf-8"))):
        if isinstance(node, ast.Import):
            yield from (a.name for a in node.names)
        elif isinstance(node, ast.ImportFrom):
            assert node.level == 0, f"상대 import를 쓰지 않습니다: {path}"
            yield node.module


def test_inner_layers_have_no_outer_dependencies():
    allowed = {"domain": ("domain",), "engines": ("domain", "engines", "knowledge"),
               "knowledge": ("domain", "knowledge")}
    for folder, inner in allowed.items():
        for path in (ROOT / folder).rglob("*.py"):
            for name in imports(path):
                top, *rest = name.split(".")
                ok = rest and rest[0] in inner if top == "trial_matching" else top in sys.stdlib_module_names
                assert ok, f"{path.relative_to(ROOT)} → {name}"


def test_llm_is_used_only_by_a1():
    for path in ROOT.rglob("*.py"):
        where = path.relative_to(ROOT).as_posix()
        if where.startswith(("rag/", "infra/llm")):
            continue
        for name in imports(path):
            top = name.split(".")[0]
            assert top not in LLM and not top.startswith("langchain"), f"{where} → {name}"
