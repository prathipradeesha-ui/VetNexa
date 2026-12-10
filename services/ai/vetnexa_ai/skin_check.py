"""Skin-condition check: a second, advisory model trained on real dog and cat photos.

It looks at the same photo as the wound check and suggests which common skin condition the photo
most resembles (healthy, ringworm, mange, other fungal infection, dermatitis). It is advisory only:
it never changes the triage outcome, which stays with the wound model, the symptom answers and the
safety rules. When the photo looks unlike the training photos, or no class is clearly ahead, it
says so instead of guessing.
"""

from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path

import numpy as np
import torch

from .model import load_checkpoint
from .ood import OODDetector
from .preprocessing import eval_transform
from .skin_dataset import SKIN_CLASS_LABELS

#: Below this calibrated confidence the check reports "unsure" rather than a condition.
MIN_CONFIDENCE = 0.55

SKIN_ADVICE = {
    "healthy": "The skin looks most like healthy skin. Keep an eye on it and check again if "
    "anything changes.",
    "ringworm": "The skin looks most like ringworm. It is contagious to other pets and people, "
    "so wash hands after touching the area and ask a vet to confirm and treat it.",
    "mange": "The skin looks most like mange or scabies (mites). Some types spread to other "
    "animals and people; a vet can confirm with a skin scrape and treat it.",
    "fungal_infection": "The skin looks most like a fungal infection. A vet can confirm it and "
    "prescribe the right treatment.",
    "dermatitis": "The skin looks most like inflamed or allergic skin (dermatitis, allergy or "
    "bacterial infection). Stop your pet scratching or licking it and ask a vet for advice.",
}


GENERIC_ADVICE = "Ask a vet to look at the skin; only a vet can confirm a skin condition."

#: Category names used by the audited nine-class model ("dog_mange_scabies") → advice keys.
_CATEGORY_TO_CONDITION = {"healthy_skin": "healthy", "mange_scabies": "mange"}


def condition_of(class_name: str) -> str:
    """Plain condition for a class name: "dog_mange_scabies" → "mange", "ringworm" → "ringworm"."""
    for prefix in ("dog_", "cat_"):
        if class_name.startswith(prefix):
            class_name = class_name[len(prefix) :]
    return _CATEGORY_TO_CONDITION.get(class_name, class_name)


def label_of(class_name: str) -> str:
    return SKIN_CLASS_LABELS.get(condition_of(class_name), class_name.replace("_", " "))


@dataclass
class SkinChecker:
    model: torch.nn.Module
    classes: list[str]
    temperature: float
    version: str
    ood: OODDetector | None = None
    #: True only for a model that passed an external validation test. No current model has.
    validated: bool = False

    @classmethod
    def from_checkpoint(cls, path: Path) -> SkinChecker:
        model, checkpoint = load_checkpoint(path)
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
        """Advisory skin-condition result for one RGB photo that passed the quality checks."""
        batch = eval_transform(image).unsqueeze(0)
        features = self.model.features(batch)
        logits = self.model.head(features)
        probs = torch.softmax(logits[0] / self.temperature, dim=0).numpy()
        pairs = zip(self.classes, probs, strict=True)
        probabilities = {name: round(float(p), 4) for name, p in pairs}
        top = max(probabilities, key=probabilities.get)
        confidence = probabilities[top]
        ood = self.ood.familiarity(features, logits)[0] if self.ood else None
        base = {
            "modelVersion": self.version,
            "probabilities": probabilities,
            "ood": ood,
            "validated": self.validated,
        }
        if ood and ood.get("outOfDistribution"):
            return {
                **base,
                "status": "UNFAMILIAR",
                "condition": None,
                "label": None,
                "confidence": None,
                "advice": "This photo looks different from the skin photos the check learned "
                "from, so it gives no suggestion. Please ask a vet if you are worried.",
            }
        if confidence < MIN_CONFIDENCE:
            return {
                **base,
                "status": "UNSURE",
                "condition": None,
                "label": None,
                "confidence": round(confidence, 4),
                "advice": "The check is not sure which skin condition this is. A vet can tell "
                "you, especially if the skin is red, itchy, crusty or losing hair.",
            }
        return {
            **base,
            "status": "SUGGESTED",
            "condition": condition_of(top),
            "label": label_of(top),
            "confidence": round(confidence, 4),
            "advice": SKIN_ADVICE.get(condition_of(top), GENERIC_ADVICE),
        }
