"""Builds the open-wound training data from the curated VetNexa dataset, without changing it.

    python -m vetnexa_ai.open_wound_data

Every photo in data/vetnexa-dataset/index.csv gets two separate labels: whether it shows an open
wound, and its skin label (healthy, a skin condition, or not assessable). From these it gets one
category: OPEN_WOUND, HEALTHY_SKIN, SKIN_CONDITION or NEEDS_REVIEW. Ringworm, mange, dermatitis
and other skin conditions are never counted as open wounds; borderline cases (hot spots,
abscesses, "uninjured", conflicting labels) go to NEEDS_REVIEW and are left out of training and
testing until a veterinarian has looked at them.

Photos of the same animal must stay together. Groups come from the clinic and supplementary
animal records; the research photos are grouped by their original case names (same day and
first number) and every set of near-identical images is joined, across all sections. Community
photos have no animal records: each starts as its own group (independence assumed, not known).

Half of the community skin-condition groups are kept out of training entirely, to measure how
often the model calls a skin condition an open wound.

Writes, beside index.csv (the originals are not changed):
  labels-v2.csv, groups-v2.csv, needs-review.csv, open-wound-summary.json
and a training pool of hard links under data/open-wound/pool/{open_wound,no_open_wound}/.
"""

from __future__ import annotations

import csv
import hashlib
import json
import os
import random
import re
import shutil
from collections import Counter, defaultdict
from dataclasses import dataclass
from pathlib import Path

import numpy as np
from PIL import Image

DATA = Path(__file__).resolve().parents[1] / "data"
ROOT = DATA / "vetnexa-dataset"
POOL = DATA / "open-wound" / "pool"

#: Labels for the clinic photos (clinic-labels-v2.csv): made by the project from the photos and
#: veterinary reference sources, as Dr Sumith asked; approved for use by him, not individually
#: vet-confirmed. Categories: OPEN_WOUND, NO_OPEN_WOUND_OTHER (lumps, swellings, no visible
#: wound) and NOT_SKIN (mouth and eye photos, which neither task uses).
CLINIC_LABELS_FILE = ROOT / "clinic-labels-v2.csv"


def load_clinic_labels(path: Path = CLINIC_LABELS_FILE) -> dict[str, dict]:
    if not path.exists():
        return {}
    with path.open(newline="") as handle:
        return {row["image_id"]: row for row in csv.DictReader(handle)}


#: Skin conditions that can look like or include an open lesion.
BORDERLINE_SKIN = {"hot_spot", "pododermatitis", "ear_hematoma", "hygroma", "skin_tumour"}
SKIN_CONDITIONS = {
    "ringworm",
    "mange_scabies",
    "fungal_infection",
    "dermatitis",
    "flea_allergy",
    "bacterial_dermatosis",
    "allergic_dermatitis",
    "dandruff_scaling",
    "alopecia",
    "acne",
    "eosinophilic_plaque",
    "leishmaniasis",
    "pemphigus",
    "otitis",
}
NEAR_DUPLICATE_BITS = 20  # of 256: near-identical images
HOLD_OUT_SEED = 42


@dataclass
class Labelled:
    image_id: str
    section: str
    path: Path
    open_wound: str  # yes / no / unsure
    skin: str  # healthy / <condition> / not_assessable / unsure
    category: str  # OPEN_WOUND / HEALTHY_SKIN / SKIN_CONDITION / NEEDS_REVIEW / EXCLUDED
    reason: str


def label_row(row: dict, clinic_labels: dict[str, dict] | None = None) -> Labelled:
    """The two labels and the category for one index row (preliminary, not vet-confirmed)."""
    image_id, section, category = row["image_id"], row["section"], row["category"]
    path = ROOT / row["dataset_path"]

    def make(open_wound: str, skin: str, cat: str, reason: str) -> Labelled:
        return Labelled(image_id, section, path, open_wound, skin, cat, reason)

    if section.startswith("1-"):
        clinic = (load_clinic_labels() if clinic_labels is None else clinic_labels).get(image_id)
        if clinic is None:
            return make("unsure", "unsure", "NEEDS_REVIEW", "clinic photo without a label")
        category = clinic["category"]
        skin = "dermatitis" if "skin disease" in clinic["label"].lower() else "not_assessable"
        return make(clinic["open_wound"], skin, category, f"clinic label: {clinic['label']}")
    if section.startswith("2-"):
        if category in ("clear-wound-type-preliminary", "wound-type-uncertain"):
            return make("yes", "not_assessable", "OPEN_WOUND", "preliminary label: wound")
        if category == "excluded":
            return make("unsure", "unsure", "EXCLUDED", "collage or bandaged (excluded before)")
        return make("unsure", "unsure", "NEEDS_REVIEW", f"supplementary: {category}")
    # Research and community skin sections: labels from the original datasets.
    if category == "healthy_skin":
        return make("no", "healthy", "HEALTHY_SKIN", "source label: healthy skin")
    if category == "wound_injury":
        return make("yes", "not_assessable", "OPEN_WOUND", "source label: wound or injury")
    if category == "uninjured":
        return make("no", "unsure", "NEEDS_REVIEW", "'uninjured' does not say the skin is healthy")
    if category in BORDERLINE_SKIN:
        return make("unsure", category, "NEEDS_REVIEW", f"{category} can look like an open lesion")
    if category in SKIN_CONDITIONS:
        return make("no", category, "SKIN_CONDITION", f"source label: {category}")
    return make("unsure", "unsure", "NEEDS_REVIEW", f"unknown category {category}")


