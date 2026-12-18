"""Tests for reliability-weighted fusion and uncertainty-aware triage (triage.py)."""

import json

import numpy as np
import pytest
import torch
from fastapi.testclient import TestClient

from vetnexa_ai.assessment import Assessor
from vetnexa_ai.config import CLASSES, QUALITY
from vetnexa_ai.model import build_model
from vetnexa_ai.ood import OODDetector
from vetnexa_ai.service import create_app
from vetnexa_ai.symptoms import evaluate_symptoms, parse_answers
from vetnexa_ai.triage import REPORTED_WOUND_OVERRIDE, fuse, image_evidence, quality_score

from .conftest import encode

GOOD_QUALITY = {"sharpness": 400.0, "brightness": 120.0, "clippedFraction": 0.0}


def probs(**values):
    base = dict.fromkeys(CLASSES, 0.0)
    rest = (1 - sum(values.values())) / (len(CLASSES) - len(values))
    return {name: values.get(name, rest) for name in base}


def image(p, quality=1.0, familiarity=0.9):
    return image_evidence(p, quality, familiarity)


def symptoms(**answers):
    complete = {
        "species": "dog",
        "redFlags": [],
        "bodyLocation": "paw",
        "duration": "under_24h",
        "cause": "none_noticed",
        "signs": [],
        "appetite": "normal",
        "energy": "normal",
        "pain": "none",
    }
    return evaluate_symptoms(parse_answers({**complete, **answers}))


# ── Inputs ──


def test_quality_score_rewards_sharp_well_exposed_photos():
    assert quality_score(GOOD_QUALITY, QUALITY) == 1.0
    blurry = quality_score({**GOOD_QUALITY, "sharpness": 70.0}, QUALITY)
    dim = quality_score({**GOOD_QUALITY, "brightness": 50.0}, QUALITY)
    assert 0 < blurry < 0.6 and 0 < dim < 0.6


def test_image_risk_is_the_expected_class_risk():
    ev = image(probs(abscess_or_infection=0.9))
    assert ev["risk"] > 0.7 and ev["level"] == "URGENT" and ev["topClass"] == "abscess_or_infection"
    assert image(probs(healthy_skin=0.95))["level"] == "ROUTINE"


def test_unsure_or_poor_photos_count_for_less():
    confident = image(probs(abrasion=0.95))["reliability"]
    unsure = image({name: 1 / len(CLASSES) for name in CLASSES})["reliability"]
    poor = image(probs(abrasion=0.95), quality=0.4)["reliability"]
    assert confident > unsure and confident > poor


def test_unfamiliar_photo_is_excluded():
    ev = image(probs(abrasion=0.95), familiarity=0.2)
    assert ev["reliability"] == 0
    assert "does not look like the wound photos" in ev["notes"][0]


# ── Fusion ──


def test_reliable_inputs_are_weighted_by_reliability():
    img = image(probs(healthy_skin=0.95))
    sym = symptoms()
    result = fuse(img, sym)
    weights = {i["source"]: i["weight"] for i in result["inputs"]}
    assert weights["symptoms"] > weights["image"]  # complete answers vs a ~0.9 reliable photo
    assert result["outcome"] == "ROUTINE"
    assert result["reliability"] > 0.9


def test_fused_risk_lies_between_the_inputs_and_urgent_never_drops_below_consult():
    img = image(probs(laceration=0.9))  # a cut: consultation
    sym = symptoms(cause="bite_fight", signs=["swelling", "pus"])  # urgent on its own
    result = fuse(img, sym)
    risks = sorted(i["risk"] for i in result["inputs"])
    assert risks[0] <= result["combinedRisk"] <= risks[1]
    assert result["outcome"] in {"CONSULT", "URGENT"}
    assert fuse(image(probs(healthy_skin=0.97)), sym)["outcome"] != "ROUTINE"


def test_red_flags_always_mean_urgent():
    result = fuse(image(probs(healthy_skin=0.97)), symptoms(redFlags=["collapse"]))
    assert result["outcome"] == "URGENT"
    assert "Emergency signs" in result["overrides"][0]


def test_a_reliable_vet_recommendation_is_never_turned_into_routine():
    # Photo looks fine, but complete answers point to a consultation (bite).
    result = fuse(image(probs(healthy_skin=0.97)), symptoms(cause="bite_fight"))
    assert result["outcome"] == "CONSULT"
    assert result["overrides"]


