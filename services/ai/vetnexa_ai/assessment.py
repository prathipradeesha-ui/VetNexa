"""Turning model output and symptom answers into a cautious, explainable triage result.

1. If the photo fails the quality checks, nothing is predicted and the owner is asked to
   retake it – unless emergency signs were reported, which are always urgent.
2. `apply_safety_rules` turns the calibrated probabilities into a wound type, summary and
   guidance (with "uncertain" below SAFETY.min_confidence and escalation towards more serious
   classes).
3. The photo's risk and reliability (quality, familiarity from the OOD detector, certainty)
   and the symptom evidence are combined by reliability-weighted fusion into one of four
   outcomes, with safety overrides (triage.py).
"""

from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path

import numpy as np
import torch

from .config import (
    CLASS_LABELS,
    CLASS_SEVERITY,
    DISCLAIMER,
    GUIDANCE,
    QUALITY,
    SAFETY,
    SEVERITY_ORDER,
    UNCERTAIN_GUIDANCE,
    SafetyRules,
)
from .model import load_checkpoint
from .ood import OODDetector
from .preprocessing import eval_transform
from .quality import check_quality, decode_image
from .suitability import NOT_SUITABLE, SuitabilityChecker
from .symptoms import Answers, evaluate_symptoms
from .triage import (
    NO_WOUND_SEEN_NOTE,
    RANK,
    WOUND_UNSURE_NOTE,
    fuse,
    image_evidence,
    quality_score,
)


def apply_safety_rules(probabilities: dict[str, float], rules: SafetyRules = SAFETY) -> dict:
    """Decides severity, referral and guidance from the class probabilities."""
    ranked = sorted(probabilities.items(), key=lambda item: item[1], reverse=True)
    top_class, confidence = ranked[0]

    if confidence < rules.min_confidence:
        return {
            "status": "UNCERTAIN",
            "predictedClass": top_class,
            "confidence": round(confidence, 4),
            "severity": "UNCERTAIN",
            "referToVet": True,
            "summary": "The photo could not be assessed confidently.",
            "guidance": UNCERTAIN_GUIDANCE,
            "escalated": False,
        }

    severity = CLASS_SEVERITY[top_class]
    escalated_by: str | None = None
    for name, probability in ranked[1:]:
        candidate = CLASS_SEVERITY[name]
        if probability >= rules.escalation_probability and SEVERITY_ORDER.index(
            candidate
        ) > SEVERITY_ORDER.index(severity):
            severity, escalated_by = candidate, name

    guidance = GUIDANCE[top_class]
    if escalated_by:
        guidance += (
            f" The model also sees signs of {CLASS_LABELS[escalated_by]}, so the urgency has "
            "been raised to be on the safe side."
        )

    refer = top_class in rules.always_refer or severity in ("MODERATE", "SEVERE")
    return {
        "status": "ASSESSED",
        "predictedClass": top_class,
        "confidence": round(confidence, 4),
        "severity": severity,
        "referToVet": refer,
        "summary": f"The photo most likely shows {CLASS_LABELS[top_class]}.",
        "guidance": guidance,
        "escalated": escalated_by is not None,
    }


RED_FLAG_GUIDANCE = (
    "You reported signs of an emergency. Contact or go to a veterinary clinic now; do not wait "
    "for this assessment. Keep your pet as calm and still as you can on the way."
)

#: One short first-aid step for each emergency sign, matching the fuller first-aid steps the web
#: app shows (packages/shared/src/schemas/first-aid.ts). Bleeding advice is given only when
#: bleeding was reported, so a seizure never gets bleeding first aid.
RED_FLAG_FIRST_AID = {
    "heavy_bleeding": "Press a clean cloth firmly on the bleeding and keep pressing on the way.",
    "breathing_difficulty": (
        "Carry your pet flat, with the head and neck straight, and do not muzzle it."
    ),
    "collapse": "Carry your pet flat, with the head and neck straight, and do not muzzle it.",
    "deep_or_penetrating": (
        "Leave anything stuck in the wound where it is and cover it loosely with a clean cloth."
    ),
    "major_trauma": (
        "Move your pet as little as possible, on a board or blanket, keeping the back and neck "
        "straight."
    ),
    "eye_injury": "Stop your pet rubbing the eye, and do not put anything in it.",
    "rapid_swelling": "Keep your pet still, and remove the collar if the face or neck is swelling.",
    "seizure": (
        "Move hard objects away and time the seizure. Do not put your hand in its mouth or hold "
        "it down."
    ),
}
BLEEDING_FIRST_AID = "If it is bleeding, press a clean cloth on it."

