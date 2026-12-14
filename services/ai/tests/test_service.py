"""Tests for the HTTP inference service."""

import numpy as np
import pytest
from fastapi.testclient import TestClient

from vetnexa_ai.assessment import Assessor
from vetnexa_ai.chat import Assistant
from vetnexa_ai.config import CLASSES, DISCLAIMER
from vetnexa_ai.model import build_model
from vetnexa_ai.service import create_app
from vetnexa_ai.skin_check import SkinChecker
from vetnexa_ai.skin_dataset import SKIN_CLASSES

from .conftest import encode


@pytest.fixture(scope="module")
def assessor():
    # Random weights are enough: these tests check the HTTP layer, not accuracy.
    model = build_model(len(CLASSES), pretrained=False).eval()
    return Assessor(model, list(CLASSES), 1.0, "wound-test-1", demo=True)


@pytest.fixture
def client(assessor):
    return TestClient(create_app(assessor))


def test_health_reports_the_loaded_model(client):
    body = client.get("/health").json()
    assert body == {
        "status": "ok",
        "modelLoaded": True,
        "modelVersion": "wound-test-1",
        "demoModel": True,
        "chatArticles": 0,
        "skinModelVersion": None,
        "skinModelValidated": None,
        "suitabilityCheck": False,
        "skinAnomalyCheck": False,
        "openWoundModelVersion": None,
        "openWoundModelValidated": None,
    }


def test_assess_returns_a_cautious_result(client, good_image):
    response = client.post(
        "/assess", content=encode(good_image), headers={"content-type": "image/jpeg"}
    )
    assert response.status_code == 200
    body = response.json()
    assert body["status"] in {"ASSESSED", "UNCERTAIN"}
    assert body["demoModel"] is True
    assert body["disclaimer"] == DISCLAIMER
    assert set(body["probabilities"]) == set(CLASSES)
    assert sum(body["probabilities"].values()) == pytest.approx(1, abs=1e-3)


def test_poor_photo_is_rejected_without_prediction(client):
    dark = np.full((320, 320, 3), 5, dtype=np.uint8)
    body = client.post("/assess", content=encode(dark)).json()
    assert body["status"] == "REJECTED_QUALITY"
    assert body["predictedClass"] is None


def test_non_image_is_a_422(client):
    response = client.post("/assess", content=b"definitely not an image")
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "INVALID_IMAGE"


def test_empty_body_is_a_422(client):
    assert client.post("/assess", content=b"").status_code == 422


def test_without_a_model_assess_is_unavailable(good_image):
    client = TestClient(create_app(None))
    assert client.get("/health").json()["modelLoaded"] is False
    response = client.post("/assess", content=encode(good_image))
    assert response.status_code == 503
    assert response.json()["error"]["code"] == "MODEL_UNAVAILABLE"


def test_token_is_required_when_configured(assessor, good_image):
    client = TestClient(create_app(assessor, token="s3cret-token"))
    assert client.get("/health").status_code == 200  # health stays open for Docker checks
    assert client.post("/assess", content=encode(good_image)).status_code == 401
    ok = client.post(
        "/assess", content=encode(good_image), headers={"x-service-token": "s3cret-token"}
    )
    assert ok.status_code == 200


@pytest.fixture(scope="module")
def chat_client():
    return TestClient(create_app(None, assistant=Assistant()))


def test_chat_answers_a_question(chat_client):
    response = chat_client.post("/chat", json={"message": "How often should I deworm my dog?"})
    assert response.status_code == 200
    assert response.json()["article"]["id"] == "deworming"


def test_chat_flags_an_emergency(chat_client):
    body = chat_client.post("/chat", json={"message": "My dog ate rat poison"}).json()
    assert body["kind"] == "emergency"


@pytest.mark.parametrize("payload", [{}, {"message": "   "}, {"message": "x" * 501}, [1, 2]])
def test_chat_rejects_invalid_messages(chat_client, payload):
    assert chat_client.post("/chat", json=payload).status_code == 422


def test_chat_without_assistant_is_unavailable(client):
    assert client.post("/chat", json={"message": "hi"}).status_code == 503


@pytest.fixture(scope="module")
def skin_checker():
    model = build_model(len(SKIN_CLASSES), pretrained=False).eval()
    return SkinChecker(model, list(SKIN_CLASSES), 1.0, "skin-test-1")


SKIN_ANSWERS = '{"species": "dog", "signs": ["itching", "hair_loss"]}'


def post_with(client, image, answers):
    return client.post(
        "/assess",
        files={"image": ("photo.jpg", encode(image), "image/jpeg")},
        data={"answers": answers},
    ).json()


