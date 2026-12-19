r"""A1 추출 성능을 잰다 (합성 자료 기준).  실행: .venv\Scripts\python eval\run_a1.py"""
import json
import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src"))

from trial_matching.rag.evaluate import evaluate

DATA = Path(os.environ.get("TRIAL_DATA_DIR", ROOT.parent / "매칭플랫폼_설명문서와_데이터" / "데이터"))
SETS = {"주어진 예시 (10번)": DATA / "10_irb_examples.json", "새 표현 문서": ROOT / "eval" / "data" / "a1_new_wording.json"}

sys.stdout.reconfigure(encoding="utf-8")
for title, path in SETS.items():
    scores = evaluate(json.loads(path.read_text(encoding="utf-8-sig")))
    correct, gold, predicted, review = (sum(getattr(s, k) for s in scores.values())
                                        for k in ("correct", "gold", "predicted", "review"))
    print(f"{title}: Recall {correct}/{gold} ({correct / gold:.1%}), Precision {correct}/{predicted} "
          f"({correct / predicted:.1%}), 사람에게 넘김 {review}")
    for name, s in scores.items():
        for error in s.errors:
            print(f"  {name} {error}")