def dhash(path: Path, size: int = 16) -> np.ndarray:
    image = Image.open(path).convert("L").resize((size + 1, size), Image.BILINEAR)
    pixels = np.asarray(image, dtype=np.int16)
    return (pixels[:, 1:] > pixels[:, :-1]).flatten()


class UnionFind:
    def __init__(self, items):
        self.parent = {item: item for item in items}

    def find(self, item):
        while self.parent[item] != item:
            self.parent[item] = self.parent[self.parent[item]]
            item = self.parent[item]
        return item

    def union(self, a, b):
        self.parent[self.find(a)] = self.find(b)


def read_csv(path: Path) -> list[dict]:
    with path.open(newline="") as handle:
        return list(csv.DictReader(handle))


def research_case_names() -> dict[str, str]:
    """Original case name (e.g. Dog210625_01_02_26) for each research photo, matched by hash."""
    by_hash = {}
    with (DATA / "skin-conditions" / "SKIN_SOURCES.csv").open(newline="") as handle:
        source_rows = list(csv.reader(handle))
    for row in source_rows:
        if len(row) > 7 and row[5] == "mendeley-5dbht54kw7":
            by_hash[row[7]] = row[1].split("5dbht54kw7-")[-1].replace("_pic0.jpg", "")
    names = {}
    for row in read_csv(ROOT / "index.csv"):
        if row["section"].startswith("3-"):
            digest = hashlib.sha256((ROOT / row["dataset_path"]).read_bytes()).hexdigest()
            names[row["image_id"]] = by_hash.get(digest, "")
    return names


def build_groups(rows: list[dict], items: dict[str, Labelled]):
    """Animal groups: records, research case names and near-identical images joined together."""
    uf = UnionFind(list(items))
    evidence: dict[str, set[str]] = defaultdict(set)
    by_record = defaultdict(list)
    for row in rows:
        if row["animal_group"] and row["image_id"] in items:
            by_record[row["animal_group"]].append(row["image_id"])
    for members in by_record.values():
        for other in members[1:]:
            uf.union(members[0], other)
        if len(members) > 1:
            for member in members:
                evidence[member].add("animal record")

    cases = research_case_names()
    by_case = defaultdict(list)
    for image_id, case in cases.items():
        match = re.match(r"[Dd]og(\d{6})_(\d+)_", case)
        if match and image_id in items:
            by_case[(match[1], match[2])].append(image_id)
    for members in by_case.values():
        for other in members[1:]:
            uf.union(members[0], other)
        if len(members) > 1:
            for member in members:
                evidence[member].add("research case name (same day and first number)")

    ids = sorted(items)
    hashes = np.stack([dhash(items[i].path) for i in ids]).astype(np.uint8)
    near_pairs = []
    for a in range(len(ids)):
        distance = (hashes[a + 1 :] != hashes[a]).sum(1)
        for b in np.nonzero(distance <= NEAR_DUPLICATE_BITS)[0]:
            first, second = ids[a], ids[a + 1 + int(b)]
            near_pairs.append((first, second, int(distance[b])))
            uf.union(first, second)
            evidence[first].add(f"near-identical to {second}")
            evidence[second].add(f"near-identical to {first}")

    groups = {}
    for image_id in ids:
        root = uf.find(image_id)
        groups[image_id] = "G" + hashlib.sha1(root.encode()).hexdigest()[:10]
    return groups, evidence, near_pairs