#: What to do for each final outcome, used when the photo's own advice would give a different
#: timing (for example "within 24 hours" when the answers made the result urgent).
OUTCOME_GUIDANCE = {
    "URGENT": (
        "Taking the photo and your answers together, this is urgent. Contact or go to a "
        "veterinary clinic now; do not wait for an appointment. On the way, press a clean cloth "
        "on any bleeding, and stop your pet licking the area."
    ),
    "CONSULT": (
        "Taking the photo and your answers together, a veterinarian should see your pet, ideally "
        "within 24 hours. Keep the area clean and stop your pet licking it. Go now if it bleeds "
        "heavily, gets worse quickly or your pet is in a lot of pain."
    ),
    "ROUTINE": (
        "Taking the photo and your answers together, this can usually be cared for at home. Keep "
        "the area clean, stop your pet licking it and watch it over the next few days. See a vet "
        "if it gets worse or does not improve."
    ),
}

#: What the owner should do next when the answers alone decided the result.
OUTCOME_ACTION = {
    "URGENT": "Contact or go to a veterinary clinic now.",
    "CONSULT": "A veterinarian should see your pet, ideally within 24 hours.",
    "ROUTINE": "Watch it closely over the next few days, and see a vet if it gets worse.",
}

#: How the outcome is named in a headline.
OUTCOME_NEED = {"URGENT": "urgent care", "CONSULT": "a vet visit", "ROUTINE": "routine care"}


def red_flag_text(evidence: dict, answers: Answers | None) -> tuple[str, str]:
    """Headline and guidance naming the emergency signs, with first aid for those signs only."""
    labels = [flag["label"] for flag in evidence["redFlags"]]
    summary = f"Emergency: {'; '.join(label.lower() for label in labels)}. Go to a vet now."
    if len(summary) > 200:
        summary = "Emergency signs were reported. Go to a vet now."
    steps: list[str] = []
    for flag in evidence["redFlags"]:
        step = RED_FLAG_FIRST_AID.get(flag["id"])
        if step and step not in steps:
            steps.append(step)
    reported_bleeding = answers is not None and "bleeding" in (answers.signs or ())
    if reported_bleeding and "heavy_bleeding" not in {f["id"] for f in evidence["redFlags"]}:
        steps.append(BLEEDING_FIRST_AID)
    guidance = " ".join([RED_FLAG_GUIDANCE, *steps, f"Reported: {'; '.join(labels).lower()}."])
    return summary, guidance


PHOTO_NOT_USED = "The photo could not be used, so it did not affect this result."

#: Added when the answers outweighed an unsure photo that pointed to a higher urgency.
OUTWEIGHED_PHOTO_ADVICE = (
    "The photo check could not rule out a problem: if you can see an open wound, bleeding, "
    "swelling or pus, contact a veterinarian."
)


def outweighed_photo_summary(image_input: dict, outcome: str) -> str:
    """Headline when an unsure photo pointed higher than the final result."""
    seen = (
        "The photo may show an open wound"
        if image_input.get("topClass") == "open_wound"
        else "The photo may show a problem"
    )
    return (
        f"{seen}, but the check was not sure, so your answers counted for more. "
        f"Together, they suggest {OUTCOME_NEED[outcome]}."
    )


def small_photo_note(width: int, height: int) -> str:
    """Said with the result of a small photo, which is checked but may miss fine details."""
    return (
        f"The photo is small ({width} × {height} pixels), so fine details may be missed. "
        "A photo taken with the phone's camera works better."
    )


NOT_ENOUGH_EVIDENCE_GUIDANCE = (
    "There was not enough reliable information to assess this safely, so this is not a sign "
    "that your pet is fine. Please consult a veterinarian, especially if the problem is "
    "bleeding, swollen, painful or getting worse."
)

#: How each triage outcome is stored in the existing severity field.
OUTCOME_SEVERITY = {
    "ROUTINE": "MINOR",
    "CONSULT": "MODERATE",
    "URGENT": "SEVERE",
    "UNABLE": "UNCERTAIN",
}


