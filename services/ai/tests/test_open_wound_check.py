"""Tests for the advisory open-wound check and how the service uses it."""

import numpy as np
import pytest
import torch
from fastapi.testclient import TestClient

from vetnexa_ai.assessment import Assessor
from vetnexa_ai.config import CLASSES
from vetnexa_ai.model import build_model
from vetnexa_ai.open_wound_check import (
    NOT_SEEN_ADVICE,
    SEEN_ADVICE,
    THRESHOLD,
    UNSURE_ADVICE,
    OpenWoundChecker,
)
from vetnexa_ai.quality import decode_image
from vetnexa_ai.service import create_app

from .conftest import encode

OPEN_WOUND_CLASSES = ["no_open_wound", "open_wound"]


@pytest.fixture(scope="module")
def assessor():
    model = build_model(len(CLASSES), pretrained=False).eval()
    return Assessor(model, list(CLASSES), 1.0, "wound-test-1", demo=True)


def fixed_checker(open_wound: bool, ood=None, margin: float = 5.0) -> OpenWoundChecker:
    """A checker whose model always gives the same answer; a small margin is close to 0.5."""
    model = build_model(len(OPEN_WOUND_CLASSES), pretrained=False).eval()
    with torch.no_grad():
        model.head[-1].weight.zero_()
        model.head[-1].bias.copy_(
            torch.tensor([-margin, margin] if open_wound else [margin, -margin])
        )
    return OpenWoundChecker(model, OPEN_WOUND_CLASSES, 1.0, "open-wound-test", ood)


def post_with(client, image, answers=None):
    data = {"answers": answers} if answers else {}
    return client.post(
        "/assess", files={"image": ("photo.jpg", encode(image), "image/jpeg")}, data=data
    ).json()


def test_open_wound_is_reported(good_image):
    result = fixed_checker(True).check(decode_image(encode(good_image)))
    assert result["status"] == "OPEN_WOUND"
    assert result["probability"] > THRESHOLD
    assert result["advice"] == SEEN_ADVICE
    assert result["validated"] is False
    assert result["threshold"] == 0.5


def test_no_wound_seen_never_reassures(good_image):
    result = fixed_checker(False).check(decode_image(encode(good_image)))
    assert result["status"] == "NOT_SEEN"
    assert result["advice"] == NOT_SEEN_ADVICE
    assert "does not rule one out" in result["advice"]
    assert "healthy" not in result["advice"].lower()
    assert "could not confirm" in result["advice"]


def test_a_score_close_to_the_threshold_could_not_tell(good_image):
    result = fixed_checker(False, margin=0.3).check(decode_image(encode(good_image)))
    assert result["status"] == "NOT_SEEN"  # the 0.5 threshold is unchanged
    assert 0.3 <= result["probability"] < THRESHOLD
    assert result["advice"] == UNSURE_ADVICE
    assert "could not tell" in result["advice"]
    assert "treat it as one" in result["advice"]


def test_unfamiliar_photo_gives_no_answer(good_image):
    class AlwaysUnfamiliar:
        def familiarity(self, features, logits):
            return [{"outOfDistribution": True, "familiarity": 0.0}]

    result = fixed_checker(True, AlwaysUnfamiliar()).check(decode_image(encode(good_image)))
    assert result["status"] == "UNFAMILIAR"
    assert result["probability"] is None


def test_service_adds_the_check_without_changing_the_triage(assessor, good_image):
    client = TestClient(create_app(assessor, wound=fixed_checker(True)))
    health = client.get("/health").json()
    assert health["openWoundModelVersion"] == "open-wound-test"
    assert health["openWoundModelValidated"] is False
    answers = '{"species": "dog", "signs": ["itching"]}'
    body = post_with(client, good_image, answers)
    assert body["woundCheck"]["status"] == "OPEN_WOUND"
    plain = TestClient(create_app(assessor))
    without = post_with(plain, good_image, answers)
    assert without["woundCheck"] is None
    assert body["triage"] == without["triage"]
    assert body["severity"] == without["severity"]


def test_photo_only_still_gets_the_check(assessor, good_image):
    client = TestClient(create_app(assessor, wound=fixed_checker(False)))
    body = client.post("/assess", content=encode(good_image)).json()
    assert body["woundCheck"]["status"] == "NOT_SEEN"


def test_poor_photo_gets_no_check(assessor):
    client = TestClient(create_app(assessor, wound=fixed_checker(True)))
    dark = np.full((320, 320, 3), 5, dtype=np.uint8)
    answers = '{"species": "dog", "redFlags": ["heavy_bleeding"]}'
    body = post_with(client, dark, answers)
    assert body["quality"]["ok"] is False
    assert body["woundCheck"] is None


def test_a_model_without_the_open_wound_class_is_refused(tmp_path):
    from vetnexa_ai.model import save_checkpoint

    path = tmp_path / "wrong.pt"
    model = build_model(2, pretrained=False)
    save_checkpoint(path, model, ("a", "b"), 1.0, {}, {}, 224)
    with pytest.raises(ValueError):
        OpenWoundChecker.from_checkpoint(path)