def test_reliable_cut_photo_always_refers_even_with_reassuring_answers():
    result = fuse(image(probs(laceration=0.9)), symptoms())
    assert result["outcome"] in {"CONSULT", "URGENT"}


def test_abstains_when_the_evidence_is_too_weak():
    unsure = {name: 1 / len(CLASSES) for name in CLASSES}
    result = fuse(image(unsure, quality=0.3, familiarity=0.6), None)
    assert result["outcome"] == "UNABLE"
    assert result["label"] == "Unable to assess safely"


def test_weak_evidence_pointing_to_urgency_is_urgent_not_unable():
    weak_answers = evaluate_symptoms(
        parse_answers({"species": "cat", "energy": "very_low", "appetite": "not_eating"})
    )
    result = fuse(image(probs(healthy_skin=0.9), familiarity=0.1), weak_answers)
    assert result["outcome"] == "URGENT"


def test_unfamiliar_photo_leaves_the_decision_to_the_answers():
    result = fuse(image(probs(healthy_skin=0.97), familiarity=0.1), symptoms(cause="bite_fight"))
    image_input = next(i for i in result["inputs"] if i["source"] == "image")
    assert image_input["weight"] == 0
    assert result["outcome"] == "CONSULT"


def test_an_unused_photo_never_makes_the_result_urgent():
    # An abscess-like photo that looks unfamiliar is not used (reliability 0), so its own
    # urgency must not turn "unable to assess" into "urgent".
    unfamiliar = image(probs(abscess_or_infection=0.85), familiarity=0.2)
    assert unfamiliar["level"] == "URGENT" and unfamiliar["reliability"] == 0

    alone = fuse(unfamiliar, None)
    assert alone["outcome"] == "UNABLE"
    assert alone["overrides"] == []

    few_calm_answers = evaluate_symptoms(
        parse_answers({"species": "dog", "appetite": "normal", "energy": "normal"})
    )
    assert fuse(unfamiliar, few_calm_answers)["outcome"] == "UNABLE"


def test_weak_but_used_photo_pointing_to_urgency_is_still_urgent():
    # Kept on purpose: weak evidence that was used and points to urgent care still escalates.
    weak = image(probs(abscess_or_infection=0.85), quality=0.2, familiarity=0.6)
    assert 0 < weak["reliability"] < 0.35 and weak["level"] == "URGENT"
    result = fuse(weak, None)
    assert result["outcome"] == "URGENT"
    assert "too weak to assess" in result["overrides"][0]


def test_baseline_modes_for_the_evaluation():
    img = image(probs(healthy_skin=0.97))
    sym = symptoms(cause="bite_fight", signs=["swelling"])
    assert fuse(img, sym, "image_only")["inputs"][0]["source"] == "image"
    assert len(fuse(img, sym, "image_only")["inputs"]) == 1
    unweighted = fuse(img, sym, "unweighted")
    assert all(i["weight"] == 0.5 for i in unweighted["inputs"])
    with pytest.raises(ValueError):
        fuse(img, sym, "magic")


# ── Assessor and service ──


@pytest.fixture(scope="module")
def assessor_with_ood():
    model = build_model(len(CLASSES), pretrained=False).eval()
    dim = model.feature_dim
    detector = OODDetector(
        class_means=torch.zeros(len(CLASSES), dim),
        precision=torch.eye(dim),
        temperature=1.0,
        energy_threshold=1e6,  # energy never flags in this test
        energy_scale=1.0,
        distance_threshold=1e9,  # every real photo counts as familiar
        distance_scale=1.0,
    )
    return Assessor(model, list(CLASSES), 1.0, "test", demo=True, ood=detector)


def test_assessor_returns_a_triage_with_explanation(assessor_with_ood, good_image):
    answers = parse_answers(
        {"species": "dog", "redFlags": [], "cause": "bite_fight", "signs": ["swelling"]}
    )
    result = assessor_with_ood.assess(encode(good_image), answers)
    triage = result["triage"]
    assert triage["outcome"] in {"ROUTINE", "CONSULT", "URGENT", "UNABLE"}
    assert {i["source"] for i in triage["inputs"]} == {"image", "symptoms"}
    assert result["ood"]["outOfDistribution"] is False
    assert result["severity"] in {"MINOR", "MODERATE", "SEVERE", "UNCERTAIN"}
    assert result["referToVet"] == (triage["outcome"] != "ROUTINE")


