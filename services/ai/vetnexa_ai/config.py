"""Settings for the wound assessment model, kept in one place so they are easy to review.

The class list, the severity of each class and the guidance shown to owners are clinical
decisions. They should be reviewed by a veterinarian before any real-world use.
"""

from __future__ import annotations

from dataclasses import dataclass, field

# ─────────────────────────────── Classes ───────────────────────────────

#: Folder names expected in the dataset (one folder per class) and the model's output order.
CLASSES: tuple[str, ...] = (
    "abrasion",
    "laceration",
    "puncture_wound",
    "abscess_or_infection",
    "healthy_skin",
)

CLASS_LABELS: dict[str, str] = {
    "abrasion": "a graze or abrasion",
    "laceration": "a cut (laceration)",
    "puncture_wound": "a puncture wound, such as a bite",
    "abscess_or_infection": "a possible abscess or infected wound",
    "healthy_skin": "no obvious wound",
    # The two classes of the open-wound model trained on real photos (open_wound_check.py).
    "open_wound": "an open wound",
    "no_open_wound": "no confirmed open wound",
}

#: Open-wound scores from this value up to the 0.5 threshold are "could not tell", not "not
#: seen". On the live model's own held-out test photos, 4 of its 5 missed open wounds scored
#: 0.30-0.50 (with 8 photos without a wound in the same range). Wording only: the 0.5 threshold
#: and the triage are unchanged. Kept in step with packages/shared/src/schemas/assessment.ts.
OPEN_WOUND_UNSURE_FROM = 0.30

#: Class names of the open-wound model, which is the live photo model.
OPEN_WOUND_CLASSES: tuple[str, ...] = ("no_open_wound", "open_wound")

#: How urgent each class usually is. Infection and punctures are treated as at least moderate
#: because they often look small on the surface but can be serious underneath.
CLASS_SEVERITY: dict[str, str] = {
    "abrasion": "MINOR",
    "laceration": "MODERATE",
    "puncture_wound": "MODERATE",
    "abscess_or_infection": "SEVERE",
    "healthy_skin": "MINOR",
    "open_wound": "MODERATE",
    "no_open_wound": "MINOR",
}

SEVERITY_ORDER = ("MINOR", "MODERATE", "SEVERE")

GUIDANCE: dict[str, str] = {
    "abrasion": (
        "Gently clean the area with saline or clean lukewarm water and keep your pet from "
        "licking it. Watch for swelling, discharge or a bad smell over the next few days and "
        "see a vet if any appear."
    ),
    "laceration": (
        "Apply gentle pressure with a clean cloth if it is bleeding, keep the wound clean and "
        "prevent licking. Cuts often need professional cleaning or stitches, so contact a "
        "veterinarian within 24 hours, or immediately if bleeding does not stop."
    ),
    "puncture_wound": (
        "Puncture and bite wounds can look small but trap bacteria deep under the skin. Do not "
        "try to close the wound. Contact a veterinarian within 24 hours; antibiotics are often "
        "needed."
    ),
    "abscess_or_infection": (
        "Swelling, pus or a bad smell suggest infection, which usually needs veterinary "
        "treatment. Please see a veterinarian as soon as possible, and urgently if your pet is "
        "lethargic, not eating or has a fever."
    ),
    "healthy_skin": (
        "The photo does not show an obvious wound. If your pet is in pain, limping or licking "
        "one area, the problem may not be visible in a photo, so please consult a vet."
    ),
    "open_wound": (
        "The photo looks like it shows an open wound. If it is bleeding, press a clean cloth on "
        "it. Keep it clean, stop your pet licking it and contact a veterinarian within 24 hours; "
        "go now if it is deep, gaping, bleeding heavily or your pet is in a lot of pain."
    ),
    "no_open_wound": (
        "The photo check could not confirm an open wound. This does not rule one out: the "
        "photo check misses about one open wound in five. Trust what you see, and consult a vet if "
        "your pet is in pain, limping or licking one area."
    ),
}

UNCERTAIN_GUIDANCE = (
    "The model is not confident enough to give a reliable assessment of this photo. Please "
    "consult a veterinarian, especially if the wound is bleeding, swollen or painful."
)

DISCLAIMER = (
    "This is a preliminary, AI-generated assessment from a research prototype. It is not a "
    "diagnosis and does not replace examination by a qualified veterinarian."
)


# ─────────────────────────────── Images ───────────────────────────────


@dataclass(frozen=True)
class QualityThresholds:
    """Limits used to reject photos that cannot be assessed reliably."""

    min_side_px: int = 224  #: smaller photos get a note; training data skips them
    min_sharpness: float = 60.0  #: variance of the Laplacian; lower means blurry
    min_brightness: float = 40.0  #: mean grey level 0-255; lower means too dark
    max_brightness: float = 225.0  #: higher means washed out by flash or sunlight
    max_clipped_fraction: float = 0.35  #: share of pixels that are pure black or white


IMAGE_SIZE = 224  #: the size the model sees (pixels, square)
IMAGENET_MEAN = (0.485, 0.456, 0.406)
IMAGENET_STD = (0.229, 0.224, 0.225)


# ─────────────────────────────── Safety rules ───────────────────────────────


@dataclass(frozen=True)
class SafetyRules:
    """How cautious the assessment is. See assessment.py for how these are applied."""

    #: Below this top-class confidence the result is "UNCERTAIN" rather than a guess.
    min_confidence: float = 0.60
    #: If a more serious class has at least this probability, the severity is raised to it.
    escalation_probability: float = 0.25
    #: Classes for which a vet visit is always recommended, whatever the confidence.
    always_refer: tuple[str, ...] = field(
        default=("laceration", "puncture_wound", "abscess_or_infection", "open_wound")
    )


SAFETY = SafetyRules()
QUALITY = QualityThresholds()
