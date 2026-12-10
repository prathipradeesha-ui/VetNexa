"""Healthy-skin anomaly check: does the photo look different from typical healthy skin?

Built only from healthy-skin photos (no wound or condition labels): ImageNet EfficientNet-B0
features of 147 healthy close-ups define "typical healthy skin", and a photo whose Mahalanobis
distance is above the threshold is flagged. The threshold was chosen on the validation split to
catch at least 90 % of abnormal skin. Internal test (92 unseen photos): AUROC 0.81, 92 % of
abnormal skin flagged, 53 % of healthy skin correctly passed (see reports/skin-anomaly/).

It is a cautious "a vet should look at this" signal, never a reassurance and never a diagnosis:
* it also flags most whole-animal photos (they are unlike skin close-ups), so it only runs
  together with the gated skin check (skin signs reported, suitable photo, no open wound);
* it does not work on photos from very different cameras (AUROC 0.46 on multispectral photos);
* it never changes the triage outcome.
"""

from __future__ import annotations

import logging
from dataclasses import dataclass
from pathlib import Path

import numpy as np
import torch
from PIL import Image

from .preprocessing import eval_transform

logger = logging.getLogger("vetnexa_ai.anomaly_check")

FLAGGED_ADVICE = (
    "The photo looks different from typical healthy skin, so a vet should check it. This is not "
    "a diagnosis."
)


@dataclass
class SkinAnomalyChecker:
    backbone: torch.nn.Module
    mean: np.ndarray
    precision: np.ndarray
    threshold: float

    @classmethod
    def from_files(cls, model_path: Path, backbone_path: Path) -> SkinAnomalyChecker:
        from torchvision.models import efficientnet_b0

        saved = torch.load(model_path, map_location="cpu", weights_only=False)
        backbone = efficientnet_b0()
        backbone.classifier = torch.nn.Identity()
        backbone.load_state_dict(torch.load(backbone_path, map_location="cpu", weights_only=True))
        return cls(
            backbone.eval(),
            np.asarray(saved["mean"], dtype=np.float64),
            np.asarray(saved["precision"], dtype=np.float64),
            float(saved["threshold"]),
        )

    @torch.no_grad()
    def check(self, image: np.ndarray) -> dict:
        """``image`` is an RGB uint8 array (a photo that passed the quality checks)."""
        small = Image.fromarray(image)
        small.thumbnail((640, 640))  # the same size as when the detector was built
        features = self.backbone(eval_transform(np.asarray(small)).unsqueeze(0)).numpy()[0]
        features = features / np.linalg.norm(features)
        diff = features - self.mean
        score = float(diff @ self.precision @ diff)
        flagged = score >= self.threshold
        return {
            "flagged": flagged,
            "score": round(score, 2),
            "threshold": round(self.threshold, 2),
            "advice": FLAGGED_ADVICE if flagged else None,
        }


def load_anomaly_checker(model_path: Path, backbone_path: Path) -> SkinAnomalyChecker | None:
    if not (model_path.is_file() and backbone_path.is_file()):
        logger.info("No skin anomaly model at %s; the healthy-skin comparison is off.", model_path)
        return None
    return SkinAnomalyChecker.from_files(model_path, backbone_path)