def test_service_returns_triage(assessor_with_ood, good_image):
    client = TestClient(create_app(assessor_with_ood))
    body = client.post(
        "/assess",
        files={"image": ("w.jpg", encode(good_image), "image/jpeg")},
        data={"answers": json.dumps({"species": "cat", "redFlags": ["seizure"]})},
    ).json()
    assert body["triage"]["outcome"] == "URGENT"
    assert body["severity"] == "SEVERE"


def test_poor_photo_with_red_flag_gets_urgent_triage(assessor_with_ood):
    dark = np.full((320, 320, 3), 5, dtype=np.uint8)
    answers = parse_answers({"species": "dog", "redFlags": ["heavy_bleeding"]})
    result = assessor_with_ood.assess(encode(dark), answers)
    assert result["status"] == "ASSESSED"
    assert result["triage"]["outcome"] == "URGENT"
    assert result["referToVet"]


# ── Owner-facing explanation when the photo was not used ──


def explain(photo_probs, familiarity, evidence):
    from vetnexa_ai.assessment import apply_safety_rules, describe

    img = image(photo_probs, familiarity=familiarity)
    triage = fuse(img, evidence)
    return triage, describe(apply_safety_rules(photo_probs), triage, evidence)


def test_unused_photo_result_says_it_rests_on_the_answers_only():
    # A cut-like photo that looks unfamiliar, with calm complete answers: routine from answers.
    triage, text = explain(probs(laceration=0.8), 0.2, symptoms())
    assert triage["outcome"] == "ROUTINE"
    assert (
        text["summary"] == "The photo was not used, so this result is based only on your answers."
    )
    assert "so it was not used" in text["guidance"]
    # The left-out photo's own advice for cuts is not shown.
    assert "stitches" not in text["guidance"]
    assert text["escalated"] is False


def test_unused_photo_with_answers_pointing_to_a_vet():
    triage, text = explain(probs(healthy_skin=0.9), 0.2, symptoms(cause="bite_fight"))
    assert triage["outcome"] == "CONSULT"
    assert "based only on your answers" in text["summary"]
    # Nothing was "raised" by the model, because the model was not used.
    assert text["escalated"] is False


def test_unable_with_an_unused_photo_does_not_blame_model_confidence():
    triage, text = explain(probs(abscess_or_infection=0.85), 0.2, None)
    assert triage["outcome"] == "UNABLE"
    assert "so it was not used" in text["guidance"]
    assert "not confident enough" not in text["guidance"]
    assert "not enough reliable information" in text["guidance"]


def test_unable_with_an_unused_photo_gives_only_the_not_used_reason():
    # A poor, unsure, unfamiliar photo: its quality and "unsure" notes described evidence that
    # counted for nothing, so only the reason it was not used is shown.
    from vetnexa_ai.assessment import apply_safety_rules, describe

    unsure = probs(abrasion=0.3, laceration=0.3)
    img = image(unsure, quality=0.4, familiarity=0.2)
    assert any("counts for less" in note for note in img["notes"])
    triage = fuse(img, None)
    text = describe(apply_safety_rules(unsure), triage, None)
    assert triage["outcome"] == "UNABLE"
    assert "so it was not used" in text["guidance"]
    assert "counts for less" not in text["guidance"]
    assert "unsure between several wound types" not in text["guidance"]


def test_unsure_wound_photo_outweighed_by_calm_answers_does_not_contradict_itself():
    # An unfamiliar-looking skin photo the open-wound model was unsure about, with calm complete
    # answers: the answers outweigh the photo and the result is routine. The headline must not
    # still say "most likely shows an open wound" next to "routine care".
    from vetnexa_ai.assessment import apply_safety_rules, describe

    unsure = {"no_open_wound": 0.27, "open_wound": 0.73}
    img = image(unsure, quality=0.45, familiarity=0.62)
    triage = fuse(img, symptoms())
    text = describe(apply_safety_rules(unsure), triage, symptoms())
    assert img["reliability"] > 0 and img["level"] == "CONSULT"
    assert triage["outcome"] == "ROUTINE"
    assert "most likely shows an open wound" not in text["summary"]
    assert text["summary"].startswith(
        "The photo may show an open wound, but the check was not sure"
    )
    assert "routine care" in text["summary"]
    assert "if you can see an open wound" in text["guidance"]


