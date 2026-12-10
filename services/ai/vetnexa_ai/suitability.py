"""Photo suitability: does the photo look like an animal at all?

A general image classifier (ResNet-18 trained on ImageNet, loaded from a local file, never
downloaded at run time) gives the share of its probability that falls on animal classes
(ImageNet classes 0-397, which include 118 dog breeds and the domestic cats). A photo whose
animal share is below MIN_ANIMAL_SCORE is treated like a photo that failed the quality checks:
the owner is asked for a photo of their pet, and the wound and skin models never see it.

The threshold is deliberately low. On VetNexa's 900 real dog and cat photos it wrongly rejects
0.4% (close-ups that ImageNet mistakes for objects), while still stopping about half of clearly
non-animal pictures such as documents, screenshots and landscapes. It is a coarse first filter,
not a guarantee that the photo shows a dog or cat or that it shows skin.
"""

from __future__ import annotations

import logging
from dataclasses import dataclass
from pathlib import Path

import numpy as np
import torch

logger = logging.getLogger("vetnexa_ai.suitability")

#: Below this share of "animal" probability the photo is not used.
MIN_ANIMAL_SCORE = 0.05
#: ImageNet-1k classes 0-397 are animals (fish, birds, reptiles, mammals, insects ...).
ANIMAL_CLASSES = slice(0, 398)

NOT_SUITABLE = (
    "This photo does not look like a dog or cat. Please take a clear photo of your pet's "
    "skin or wound."
)

_MEAN = np.array([0.485, 0.456, 0.406], dtype=np.float32)
_STD = np.array([0.229, 0.224, 0.225], dtype=np.float32)


def _prepare(image: np.ndarray) -> torch.Tensor:
    """RGB uint8 image → normalised 224×224 tensor (resize shorter side to 256, centre crop)."""
    import cv2

    h, w = image.shape[:2]
    scale = 256 / min(h, w)
    resized = cv2.resize(
        image,
        (max(224, round(w * scale)), max(224, round(h * scale))),
        interpolation=cv2.INTER_AREA,
    )
    h, w = resized.shape[:2]
    top, left = (h - 224) // 2, (w - 224) // 2
    crop = resized[top : top + 224, left : left + 224].astype(np.float32) / 255.0
    crop = (crop - _MEAN) / _STD
    return torch.from_numpy(crop.transpose(2, 0, 1)).unsqueeze(0)


@dataclass
class SuitabilityChecker:
    model: torch.nn.Module
    min_animal_score: float = MIN_ANIMAL_SCORE

    @classmethod
    def from_weights(cls, path: Path) -> SuitabilityChecker:
        from torchvision.models import resnet18

        model = resnet18()
        model.load_state_dict(torch.load(path, map_location="cpu", weights_only=True))
        return cls(model.eval())

    @torch.no_grad()
    def check(self, image: np.ndarray) -> dict:
        probs = self.model(_prepare(image)).softmax(1)[0]
        animal = float(probs[ANIMAL_CLASSES].sum())
        return {"suitable": animal >= self.min_animal_score, "animalScore": round(animal, 4)}


def load_suitability_checker(path: Path) -> SuitabilityChecker | None:
    if not path.is_file():
        logger.warning("No suitability weights at %s; the 'is this an animal?' check is off.", path)
        return None
    return SuitabilityChecker.from_weights(path)
