"""Open-wound check: an advisory model trained on real dog and cat photos.

It answers one question about a photo that passed the quality checks: does it look like it shows
an open wound? It was trained on 168 open-wound photos and 533 photos without one (healthy skin
and skin conditions) and passed the project's three rules in grouped 5-fold cross-validation
(open wounds found 0.81, "no open wound" correct 0.88, held-out skin conditions called a wound
0.19). On its own held-out test split (100 photos never used in training) it found 19 of 24
open wounds and cleared 69 of 76 other photos. It has not been validated by a veterinarian
or on an external test set.

It is advisory only: it never changes the triage outcome, and it never reassures. When it does
not see an open wound it says that this does not rule one out, because it misses about one wound
in five.
"""

from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path

import numpy as np
import torch

from .config import OPEN_WOUND_UNSURE_FROM
from .model import load_checkpoint
from .ood import OODDetector
from .preprocessing import eval_transform

OPEN_WOUND = "open_wound"

#: Decision threshold used in the cross-validation that passed the rules (fixed, not tuned).
THRESHOLD = 0.5

SEEN_ADVICE = (
    "The photo looks like it shows an open wound. Keep it clean, stop your pet licking it and "
    "ask a vet to check it, especially if it is deep, bleeding, swollen or smells bad."
)
NOT_SEEN_ADVICE = (
    "The check could not confirm an open wound in this photo. This does not rule one out: it "
    "misses about one open wound in five. Trust what you see, and ask a vet if you are worried."
)
#: A NOT_SEEN score close to the threshold (OPEN_WOUND_UNSURE_FROM up to 0.5): could not tell.
UNSURE_ADVICE = (
    "The check could not tell whether this photo shows an open wound: its score was close to the "
    "cut-off. If you can see a wound, treat it as one: keep it clean, stop your pet licking it "
    "and ask a vet to check it."
)
UNFAMILIAR_ADVICE = (
    "This photo looks different from the photos the check learned from, so it gives no answer. "
    "Please ask a vet if you are worried."
)


@dataclass
class OpenWoundChecker:
    model: torch.nn.Module
    classes: list[str]
    temperature: float
    version: str
    ood: OODDetector | None = None
    #: True only for a model that passed an external validation test. This one has not.
    validated: bool = False

    @classmethod
    def from_checkpoint(cls, path: Path) -> OpenWoundChecker:
        model, checkpoint = load_checkpoint(path)
        if OPEN_WOUND not in checkpoint["classes"]:
            raise ValueError(f"{path} is not an open-wound model")
        ood = checkpoint.get("ood")
        return cls(
            model,
            checkpoint["classes"],
            checkpoint["temperature"],
            checkpoint["version"],
            OODDetector.from_dict(ood) if ood else None,
        )

    @torch.no_grad()
    def check(self, image: np.ndarray) -> dict:
        """Advisory open-wound result for one RGB photo that passed the quality checks."""
        batch = eval_transform(image).unsqueeze(0)
        features = self.model.features(batch)
        logits = self.model.head(features)
        probs = torch.softmax(logits[0] / self.temperature, dim=0).numpy()
        probability = float(probs[self.classes.index(OPEN_WOUND)])
        ood = self.ood.familiarity(features, logits)[0] if self.ood else None
        base = {
            "modelVersion": self.version,
            "threshold": THRESHOLD,
            "validated": self.validated,
            "ood": ood,
        }
        if ood and ood.get("outOfDistribution"):
            return {
                **base,
                "status": "UNFAMILIAR",
                "probability": None,
                "advice": UNFAMILIAR_ADVICE,
            }
        if probability >= THRESHOLD:
            return {
                **base,
                "status": "OPEN_WOUND",
                "probability": round(probability, 4),
                "advice": SEEN_ADVICE,
            }
        return {
            **base,
            "status": "NOT_SEEN",
            "probability": round(probability, 4),
            "advice": UNSURE_ADVICE if probability >= OPEN_WOUND_UNSURE_FROM else NOT_SEEN_ADVICE,
        }