def test_unable_with_a_used_photo_keeps_its_notes():
    unsure = probs(abrasion=0.3, laceration=0.3)
    img = image(unsure, quality=0.4, familiarity=0.9)
    triage = fuse(img, None)
    from vetnexa_ai.assessment import apply_safety_rules, describe

    text = describe(apply_safety_rules(unsure), triage, None)
    # The photo was used but is too weak on its own: its notes explain why.
    assert triage["outcome"] == "UNABLE" and img["reliability"] > 0
    assert all(note in text["guidance"] for note in img["notes"])


def test_poor_photo_with_worrying_answers_gives_the_answers_result(assessor_with_ood):
    dark = np.full((320, 320, 3), 5, dtype=np.uint8)
    answers = parse_answers(
        {
            "species": "dog",
            "bodyLocation": "neck",
            "duration": "1_3_days",
            "cause": "bite_fight",
            "signs": ["open_wound", "swelling", "pus"],
            "appetite": "less",
            "energy": "lower",
            "pain": "mild",
        }
    )
    result = assessor_with_ood.assess(encode(dark), answers)
    assert result["quality"]["problems"]
    assert result["triage"]["outcome"] in {"CONSULT", "URGENT"}
    assert result["status"] == "ASSESSED"
    assert result["referToVet"] is True
    assert result["predictedClass"] is None and result["confidence"] is None
    assert result["summary"] == (
        "The photo was not used, so this result is based only on your answers."
    )
    assert "The photo was not used for this result:" in result["guidance"]
    assert all(problem in result["guidance"] for problem in result["quality"]["problems"])


def test_poor_photo_with_calm_answers_still_asks_for_a_better_photo(assessor_with_ood):
    dark = np.full((320, 320, 3), 5, dtype=np.uint8)
    answers = parse_answers(
        {
            "species": "cat",
            "bodyLocation": "paw",
            "duration": "under_24h",
            "cause": "none_noticed",
            "signs": [],
            "appetite": "normal",
            "energy": "normal",
            "pain": "none",
        }
    )
    result = assessor_with_ood.assess(encode(dark), answers)
    assert result["status"] == "REJECTED_QUALITY"
    assert result["triage"] is None
    assert result["referToVet"] is False


def test_red_flags_with_an_unused_photo_say_the_photo_was_not_used():
    evidence = symptoms(redFlags=["collapse"])
    triage, text = explain(probs(healthy_skin=0.9), 0.2, evidence)
    assert triage["outcome"] == "URGENT"
    assert "based only on the emergency signs" in text["guidance"]


def test_used_photo_keeps_its_own_summary():
    triage, text = explain(probs(laceration=0.9), 0.9, symptoms())
    assert text["summary"] == "The photo most likely shows a cut (laceration)."


def test_poor_photo_with_red_flag_keeps_the_rejection_reasons(assessor_with_ood):
    dark = np.full((320, 320, 3), 5, dtype=np.uint8)
    answers = parse_answers({"species": "dog", "redFlags": ["heavy_bleeding"]})
    result = assessor_with_ood.assess(encode(dark), answers)
    assert result["triage"]["outcome"] == "URGENT"
    assert result["predictedClass"] is None and result["confidence"] is None
    assert "The photo was not used for this result:" in result["guidance"]
    assert all(problem in result["guidance"] for problem in result["quality"]["problems"])
    assert result["quality"]["problems"]


# ── Emergency-specific text and advice timing ──

RED_FLAG_IDS = [
    "heavy_bleeding",
    "breathing_difficulty",
    "collapse",
    "deep_or_penetrating",
    "major_trauma",
    "eye_injury",
    "rapid_swelling",
    "seizure",
]

SERIOUS_ANSWERS = {
    "duration": "4_7_days",
    "cause": "bite_fight",
    "signs": ["open_wound", "swelling", "pus", "bad_smell"],
    "appetite": "not_eating",
    "energy": "very_low",
    "pain": "severe",
}


@pytest.mark.parametrize("flag", RED_FLAG_IDS)
def test_every_emergency_sign_gets_an_emergency_headline_and_no_waiting(flag):
    triage, text = explain(probs(laceration=0.9), 0.9, symptoms(redFlags=[flag]))
    assert triage["outcome"] == "URGENT"
    assert text["summary"].startswith("Emergency: ")
    assert text["summary"].endswith("Go to a vet now.")
    assert len(text["summary"]) <= 200
    assert "now" in text["guidance"]
    assert "24 hours" not in text["guidance"]