def describe(
    image_result: dict | None,
    triage: dict,
    evidence: dict | None,
    photo_problem: str | None = None,
    answers: Answers | None = None,
) -> dict:
    """Owner-facing fields (status, severity, summary, guidance) for a triage result.

    ``photo_problem`` is the reason a photo that failed the quality checks was left out. The
    advice timing always follows the final outcome, never only the photo.
    """
    outcome = triage["outcome"]
    image_input = next((i for i in triage["inputs"] if i["source"] == "image"), None)
    image_used = image_input is not None and image_input["reliability"] > 0
    # The photo was checked but left out (reliability 0, e.g. unfamiliar) or failed the quality
    # checks: say so, with the reason.
    if image_input is not None and not image_used:
        photo_not_used = next((n for n in image_input["notes"] if "not used" in n), PHOTO_NOT_USED)
    elif photo_problem:
        photo_not_used = f"The photo was not used for this result: {photo_problem}"
    else:
        photo_not_used = None

    if evidence and evidence["redFlags"]:
        summary, guidance = red_flag_text(evidence, answers)
        if photo_not_used:
            guidance += f" {photo_not_used} This result is based only on the emergency signs."
    elif outcome == "UNABLE":
        summary = "This could not be assessed safely."
        # A photo that was not used only gets its "not used" reason: its other notes (quality,
        # unsure between wound types) describe evidence that counted for nothing.
        reasons = []
        for item in triage["inputs"]:
            if item is image_input and not image_used:
                reasons.append(photo_not_used)
            else:
                reasons.extend(item["notes"])
        # "The model is not confident…" is only true when the photo was actually used.
        closing = UNCERTAIN_GUIDANCE if image_used else NOT_ENOUGH_EVIDENCE_GUIDANCE
        guidance = " ".join([*reasons, closing])
    elif image_result and image_used:
        summary = image_result["summary"]
        guidance = image_result["guidance"]
        # The photo's own advice has its own timing ("within 24 hours"). When the answers moved
        # the outcome to another level, that timing would contradict the result shown.
        if RANK.get(outcome, 0) < RANK.get(image_input["level"], 0):
            # The photo was unsure and the answers outweighed it. Its own headline ("most likely
            # shows an open wound") would contradict a lower result, so say what happened.
            summary = outweighed_photo_summary(image_input, outcome)
            guidance = f"{OUTCOME_GUIDANCE[outcome]} {OUTWEIGHED_PHOTO_ADVICE}"
        elif outcome != image_input["level"]:
            summary = f"{summary} Together with your answers, this needs {OUTCOME_NEED[outcome]}."
            guidance = OUTCOME_GUIDANCE[outcome]
    else:
        # Not urgent from emergency signs and not "unable", with no usable photo: the answers
        # decided. The left-out photo's own advice is never shown, because it did not count.
        notes = image_input["notes"] if image_input is not None else []
        photo_unsure = WOUND_UNSURE_NOTE in notes
        not_confirmed = photo_unsure or NO_WOUND_SEEN_NOTE in notes
        # Never lead with the photo's negative answer when the owner says there is a wound.
        reported_wound = answers is not None and "open_wound" in (answers.signs or ())
        if not_confirmed and reported_wound:
            summary = (
                "You reported an open wound. The photo check could not confirm it, so this "
                "result is based on your answers."
            )
        elif photo_unsure:
            summary = (
                "The photo check could not tell whether this is an open wound, so this result is "
                "based on your answers."
            )
        elif not_confirmed:
            summary = (
                "The photo check could not confirm an open wound, so this result is based on your "
                "answers."
            )
        else:
            summary = "The photo was not used, so this result is based only on your answers."
        guidance = (
            f"{photo_not_used or PHOTO_NOT_USED} Your answers suggest "
            f"{OUTCOME_NEED[outcome]}. {OUTCOME_ACTION[outcome]}"
        )

    if triage["overrides"] and not (evidence and evidence["redFlags"]):
        guidance += " " + " ".join(triage["overrides"])

    image_rank = RANK.get(image_input["level"], 0) if image_used else 0
    return {
        "status": "UNCERTAIN" if outcome == "UNABLE" else "ASSESSED",
        "severity": OUTCOME_SEVERITY[outcome],
        "referToVet": outcome != "ROUTINE",
        # "Raised" compares the outcome with what the photo showed, so it needs a used photo.
        "escalated": image_used and outcome != "UNABLE" and RANK.get(outcome, 0) > image_rank,
        "summary": summary,
        "guidance": guidance,
    }


