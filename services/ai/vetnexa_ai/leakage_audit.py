"""Checks a train / validation / test split for leaks before its results are trusted.

A split fails if any animal group, image file or near-identical image appears in more than one
set. Cross-validation runs this on every fold and stops if a fold fails.
"""

from __future__ import annotations

import hashlib
from itertools import combinations
from pathlib import Path

import numpy as np
from PIL import Image

from .dataset import Split

NEAR_DUPLICATE_BITS = 20


def _dhash(path: str, size: int = 16) -> np.ndarray:
    image = Image.open(path).convert("L").resize((size + 1, size), Image.BILINEAR)
    pixels = np.asarray(image, dtype=np.int16)
    return (pixels[:, 1:] > pixels[:, :-1]).flatten()


def audit_split(split: Split, check_images: bool = True) -> dict:
    """Returns the problems found (empty lists mean the split is clean)."""
    sets = {"train": split.train, "val": split.val, "test": split.test}
    problems: dict[str, list] = {"shared_groups": [], "shared_files": [], "near_identical": []}

    for (name_a, a), (name_b, b) in combinations(sets.items(), 2):
        groups = {s.group for s in a} & {s.group for s in b}
        problems["shared_groups"] += [f"{g} in {name_a} and {name_b}" for g in sorted(groups)]

    if check_images:
        digests: dict[str, str] = {}
        hashes: list[tuple[str, str, np.ndarray]] = []
        for name, samples in sets.items():
            for sample in samples:
                digest = hashlib.sha256(Path(sample.path).read_bytes()).hexdigest()
                if digest in digests and digests[digest] != name:
                    problems["shared_files"].append(
                        f"{sample.path} in {digests[digest]} and {name}"
                    )
                digests.setdefault(digest, name)
                hashes.append((name, sample.path, _dhash(sample.path)))
        matrix = np.stack([h for _, _, h in hashes]).astype(np.uint8)
        for i in range(len(hashes)):
            distance = (matrix[i + 1 :] != matrix[i]).sum(1)
            for j in np.nonzero(distance <= NEAR_DUPLICATE_BITS)[0]:
                other = hashes[i + 1 + int(j)]
                if other[0] != hashes[i][0]:
                    first = f"{Path(hashes[i][1]).name} ({hashes[i][0]})"
                    second = f"{Path(other[1]).name} ({other[0]})"
                    problems["near_identical"].append(f"{first} ~ {second}")
    problems["clean"] = not any(
        problems[key] for key in ("shared_groups", "shared_files", "near_identical")
    )
    return problems