def build(verbose: bool = True) -> dict:
    rows = read_csv(ROOT / "index.csv")
    clinic_labels = load_clinic_labels()
    items = {row["image_id"]: label_row(row, clinic_labels) for row in rows}

    groups, evidence, near_pairs = build_groups(rows, items)

    # Near-identical images with different categories cannot both be right: a vet decides.
    for first, second, _ in near_pairs:
        a, b = items[first], items[second]
        if a.category != b.category and "EXCLUDED" not in (a.category, b.category):
            for item, other in ((a, b), (b, a)):
                if item.category != "NEEDS_REVIEW":
                    item.category, item.open_wound = "NEEDS_REVIEW", "unsure"
                    item.reason = f"near-identical to {other.image_id} but labelled differently"

    # Hold out about half of the community skin-condition groups (never trained on).
    community_skin_groups = sorted(
        {
            groups[i]
            for i, it in items.items()
            if it.category == "SKIN_CONDITION" and it.section.startswith("4-")
        }
    )
    rng = random.Random(HOLD_OUT_SEED)
    held_out_groups = set(rng.sample(community_skin_groups, len(community_skin_groups) // 2))
    # A held-out group must not have any photo in the training pool.
    held_out = sorted(i for i, it in items.items() if groups[i] in held_out_groups)

    # Files beside the index (the index itself is not changed).
    with open(ROOT / "labels-v2.csv", "w", newline="") as handle:
        writer = csv.writer(handle)
        writer.writerow(
            [
                "image_id",
                "open_wound",
                "skin_condition",
                "category",
                "label_source",
                "reason",
                "held_out_skin_probe",
            ]
        )
        for image_id in sorted(items):
            it = items[image_id]
            source = (
                "preliminary AI-assisted (not vet-confirmed)"
                if it.section[:2] in ("1-", "2-")
                else "original dataset label"
            )
            writer.writerow(
                [
                    image_id,
                    it.open_wound,
                    it.skin,
                    it.category,
                    source,
                    it.reason,
                    image_id in held_out,
                ]
            )
    with open(ROOT / "groups-v2.csv", "w", newline="") as handle:
        writer = csv.writer(handle)
        writer.writerow(["image_id", "group_id", "group_evidence", "independence"])
        for image_id in sorted(items):
            ev = sorted(evidence.get(image_id, set()))
            known = items[image_id].section[:2] in ("1-", "2-") or bool(ev)
            writer.writerow(
                [
                    image_id,
                    groups[image_id],
                    "; ".join(ev) or "none",
                    "known" if known else "assumed",
                ]
            )
    with open(ROOT / "needs-review.csv", "w", newline="") as handle:
        writer = csv.writer(handle)
        writer.writerow(["image_id", "section", "reason"])
        for image_id in sorted(items):
            it = items[image_id]
            if it.category == "NEEDS_REVIEW":
                writer.writerow([image_id, it.section, it.reason])

    # Training pool: hard links named with the shared animal group.
    if POOL.exists():
        shutil.rmtree(POOL)
    for name in ("open_wound", "no_open_wound"):
        (POOL / name).mkdir(parents=True)
    in_pool = Counter()
    for image_id, it in sorted(items.items()):
        if image_id in held_out or it.category not in (
            "OPEN_WOUND",
            "HEALTHY_SKIN",
            "SKIN_CONDITION",
            "NO_OPEN_WOUND_OTHER",
        ):
            continue
        folder = "open_wound" if it.category == "OPEN_WOUND" else "no_open_wound"
        os.link(
            it.path.resolve(),
            POOL / folder / f"{groups[image_id]}__{image_id}{it.path.suffix.lower()}",
        )
        in_pool[(folder, it.category, it.section[:1])] += 1

    summary = {
        "categories": Counter(it.category for it in items.values()),
        "pool": {f"{k[0]}/{k[1]}/section{k[2]}": v for k, v in sorted(in_pool.items())},
        "pool_totals": Counter(k[0] for k in in_pool.elements()),
        "held_out_skin_probe": len(held_out),
        "groups": len(set(groups.values())),
        "near_identical_pairs": [list(p) for p in near_pairs],
    }
    summary = json.loads(json.dumps(summary))
    (ROOT / "open-wound-summary.json").write_text(json.dumps(summary, indent=2))
    (DATA / "open-wound" / "held_out_skin.json").write_text(json.dumps(held_out))
    if verbose:
        print(
            json.dumps({k: v for k, v in summary.items() if k != "near_identical_pairs"}, indent=2)
        )
        print(f"near-identical pairs: {len(near_pairs)}")
    return summary


if __name__ == "__main__":
    build()
