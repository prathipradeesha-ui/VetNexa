"""The live photo model is the open-wound model trained on real photos.

These tests check how its two answers feed the triage: an open wound always leads to a vet, and
"no open wound seen" never lowers the urgency or reassures.
"""

import pytest
import torch

from vetnexa_ai.assessment import Assessor
from vetnexa_ai.config import OPEN_WOUND_CLASSES
from vetnexa_ai.model import build_model
from vetnexa_ai.symptoms import parse_answers
from vetnexa_ai.triage import NO_WOUND_SEEN_NOTE

from .conftest import encode


def fixed_assessor(open_wound: bool) -> Assessor:
    """An open-wound assessor whose model always gives the same, very confident answer."""
    model = build_model(len(OPEN_WOUND_CLASSES), pretrained=False).eval()
    with torch.no_grad():
        model.head[-1].weight.zero_()
        model.head[-1].bias.copy_(torch.tensor([-5.0, 5.0] if open_wound else [5.0, -5.0]))
    return Assessor(model, list(OPEN_WOUND_CLASSES), 1.0, "open-wound-test")


CALM = parse_answers(
    {
        "species": "dog",
        "bodyLocation": "back_leg",
        "duration": "under_24h",
        "cause": "none_noticed",
        "signs": [],
        "appetite": "normal",
        "energy": "normal",
        "pain": "none",
    }
)


def test_open_wound_photo_recommends_a_vet(good_image):
    result = fixed_assessor(True).assess(encode(good_image))
    assert result["demoModel"] is False
    assert result["predictedClass"] == "open_wound"
    assert result["triage"]["outcome"] in {"CONSULT", "URGENT"}
    assert result["referToVet"] is True
    assert "open wound" in result["summary"].lower()


def test_open_wound_photo_is_not_lowered_by_calm_answers(good_image):
    result = fixed_assessor(True).assess(encode(good_image), CALM)
    assert result["triage"]["outcome"] in {"CONSULT", "URGENT"}


def test_no_wound_seen_is_not_used_and_never_reassures(good_image):
    result = fixed_assessor(False).assess(encode(good_image))
    image = next(i for i in result["triage"]["inputs"] if i["source"] == "image")
    assert image["reliability"] == 0
    assert NO_WOUND_SEEN_NOTE in image["notes"]
    # With no answers there is nothing reliable left, so it cannot say "routine".
    assert result["triage"]["outcome"] == "UNABLE"
    assert "does not rule a wound out" in result["guidance"]


@pytest.mark.parametrize("open_wound", [True, False])
def test_answers_decide_when_no_wound_is_seen(good_image, open_wound):
    worrying = parse_answers({"species": "cat", "signs": ["swelling", "pus"], "pain": "severe"})
    result = fixed_assessor(open_wound).assess(encode(good_image), worrying)
    assert result["triage"]["outcome"] in {"CONSULT", "URGENT"}


def test_emergency_signs_stay_urgent(good_image):
    urgent = parse_answers({"species": "dog", "redFlags": ["heavy_bleeding"]})
    assert fixed_assessor(False).assess(encode(good_image), urgent)["triage"]["outcome"] == "URGENT"


def test_no_wound_seen_is_described_as_assessed_not_as_unused(good_image):
    """The photo was assessed; only its negative answer was not used to lower the urgency."""
    worrying = parse_answers({"species": "dog", "signs": ["swelling", "pus"], "pain": "severe"})
    result = fixed_assessor(False).assess(encode(good_image), worrying)
    assert result["triage"]["outcome"] in {"CONSULT", "URGENT"}
    assert result["summary"].startswith("No open wound was clearly seen in the photo")
    assert "The photo was assessed" in result["guidance"]
    assert "not used to lower the urgency" in result["guidance"]


def test_unable_says_it_is_not_reassurance_and_counts_unanswered_questions(good_image):
    result = fixed_assessor(False).assess(encode(good_image), parse_answers({"species": "dog"}))
    assert result["triage"]["outcome"] == "UNABLE"
    assert "not a sign that your pet is fine" in result["guidance"]
    symptoms = next(i for i in result["triage"]["inputs"] if i["source"] == "symptoms")
    assert "were not answered or answered 'Not sure'" in symptoms["notes"][0]