@dataclass
class Assessor:
    """Loads the trained model (and its OOD detector) once and assesses photos."""

    model: torch.nn.Module
    classes: list[str]
    temperature: float
    version: str
    demo: bool = False
    ood: OODDetector | None = None
    fusion: str = "reliability"
    #: Optional "does this look like an animal?" check (suitability.py); None = off.
    suitability: SuitabilityChecker | None = None

    @classmethod
    def from_checkpoint(cls, path: Path) -> Assessor:
        model, checkpoint = load_checkpoint(path)
        ood = checkpoint.get("ood")
        return cls(
            model,
            checkpoint["classes"],
            checkpoint["temperature"],
            checkpoint["version"],
            bool(checkpoint.get("demo", False)),
            OODDetector.from_dict(ood) if ood else None,
        )

    @torch.no_grad()
    def analyse(self, image: np.ndarray) -> tuple[dict[str, float], dict | None]:
        """Calibrated class probabilities and, when available, the OOD familiarity."""
        batch = eval_transform(image).unsqueeze(0)
        features = self.model.features(batch)
        logits = self.model.head(features)
        probs = torch.softmax(logits[0] / self.temperature, dim=0).numpy()
        probabilities = {name: float(p) for name, p in zip(self.classes, probs, strict=True)}
        ood = self.ood.familiarity(features, logits)[0] if self.ood else None
        return probabilities, ood

    def probabilities(self, image: np.ndarray) -> dict[str, float]:
        return self.analyse(image)[0]

    def assess(self, data: bytes, answers: Answers | None = None) -> dict:
        """Full pipeline for one photo and, optionally, the owner's questionnaire answers.

        Raises InvalidImageError for non-images.
        """
        evidence = evaluate_symptoms(answers) if answers else None
        image = decode_image(data)
        quality = check_quality(image)
        # A photo that does not look like an animal is handled like a photo that failed the
        # quality checks: nothing is predicted, and worrying answers still get a result.
        suitability = self.suitability.check(image) if self.suitability and quality.ok else None
        if suitability and not suitability["suitable"]:
            quality.problems.append(NOT_SUITABLE)
            quality.ok = False
        base = {
            "modelVersion": self.version,
            "demoModel": self.demo,
            "quality": quality.as_dict(),
            "disclaimer": DISCLAIMER,
            "symptoms": evidence,
            "suitability": suitability,
        }

        if not quality.ok:
            rejected = {
                **base,
                "status": "REJECTED_QUALITY",
                "predictedClass": None,
                "confidence": None,
                "severity": "UNCERTAIN",
                "referToVet": False,
                "summary": "This photo cannot be assessed reliably.",
                "guidance": " ".join(quality.problems),
                "escalated": False,
                "probabilities": {},
                "triage": None,
                "ood": None,
            }
            # A poor photo is normally retaken. But when the answers alone already point to a vet
            # (emergency signs, or answers that mean "see a vet" or "urgent"), the owner must not
            # be held up by a retake: give the answers-only result and say why the photo was not
            # used. Calm or incomplete answers still ask for a better photo.
            if evidence:
                triage = fuse(None, evidence, self.fusion)
                if evidence["redFlags"] or triage["outcome"] in ("CONSULT", "URGENT"):
                    described = describe(
                        None,
                        triage,
                        evidence,
                        photo_problem=" ".join(quality.problems),
                        answers=answers,
                    )
                    return {**rejected, **described, "triage": triage}
            return rejected

        probabilities, ood = self.analyse(image)
        image_result = apply_safety_rules(probabilities)
        score = quality_score(quality.as_dict(), QUALITY)
        image_ev = image_evidence(probabilities, score, ood["familiarity"] if ood else None)
        if min(quality.width, quality.height) < QUALITY.min_side_px:
            image_ev["notes"].append(small_photo_note(quality.width, quality.height))
        triage = fuse(image_ev, evidence, self.fusion)
        return {
            **base,
            "predictedClass": image_result["predictedClass"],
            "confidence": image_result["confidence"],
            "probabilities": {k: round(v, 4) for k, v in probabilities.items()},
            **describe(image_result, triage, evidence, answers=answers),
            "triage": triage,
            "ood": ood,
        }
