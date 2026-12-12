"""Evaluates the open-wound model from its 5-fold cross-validation, against the pass rules that
were fixed before any results were seen (they are not changed here):

  * open-wound recall on the held-out folds        >= 0.80
  * "no open wound" recall on the held-out folds   >= 0.85
  * held-out skin-condition photos called a wound  <= 0.30

Every photo in the training pool is tested exactly once (by the fold that did not train on it),
so all open-wound photos count. The skin-condition photos were never used by any fold. Each
figure comes with a 95% Wilson interval, a breakdown by photo source, and the leakage audit.

    python -m vetnexa_ai.evaluate_cv
"""

from __future__ import annotations

import csv
import json
import math
from collections import Counter, defaultdict
from pathlib import Path

import numpy as np
import torch
from torch.utils.data import DataLoader

from .dataset import Sample, Split, WoundDataset
from .leakage_audit import audit_split
from .model import load_checkpoint
from .preprocessing import eval_transform
from .train import predict_logits

AI = Path(__file__).resolve().parents[1]
MODELS = AI / "models" / "open-wound"
DATA = AI / "data"
REPORTS = AI / "reports" / "open-wound"
RULES = {"open_wound_recall": 0.80, "no_open_wound_recall": 0.85, "skin_false_alarm_max": 0.30}
SOURCES = {"C": "clinic", "P": "openly licensed", "V": "research camera", "K": "community"}


def wilson(k: int, n: int, z: float = 1.96) -> list[float]:
    if n == 0:
        return [0.0, 0.0]
    p = k / n
    d = 1 + z * z / n
    c = (p + z * z / (2 * n)) / d
    h = z * math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / d
    return [round(c - h, 3), round(c + h, 3)]


def rate(k: int, n: int) -> dict:
    return {"value": round(k / n, 3) if n else None, "k": k, "n": n, "ci95": wilson(k, n)}


def probabilities(model, checkpoint, samples: list[Sample]) -> np.ndarray:
    loader = DataLoader(WoundDataset(samples, eval_transform), batch_size=32)
    logits, _ = predict_logits(model, loader, "cpu")
    probs = torch.softmax(logits / checkpoint["temperature"], 1).numpy()
    return probs[:, checkpoint["classes"].index("open_wound")]


def image_id(path: str) -> str:
    return Path(path).stem.split("__")[-1]


def choose_threshold(probs: np.ndarray, labels: np.ndarray, target: float = 0.80) -> float:
    """The highest decision threshold whose open-wound recall on these (validation) photos is at
    least `target`; the highest keeps false alarms as low as possible. Chosen on validation photos
    only, never on the test photos it is then used for."""
    wounds = probs[labels == 1]
    if len(wounds) == 0:
        return 0.5
    for threshold in np.round(np.arange(0.95, 0.04, -0.01), 2):
        if (wounds >= threshold).mean() >= target:
            return float(threshold)
    return 0.05