def test_skin_check_is_added_when_skin_signs_are_reported(assessor, skin_checker, good_image):
    client = TestClient(create_app(assessor, skin=skin_checker))
    health = client.get("/health").json()
    assert health["skinModelVersion"] == "skin-test-1"
    assert health["skinModelValidated"] is False
    body = post_with(client, good_image, SKIN_ANSWERS)
    skin = body["skinCheck"]
    assert skin["status"] in {"SUGGESTED", "UNSURE", "UNFAMILIAR"}
    assert set(skin["probabilities"]) == set(SKIN_CLASSES)
    assert skin["advice"]
    assert skin["validated"] is False
    # The skin check is advisory: it never changes the triage outcome.
    without_skin = TestClient(create_app(assessor))
    assert body["triage"] == post_with(without_skin, good_image, SKIN_ANSWERS)["triage"]


def test_photo_only_gets_no_skin_check(assessor, skin_checker, good_image):
    # Without answers the skin model would also read wound and whole-animal photos.
    client = TestClient(create_app(assessor, skin=skin_checker))
    assert client.post("/assess", content=encode(good_image)).json()["skinCheck"] is None


def test_answers_without_skin_signs_get_no_skin_check(assessor, skin_checker, good_image):
    client = TestClient(create_app(assessor, skin=skin_checker))
    body = post_with(client, good_image, '{"species": "dog", "signs": ["limping", "swelling"]}')
    assert body["skinCheck"] is None


class FixedSkin:
    """Stand-in skin model that always gives the same answer."""

    version, validated = "skin-fixed", False

    def __init__(self, result):
        self.result = result

    def check(self, image):
        return {**self.result, "modelVersion": self.version, "validated": False}


HEALTHY = {
    "status": "SUGGESTED",
    "condition": "healthy",
    "label": "Healthy skin and coat",
    "confidence": 0.95,
    "advice": "looks healthy",
    "probabilities": {"healthy": 0.95},
    "ood": None,
}


def test_healthy_is_never_shown_when_skin_signs_are_reported(assessor, good_image):
    client = TestClient(create_app(assessor, skin=FixedSkin(HEALTHY)))
    skin = post_with(client, good_image, SKIN_ANSWERS)["skinCheck"]
    assert skin["status"] == "UNSURE"
    assert skin["condition"] is None and skin["label"] is None
    assert "healthy" not in skin["advice"].lower()


def test_a_named_condition_is_still_shown(assessor, good_image):
    ringworm = {**HEALTHY, "condition": "ringworm", "label": "Ringworm", "advice": "ringworm"}
    client = TestClient(create_app(assessor, skin=FixedSkin(ringworm)))
    assert post_with(client, good_image, SKIN_ANSWERS)["skinCheck"]["status"] == "SUGGESTED"


def test_unfamiliar_skin_photo_gives_no_suggestion(skin_checker, good_image):
    from vetnexa_ai.quality import decode_image

    class AlwaysUnfamiliar:
        def familiarity(self, features, logits):
            return [{"outOfDistribution": True, "familiarity": 0.0}]

    checker = SkinChecker(skin_checker.model, skin_checker.classes, 1.0, "s", AlwaysUnfamiliar())
    result = checker.check(decode_image(encode(good_image)))
    assert result["status"] == "UNFAMILIAR"
    assert result["condition"] is None and result["confidence"] is None


AUDITED_CLASSES = [
    "cat_fungal_infection",
    "cat_healthy_skin",
    "cat_mange_scabies",
    "cat_ringworm",
    "dog_dermatitis",
    "dog_fungal_infection",
    "dog_healthy_skin",
    "dog_mange_scabies",
    "dog_ringworm",
]


@pytest.mark.parametrize("index", range(len(AUDITED_CLASSES)))
def test_audited_nine_class_model_gives_plain_labels(good_image, index):
    """The audited model's class names ("dog_mange_scabies") map to the owner-facing labels."""
    import torch

    from vetnexa_ai.quality import decode_image
    from vetnexa_ai.skin_check import SKIN_ADVICE

    model = build_model(len(AUDITED_CLASSES), pretrained=False).eval()
    with torch.no_grad():
        model.head[-1].weight.zero_()
        model.head[-1].bias.fill_(-10.0)
        model.head[-1].bias[index] = 10.0  # always this class, very confident
    checker = SkinChecker(model, AUDITED_CLASSES, 1.0, "skin-audited-test")
    result = checker.check(decode_image(encode(good_image)))
    assert result["status"] == "SUGGESTED"
    assert result["condition"] in SKIN_ADVICE
    assert result["advice"] == SKIN_ADVICE[result["condition"]]
    assert "_" not in result["label"]


class NotAnAnimal:
    """Stand-in suitability check that rejects every photo."""

    def check(self, image):
        return {"suitable": False, "animalScore": 0.01}


def test_unsuitable_photo_is_rejected_like_a_poor_photo(good_image):
    model = build_model(len(CLASSES), pretrained=False).eval()
    strict = Assessor(
        model, list(CLASSES), 1.0, "wound-test-1", demo=True, suitability=NotAnAnimal()
    )
    body = TestClient(create_app(strict)).post("/assess", content=encode(good_image)).json()
    assert body["status"] == "REJECTED_QUALITY"
    assert body["predictedClass"] is None
    assert "does not look like a dog or cat" in body["guidance"]
    assert body["suitability"] == {"suitable": False, "animalScore": 0.01}


