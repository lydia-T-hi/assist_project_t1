"""A4 약물 지식: 이름 → 성분 → 계열·기전·약효분류를 잇는 지식베이스.

자료는 세 가지를 합친다.
- 13번 시연용 KB: 계열, QT·P-gp 표시, 한글 상품명
- 14번 curated: FDA 예시표 등급과 초기 시연표. 둘이 다르면 더 엄격한 쪽이 판정에 쓰인다
- 14번 register: 식약처 DUR 등록부. 이름과 약효분류만 있고 상호작용은 평가된 적이 없다

13번의 gold_only는 시험 정답이므로 읽지 않는다.
"""
from __future__ import annotations

import re
from collections.abc import Iterable, Mapping
from dataclasses import dataclass
from typing import Any

# 계열을 알려 주지 않는 자리표시 값
_NO_CLASS = {"other", "FDA 예시표 성분", "register entry (not assessed)"}
_ROLE = {"inh": "inhibitor", "ind": "inducer"}
_TOPICAL_CLASS = re.compile(r"\[(131|132|26\d)\]")
MAIN_CLASS_SHARE = 0.25      # 품목의 25% 이상이 속한 분류만 그 성분의 분류로 본다

Composition = frozenset[str]


def normalize(name: str) -> str:
    return re.sub(r"[^0-9a-z가-힣]", "", name.lower())


@dataclass(frozen=True)
class Fact:
    enzyme: str
    role: str
    strength: str
    source: str


@dataclass(frozen=True)
class Ingredient:
    key: str
    name: str
    cls: str | None = None               # 약효 계열. None이면 모름
    facts: tuple[Fact, ...] = ()
    tags: frozenset[str] = frozenset()
    mechanism_assessed: bool = False     # 효소·수송체 상호작용을 평가한 성분인지
    tags_assessed: bool = False          # QT, P-gp 표시를 평가한 성분인지
    dur_classes: frozenset[str] = frozenset()


@dataclass(frozen=True)
class Rule:
    code: str
    rule_id: str
    label: str
    mech: tuple[str, str, str] | None = None
    tag: str | None = None
    cls: str | None = None

    def matches(self, ing: Ingredient) -> Fact | bool:
        if self.mech:
            enzyme, role, strength = self.mech
            return next((f for f in ing.facts if (f.enzyme, f.role, f.strength) == (enzyme, role, strength)), False)
        return self.tag in ing.tags if self.tag else ing.cls == self.cls


@dataclass(frozen=True)
class KnowledgeBase:
    version: str
    ingredients: Mapping[str, Ingredient]
    names: Mapping[str, frozenset[Composition]]       # 정규화한 이름 → 가능한 조성
    topical_names: frozenset[str]
    rules: Mapping[str, Rule]
    profiles: Mapping[str, tuple[tuple[Rule, str], ...]]
    class_map: Mapping[str, frozenset[str]]           # 약효분류 번호 → 추정 계열
    risk_classes: Mapping[str, frozenset[str]]        # 규칙 → 해당 약들이 속한 약효분류
    alternatives: Mapping[str, tuple[str, ...]]


class _Builder:
    def __init__(self) -> None:
        self.info: dict[str, dict[str, Any]] = {}
        self.key_of: dict[str, str] = {}
        self.names: dict[str, set[Composition]] = {}

    def add(self, entry: Mapping[str, Any], names: Iterable[str], cls: str, facts: Iterable[Fact], **flags: Any) -> None:
        names = [n for n in map(normalize, (entry["id"], *names)) if n]
        key = next((self.key_of[n] for n in names if n in self.key_of), names[0])
        info = self.info.setdefault(key, {"name": entry["id"], "cls": None, "facts": [], "tags": set()})
        if info["cls"] is None and cls not in _NO_CLASS:
            info["cls"] = cls
        info["facts"] += [f for f in facts if f not in info["facts"]]
        info["tags"] |= set(flags.pop("tags", ()))
        info.update({k: True for k, v in flags.items() if v})
        for n in names:
            if self.key_of.setdefault(n, key) != key:
                raise ValueError(f"한 이름이 두 성분에 쓰였습니다: {n}")
            self.names.setdefault(n, set()).add(frozenset([key]))