def evaluate(
    models: Path = MODELS, report_name: str = "cv-evaluation", tune_threshold: bool = False
) -> dict:
    labels = {}
    with (DATA / "vetnexa-dataset" / "labels-v2.csv").open(newline="") as handle:
        for row in csv.DictReader(handle):
            labels[row["image_id"]] = row
    index = {}
    with (DATA / "vetnexa-dataset" / "index.csv").open(newline="") as handle:
        for row in csv.DictReader(handle):
            index[row["image_id"]] = row

    truth, predicted, kinds, audits, fold_versions = [], [], [], [], []
    skin = [
        Sample(str(DATA / "vetnexa-dataset" / index[i]["dataset_path"]), 0, i)
        for i in json.loads((DATA / "open-wound" / "held_out_skin.json").read_text())
    ]
    skin_alarm_by_fold = []
    thresholds: list[float] = []
    for fold in range(5):
        model, checkpoint = load_checkpoint(models / f"fold-{fold}" / "open-wound-classifier.pt")
        fold_versions.append(checkpoint["version"])
        split = Split.load(models / f"fold-{fold}" / "split.json")
        audit = audit_split(split)
        audits.append({"fold": fold, "clean": audit["clean"]})
        if not audit["clean"]:
            raise SystemExit(f"Fold {fold} leaks: {audit}")
        threshold = 0.5
        if tune_threshold:
            val_p = probabilities(model, checkpoint, split.val)
            threshold = choose_threshold(val_p, np.array([sample.label for sample in split.val]))
        thresholds.append(threshold)
        p = probabilities(model, checkpoint, split.test)
        for sample, prob in zip(split.test, p, strict=True):
            truth.append(sample.label)
            predicted.append(int(prob >= threshold))
            iid = image_id(sample.path)
            kinds.append((labels[iid]["category"], SOURCES[iid[4]]))
        skin_p = probabilities(model, checkpoint, skin)
        skin_alarm_by_fold.append(int((skin_p >= threshold).sum()))

    truth_a, pred_a = np.array(truth), np.array(predicted)
    wounds, others = truth_a == 1, truth_a == 0
    tp = int((pred_a[wounds] == 1).sum())
    tn = int((pred_a[others] == 0).sum())
    fp = int((pred_a[others] == 1).sum())
    fn = int((pred_a[wounds] == 0).sum())

    by_kind: dict[str, Counter] = defaultdict(Counter)
    for (category, source), t, p in zip(kinds, truth, predicted, strict=True):
        key = f"{category} / {source}"
        by_kind[key]["n"] += 1
        by_kind[key]["called_open_wound"] += p
        by_kind[key]["correct"] += int(t == p)

    skin_n = len(skin)
    skin_mean = sum(skin_alarm_by_fold) / (5 * skin_n)
    result = {
        "rules": RULES,
        "decision_threshold": {
            "chosen_on": "each fold's validation photos" if tune_threshold else "fixed",
            "rule": "highest threshold with validation open-wound recall >= 0.80"
            if tune_threshold
            else "0.5",
            "by_fold": thresholds,
        },
        "cross_validation": {
            "folds": 5,
            "fold_models": fold_versions,
            "tested_photos": len(truth),
            "confusion_rows_true": {
                "open_wound": {"called_open_wound": tp, "called_no_open_wound": fn},
                "no_open_wound": {"called_open_wound": fp, "called_no_open_wound": tn},
            },
            "open_wound_recall": rate(tp, tp + fn),
            "open_wound_precision": rate(tp, tp + fp),
            "no_open_wound_recall": rate(tn, tn + fp),
            "healthy_skin_cleared": rate(
                sum(
                    1
                    for (c, _), p in zip(kinds, predicted, strict=True)
                    if c == "HEALTHY_SKIN" and p == 0
                ),
                sum(1 for c, _ in kinds if c == "HEALTHY_SKIN"),
            ),
            "by_category_and_source": {k: dict(v) for k, v in sorted(by_kind.items())},
            "leakage_audit": audits,
        },
        "held_out_skin_conditions": {
            "n": skin_n,
            "called_open_wound_by_fold": skin_alarm_by_fold,
            "mean_rate": round(skin_mean, 3),
            "ci95_of_mean": wilson(round(skin_mean * skin_n), skin_n),
        },
    }
    result["passes"] = {
        "open_wound_recall": result["cross_validation"]["open_wound_recall"]["value"]
        >= RULES["open_wound_recall"],
        "no_open_wound_recall": result["cross_validation"]["no_open_wound_recall"]["value"]
        >= RULES["no_open_wound_recall"],
        "skin_false_alarm": skin_mean <= RULES["skin_false_alarm_max"],
    }
    result["passes"]["all"] = all(result["passes"].values())

    REPORTS.mkdir(parents=True, exist_ok=True)
    (REPORTS / f"{report_name}.json").write_text(json.dumps(result, indent=2))
    return result


if __name__ == "__main__":
    import argparse

    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--models-dir", default=str(MODELS), help="folder with fold-0 … fold-4")
    parser.add_argument("--report-name", default="cv-evaluation")
    parser.add_argument(
        "--tune-threshold",
        action="store_true",
        help="choose each fold's decision threshold on its validation photos (recall >= 0.80)",
    )
    args = parser.parse_args()
    report = evaluate(Path(args.models_dir), args.report_name, args.tune_threshold)
    print(json.dumps(report, indent=2))