def test_unsuitable_photo_with_emergency_signs_is_still_urgent(good_image):
    model = build_model(len(CLASSES), pretrained=False).eval()
    strict = Assessor(
        model, list(CLASSES), 1.0, "wound-test-1", demo=True, suitability=NotAnAnimal()
    )
    body = post_with(
        TestClient(create_app(strict)),
        good_image,
        '{"species": "dog", "redFlags": ["breathing_difficulty"]}',
    )
    assert body["triage"]["outcome"] == "URGENT"
    assert body["skinCheck"] is None


def test_skin_check_is_skipped_for_poor_photos(assessor, skin_checker):
    client = TestClient(create_app(assessor, skin=skin_checker))
    dark = np.full((320, 320, 3), 5, dtype=np.uint8)
    assert client.post("/assess", content=encode(dark)).json()["skinCheck"] is None


def test_skin_check_is_skipped_when_a_poor_photo_gets_an_answers_result(assessor, skin_checker):
    client = TestClient(create_app(assessor, skin=skin_checker))
    dark = np.full((320, 320, 3), 5, dtype=np.uint8)
    answers = '{"species": "dog", "redFlags": ["heavy_bleeding"]}'
    body = client.post(
        "/assess",
        files={"image": ("dark.jpg", encode(dark), "image/jpeg")},
        data={"answers": answers},
    ).json()
    # The answers give an urgent result, but the photo was not used, so nothing may come from it.
    assert body["triage"]["outcome"] == "URGENT"
    assert body["quality"]["ok"] is False
    assert body["skinCheck"] is None


@pytest.mark.parametrize(
    "answers",
    [
        '{"species": "dog", "signs": ["open_wound", "itching"]}',
        '{"species": "cat", "redFlags": ["deep_or_penetrating"]}',
        '{"species": "dog", "redFlags": ["heavy_bleeding"]}',
    ],
)
def test_skin_check_is_skipped_when_an_open_wound_is_reported(
    assessor, skin_checker, good_image, answers
):
    client = TestClient(create_app(assessor, skin=skin_checker))
    body = client.post(
        "/assess",
        files={"image": ("wound.jpg", encode(good_image), "image/jpeg")},
        data={"answers": answers},
    ).json()
    assert body["quality"]["ok"] is True
    assert body["skinCheck"] is None


def test_skin_check_still_runs_when_only_skin_signs_are_reported(
    assessor, skin_checker, good_image
):
    client = TestClient(create_app(assessor, skin=skin_checker))
    body = client.post(
        "/assess",
        files={"image": ("skin.jpg", encode(good_image), "image/jpeg")},
        data={"answers": '{"species": "dog", "signs": ["itching", "hair_loss"]}'},
    ).json()
    assert body["skinCheck"] is not None


def test_skin_check_reports_unsure_instead_of_guessing(skin_checker, good_image):
    from vetnexa_ai.quality import decode_image

    flat = SkinChecker(skin_checker.model, skin_checker.classes, 1000.0, "skin-test-1")
    result = flat.check(decode_image(encode(good_image)))
    assert result["status"] == "UNSURE"
    assert result["condition"] is None


class FixedAnomaly:
    """Stand-in healthy-skin comparison with a fixed answer."""

    def __init__(self, flagged):
        self.flagged = flagged

    def check(self, image):
        return {
            "flagged": self.flagged,
            "score": 9.0,
            "threshold": 5.0,
            "advice": "The photo looks different from typical healthy skin."
            if self.flagged
            else None,
        }


def test_abnormal_skin_note_is_added_to_the_skin_check(assessor, skin_checker, good_image):
    client = TestClient(create_app(assessor, skin=skin_checker, anomaly=FixedAnomaly(True)))
    assert client.get("/health").json()["skinAnomalyCheck"] is True
    body = post_with(client, good_image, SKIN_ANSWERS)
    assert body["skinCheck"]["abnormal"]["flagged"] is True
    assert "healthy skin" in body["skinCheck"]["abnormal"]["advice"]
    # It never changes the triage.
    plain = TestClient(create_app(assessor, skin=skin_checker))
    assert body["triage"] == post_with(plain, good_image, SKIN_ANSWERS)["triage"]


def test_not_flagged_gives_no_reassurance(assessor, skin_checker, good_image):
    client = TestClient(create_app(assessor, skin=skin_checker, anomaly=FixedAnomaly(False)))
    abnormal = post_with(client, good_image, SKIN_ANSWERS)["skinCheck"]["abnormal"]
    assert abnormal["flagged"] is False and abnormal["advice"] is None


def test_abnormal_check_follows_the_skin_check_gate(assessor, skin_checker, good_image):
    client = TestClient(create_app(assessor, skin=skin_checker, anomaly=FixedAnomaly(True)))
    assert client.post("/assess", content=encode(good_image)).json()["skinCheck"] is None
    wound = post_with(client, good_image, '{"species": "dog", "signs": ["open_wound", "itching"]}')
    assert wound["skinCheck"] is None