def test_a_seizure_never_gets_bleeding_first_aid():
    triage, text = explain(probs(healthy_skin=0.9), 0.9, symptoms(redFlags=["seizure"]))
    assert "seizure" in text["summary"].lower()
    assert "time the seizure" in text["guidance"].lower()
    assert "bleeding" not in text["guidance"].lower()
    assert "cloth" not in text["guidance"].lower()


def test_a_seizure_with_reported_bleeding_also_gets_bleeding_first_aid():
    from vetnexa_ai.assessment import red_flag_text

    answers = parse_answers({"species": "dog", "redFlags": ["seizure"], "signs": ["bleeding"]})
    _, guidance = red_flag_text(evaluate_symptoms(answers), answers)
    assert "time the seizure" in guidance.lower()
    assert "press a clean cloth" in guidance.lower()


def test_heavy_bleeding_gets_pressure_first_aid():
    triage, text = explain(probs(laceration=0.9), 0.9, symptoms(redFlags=["heavy_bleeding"]))
    assert "press a clean cloth firmly on the bleeding" in text["guidance"].lower()


def test_urgent_from_the_answers_never_says_wait_24_hours():
    # A cut photo ("within 24 hours" on its own) with answers that make the result urgent.
    triage, text = explain(probs(laceration=0.9), 0.9, symptoms(**SERIOUS_ANSWERS))
    assert triage["outcome"] == "URGENT"
    assert "24 hours" not in text["guidance"]
    assert "now" in text["guidance"]
    assert text["summary"].endswith("this needs urgent care.")


def test_answers_only_result_says_what_to_do_for_its_outcome():
    triage, text = explain(probs(laceration=0.8), 0.2, symptoms(**SERIOUS_ANSWERS))
    assert triage["outcome"] == "URGENT"
    assert "Contact or go to a veterinary clinic now." in text["guidance"]


# ── An open wound the owner reports ────────────────────────────────────────────────────────


def test_a_reported_open_wound_with_calm_answers_needs_a_vet():
    calm = symptoms(signs=["open_wound"], pain="mild")
    assert calm["level"] == "routine"  # the answers on their own still score as routine
    for photo in (None, image(probs(healthy_skin=0.95)), image(probs(laceration=0.8), 1.0, 0.2)):
        result = fuse(photo, calm)
        assert result["outcome"] == "CONSULT"
        assert REPORTED_WOUND_OVERRIDE in result["overrides"]


def test_a_reported_open_wound_counts_even_when_most_questions_were_skipped():
    sparse = evaluate_symptoms(
        parse_answers({"species": "cat", "redFlags": [], "signs": ["open_wound"]})
    )
    assert sparse["completeness"] < 0.5
    result = fuse(None, sparse)
    assert result["outcome"] == "CONSULT"
    assert REPORTED_WOUND_OVERRIDE in result["overrides"]


def test_a_reported_open_wound_turns_unable_to_assess_into_a_consultation():
    sparse = evaluate_symptoms(
        parse_answers({"species": "dog", "redFlags": [], "signs": ["open_wound"]})
    )
    unfamiliar_photo = image(probs(healthy_skin=0.9), quality=0.3, familiarity=0.1)
    without_wound = evaluate_symptoms(
        parse_answers({"species": "dog", "redFlags": [], "signs": []})
    )
    assert fuse(unfamiliar_photo, without_wound)["outcome"] == "UNABLE"
    assert fuse(unfamiliar_photo, sparse)["outcome"] == "CONSULT"


def test_the_reported_wound_rule_never_lowers_a_result():
    urgent = fuse(None, symptoms(signs=["open_wound"], redFlags=["collapse"]))
    assert urgent["outcome"] == "URGENT"
    serious = fuse(None, symptoms(signs=["open_wound", "pus"], energy="very_low", pain="severe"))
    assert serious["outcome"] == "URGENT"
    assert REPORTED_WOUND_OVERRIDE not in serious["overrides"]


def test_without_a_reported_wound_nothing_changes():
    result = fuse(image(probs(healthy_skin=0.95)), symptoms(signs=["itching"]))
    assert result["outcome"] == "ROUTINE"
    assert REPORTED_WOUND_OVERRIDE not in result["overrides"]


def test_the_photo_only_baseline_ignores_the_answers():
    result = fuse(image(probs(healthy_skin=0.95)), symptoms(signs=["open_wound"]), "image_only")
    assert result["outcome"] == "ROUTINE"
    assert REPORTED_WOUND_OVERRIDE not in result["overrides"]