def build(demo: Mapping[str, Any], full: Mapping[str, Any], rules: Mapping[str, Any], version: str) -> KnowledgeBase:
    b = _Builder()
    for e in demo["curated"]:
        facts = [Fact(enzyme, _ROLE[role], strength, "시연용 KB") for enzyme, role, strength in e["mech"]]
        b.add(e, [e["en"], e["ko"], *e["syn"], *e["brandsEn"], *e["brandsKo"]], e["cls"], facts,
              tags=e["tags"], mechanism_assessed=True, tags_assessed=True)
    for e in full["curated"]:
        facts = [Fact(f["e"], f["r"], f["s"], source) for field, source in
                 (("mech", "FDA 예시표"), ("mechDemo", "FDA 예시표"), ("mechOrig", "초기 시연표")) for f in e[field]]
        b.add(e, [*e["ko"], *e.get("koDemo", []), *e["syn"], *e["brand"], *e["heldBrand"]], e["cls"], facts,
              mechanism_assessed=True)
    for e in demo["register"]:           # 평가된 적 없는 성분의 영문명과 상품명
        b.add(e, [e["en"], e["ko"], *e["syn"], *e["brandsEn"], *e["brandsKo"]], e["cls"], [])

    reg = full["register"]
    key_by_index: dict[int, str] = {}
    for name, i in reg["surf"].items():
        if normalize(name) in b.key_of:
            key_by_index.setdefault(i, b.key_of[normalize(name)])
    for name, value in reg["prod"].items():      # 같은 상품명이면 표기가 달라도 같은 성분 (마이카민: 미카펀긴 = 미카펑긴)
        if isinstance(value, list) and len(value) == 1 and normalize(name) in b.key_of:
            key_by_index.setdefault(value[0], b.key_of[normalize(name)])

    class_no = [re.match(r"\[(\d+)\]", c)[1] for c in reg["classNos"]]
    dur_classes: dict[str, set[str]] = {}
    for i, ing in enumerate(reg["ing"]):
        key = key_by_index.setdefault(i, f"dur:{ing['n']}")
        b.info.setdefault(key, {"name": ing["n"], "cls": None, "facts": [], "tags": set()})
        total = sum(ing["cc"])
        dur_classes.setdefault(key, set()).update(
            class_no[c] for c, n in zip(ing["c"], ing["cc"]) if n / total >= MAIN_CLASS_SHARE)

    for name, i in reg["surf"].items():
        b.names.setdefault(normalize(name), set()).add(frozenset([key_by_index[i]]))
    for name, value in reg["prod"].items():
        compositions = value["amb"] if isinstance(value, dict) else [value]
        b.names.setdefault(normalize(name), set()).update(frozenset(key_by_index[i] for i in c) for c in compositions)
    topical = frozenset(normalize(n) for n, v in reg["pex"].items() if _TOPICAL_CLASS.match(v[3]))

    ingredients = {
        key: Ingredient(key, v["name"], v["cls"], tuple(v["facts"]), frozenset(v["tags"]),
                        v.get("mechanism_assessed", False), v.get("tags_assessed", False),
                        frozenset(dur_classes.get(key, ())))
        for key, v in b.info.items()}

    rule_map = {}
    for code, r in rules["rules"].items():
        test = r["test"]
        mech = (test["mech"][0], _ROLE[test["mech"][1]], test["mech"][2]) if "mech" in test else None
        rule_map[code] = Rule(code, r["id"], r["label"], mech, test.get("tag"), test.get("cls"))
    risk = {code: frozenset(c for ing in ingredients.values() if rule.matches(ing) for c in ing.dur_classes)
            for code, rule in rule_map.items()}
    return KnowledgeBase(
        version=version, ingredients=ingredients,
        names={n: frozenset(c) for n, c in b.names.items() if n},
        topical_names=topical, rules=rule_map,
        profiles={p: tuple((rule_map[c], level) for c, level in v["rules"]) for p, v in rules["profile_types"].items()},
        class_map={no: frozenset(v["cls"]) for no, v in rules["class_map"].items()},
        risk_classes=risk,
        alternatives={b.key_of[normalize(k)]: tuple(b.key_of[normalize(a)] for a in v)
                      for k, v in rules["alternatives"].items()},
    )
