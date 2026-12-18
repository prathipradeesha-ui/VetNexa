"""When no open wound is seen and the skin check names a condition, the headline says so."""

import torch
from fastapi.testclient import TestClient

from vetnexa_ai.assessment import Assessor
from vetnexa_ai.config import OPEN_WOUND_CLASSES
from vetnexa_ai.model import build_model
from vetnexa_ai.service import create_app

from .conftest import encode

ANSWERS = '{"species": "dog", "signs": ["itching", "hair_loss"]}'


def no_wound_assessor() -> Assessor:
    model = build_model(len(OPEN_WOUND_CLASSES), pretrained=False).eval()
    with torch.no_grad():
        model.head[-1].weight.zero_()
        model.head[-1].bias.copy_(torch.tensor([5.0, -5.0]))
    return Assessor(model, list(OPEN_WOUND_CLASSES), 1.0, "open-wound-test")


class FixedSkin:
    version, validated = "skin-fixed", False

    def __init__(self, status, condition, label):
        self.result = {
            "status": status,
            "condition": condition,
            "label": label,
            "confidence": 0.8 if status == "SUGGESTED" else 0.4,
            "advice": "advice",
            "probabilities": {},
            "ood": None,
        }

    def check(self, image):
        return {**self.result, "modelVersion": self.version, "validated": False}


def post(client, image):
    return client.post(
        "/assess",
        files={"image": ("p.jpg", encode(image), "image/jpeg")},
        data={"answers": ANSWERS},
    ).json()


def test_headline_names_the_skin_condition(good_image):
    skin = FixedSkin("SUGGESTED", "ringworm", "Ringworm")
    plain = post(TestClient(create_app(no_wound_assessor())), good_image)
    body = post(TestClient(create_app(no_wound_assessor(), skin=skin)), good_image)
    assert body["summary"] == (
        "The photo check could not confirm an open wound. The skin looks most like: ringworm."
    )
    # Only the headline changes; the urgency stays the same.
    assert body["triage"] == plain["triage"]


def test_unsure_skin_check_keeps_the_usual_headline(good_image):
    skin = FixedSkin("UNSURE", None, None)
    body = post(TestClient(create_app(no_wound_assessor(), skin=skin)), good_image)
    assert "skin looks most like" not in body["summary"]


def test_emergency_keeps_its_emergency_headline(good_image):
    skin = FixedSkin("SUGGESTED", "mange", "Mange or scabies (mites)")
    client = TestClient(create_app(no_wound_assessor(), skin=skin))
    body = client.post(
        "/assess",
        files={"image": ("p.jpg", encode(good_image), "image/jpeg")},
        data={"answers": '{"species": "cat", "redFlags": ["seizure"], "signs": ["itching"]}'},
    ).json()
    assert body["triage"]["outcome"] == "URGENT"
    assert body["summary"].startswith("Emergency: seizure")
    assert "skin looks most like" not in body["summary"]
