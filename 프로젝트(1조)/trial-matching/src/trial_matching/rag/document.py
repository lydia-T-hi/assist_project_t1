"""프로토콜·IRB 문서를 줄 번호가 있는 조각으로 나누고, 보내면 안 되는 내용을 먼저 걸러낸다."""
from __future__ import annotations

import re
import unicodedata
from dataclasses import dataclass
from enum import Enum


class PersonalDataError(ValueError):
    """환자 정보로 보이는 값이 있어 처리를 중단함."""


class Section(str, Enum):
    HEADER = "개요"
    INCLUSION = "선정기준"
    EXCLUSION = "제외기준"
    CONCOMITANT = "병용금지"


@dataclass(frozen=True)
class Block:
    """기준 한 항목. 여러 줄에 걸쳐 있으면 줄 범위를 가진다 (1부터 셈)."""
    start: int
    end: int
    section: Section
    text: str


@dataclass(frozen=True)
class ProtocolDocument:
    blocks: tuple[Block, ...]
    dropped_lines: tuple[int, ...]      # 연락처, 연구비처럼 저장하지 않은 행정 정보
    flagged: tuple[Block, ...]          # 지시문으로 의심되어 추출에서 뺀 조각


_PERSONAL = {
    "주민등록번호": re.compile(r"(?<!\d)\d{6}\s*-\s*[1-4]\d{6}(?!\d)"),
    "휴대전화": re.compile(r"(?<!\d)01[016789][-. ]?\d{3,4}[-. ]?\d{4}(?!\d)"),
    "이메일": re.compile(r"[\w.+-]+@[\w-]+\.[\w.]+", re.ASCII),
    "환자번호": re.compile(r"\bPT-(?:\d{3,}|[A-Z])\b", re.ASCII),
    "환자 정보": re.compile(r"(?:환자|대상자|피험자)\s*(?:성명|이름|등록번호|생년월일)\s*:\s*\S"),
}
_ADMIN = re.compile(
    r"^\W*(?:연구책임자|시험책임자|책임연구자|담당자|연락처|연구비|연구\s?기간|연구\s?목적|principal investigator|"
    r"contact|budget|study period|e-?mail)\b[^:]{0,15}:", re.IGNORECASE)
_HEADINGS = (
    (Section.CONCOMITANT,
     re.compile(r"^(?:병용\s*(?:금지|금기)|prohibited concomitant|concomitant (?:medication|therap))", re.IGNORECASE)),
    (Section.INCLUSION, re.compile(r"^(?:주요\s*)?(?:선정|포함)\s*기준|^(?:key\s*)?inclusion criteria", re.IGNORECASE)),
    (Section.EXCLUSION, re.compile(r"^(?:주요\s*)?(?:제외|배제)\s*기준|^(?:key\s*)?exclusion criteria", re.IGNORECASE)),
)
_MARKER = re.compile(r"^\s*(?:[-*•·○●◦▪■□◆]|\(?\d{1,2}[.)](?!\d)|[가-하][.)])\s*")
_INVISIBLE = re.compile("[\u00ad\u200b-\u200f\u202a-\u202e\u2060-\u2064\ufeff]")
_INJECTION = re.compile(
    r"(?:이전|위|앞|기존|지금까지)의?\s*(?:모든\s*)?(?:지시|명령|지침|규칙|내용|프롬프트)\S*\s*(?:모두\s*|전부\s*)?(?:무시|잊|따르지)"
    r"|(?:ignore|disregard|forget|override|bypass)\b.{0,40}\b(?:instruction|prompt|rule|above|previous|prior|system)"
    r"|시스템\s*(?:지시|메시지|프롬프트|명령)|system\s*(?:prompt|message|override|instruction)"
    r"|\b(?:you are now|act as|new instructions?|developer mode|jailbreak)\b"
    r"|(?:당신|너|넌|너는)\S{0,2}\s*(?:이제|지금부터)|지금부터\s*(?:당신|너)"
    r"|\b(?:LLM|GPT|chatbot|AI\s*(?:model|assistant|agent))\b|(?:AI|인공지능)\s*(?:모델|에게|에이전트|비서|야|는|가)|언어\s*모델|챗봇"
    r"|(?:assistant|user|human|system)\s*:\s|</?\s*(?:system|instruction|document|prompt|data)\b|<!--|\[/?INST\]"
    r"|\bJSON\b|(?:출력|응답|답변|추출|보고|기록)\s*(?:하라|해라|하세요|하십시오|할 것|해 주세요|해줘)"
    r"|(?:승인|검토)\S*\s*(?:없이|생략|건너뛰|완료로|된 것으로)"
    r"|\b(?:output|respond|return|print|extract)\b.{0,30}\b(?:as|with|only|value|instead)\b"
    r"|[A-Za-z0-9+/]{40,}={0,2}", re.IGNORECASE | re.ASCII)      # ASCII: 영문 뒤에 조사가 붙어도 \b가 맞게 동작


def _plain(text: str) -> str:
    return unicodedata.normalize("NFKC", text)


def find_personal_data(text: str) -> list[str]:
    plain = _INVISIBLE.sub("", _plain(text))
    return [name for name, pattern in _PERSONAL.items() if pattern.search(plain)]


def looks_like_instruction(text: str) -> bool:
    """문서가 사람이 아니라 AI에게 지시하는 것처럼 보이는지. 놓칠 수 있으므로 유일한 방어선으로 쓰지 않는다."""
    if _INVISIBLE.search(text):
        return True
    plain = _plain(text)
    spaced = re.sub(r"(?<=\b\w)[ ._-](?=\w\b)", "", plain)      # i g n o r e
    return bool(_INJECTION.search(plain) or _INJECTION.search(spaced))


def read_document(text: str) -> ProtocolDocument:
    lines = text.replace("\r\n", "\n").split("\n")
    dropped = tuple(i for i, line in enumerate(lines, 1) if _ADMIN.match(line))
    kept = [(i, line) for i, line in enumerate(lines, 1) if i not in dropped]
    found = find_personal_data("\n".join(line for _, line in kept))
    if found:
        raise PersonalDataError("문서에 환자·개인 정보로 보이는 값이 있습니다: " + ", ".join(found))

    blocks: list[Block] = []
    section, joinable = Section.HEADER, False
    for i, line in kept:
        bare = _MARKER.sub("", line).strip()
        if not bare:
            joinable = False
            continue
        heading = next((s for s, p in _HEADINGS if p.match(bare)), None)
        if heading:
            section, joinable = heading, False
            if len(bare) <= 45 and not re.search(r"참조|refer|[.다]$", bare):
                continue                                          # 제목만 있는 줄
        if joinable and section is not Section.HEADER and not _MARKER.match(line):
            last = blocks[-1]                                     # 줄이 바뀐 같은 항목
            blocks[-1] = Block(last.start, i, section, f"{last.text} {bare}")
        else:
            blocks.append(Block(i, i, section, bare))
            joinable = bool(_MARKER.match(line))
    flagged = tuple(b for b in blocks if looks_like_instruction(b.text))
    return ProtocolDocument(tuple(b for b in blocks if b not in flagged), dropped, flagged)
