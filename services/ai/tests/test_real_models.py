"""Safety checks with the REAL deployed models and real photos.

Skipped automatically when the model files or the local photo collection are not present
(for example in CI), because neither is stored in Git.
"""

import csv
from pathlib import Path

import numpy as np
import pytest
from fastapi.testclient import TestClient

from vetnexa_ai.anomaly_check import SkinAnomalyChecker
from vetnexa_ai.assessment import Assessor
from vetnexa_ai.service import create_app
from vetnexa_ai.skin_check import SkinChecker
from vetnexa_ai.suitability import SuitabilityChecker

from .conftest import encode

AI = Path(__file__).resolve().parent.parent
WOUND = AI / "models" / "wound-classifier.pt"
SKIN = AI / "models" / "skin" / "skin-classifier.pt"
SUIT = AI / "models" / "suitability" / "resnet18-imagenet.pth"
ANOM = AI / "models" / "skin-anomaly" / "skin-anomaly.pt"
ANOM_BACKBONE = AI / "models" / "skin-anomaly" / "efficientnet_b0-imagenet-features.pth"
DATA = AI / "data" / "vetnexa-dataset"

needs_models = pytest.mark.skipif(
    not (WOUND.is_file() and SKIN.is_file() and SUIT.is_file() and (DATA / "index.csv").is_file()),
    reason="real models or photo collection not available",
)


def photos(where) -> list[Path]:
    with open(DATA / "index.csv", encoding="utf-8") as f:
        rows = list(csv.DictReader(f))
    return [DATA / r["dataset_path"] for r in rows if where(r)]


@pytest.fixture(scope="module")
def client():
    assessor = Assessor.from_checkpoint(WOUND)
    assessor.suitability = SuitabilityChecker.from_weights(SUIT)
    return TestClient(create_app(assessor, skin=SkinChecker.from_checkpoint(SKIN)))


def post(client, path_or_bytes, answers=None):
    data = path_or_bytes if isinstance(path_or_bytes, bytes) else path_or_bytes.read_bytes()
    files = {"image": ("photo.jpg", data, "image/jpeg")}
    return client.post("/assess", files=files, data={"answers": answers} if answers else {}).json()


@needs_models
def test_real_wound_photos_without_answers_get_no_skin_suggestion(client):
    for path in photos(lambda r: r["image_id"][4] in "CP")[:20]:
        assert post(client, path)["skinCheck"] is None, path.name


@needs_models
def test_real_whole_animal_photos_are_never_called_healthy(client):
    answers = '{"species": "dog", "signs": ["itching"]}'
    for path in photos(lambda r: r["category"] == "uninjured"):
        skin = post(client, path, answers)["skinCheck"]
        assert skin is None or skin["condition"] != "healthy", path.name


@needs_models
def test_real_emergency_signs_are_urgent_whatever_the_photo(client):
    answers = '{"species": "cat", "redFlags": ["collapse"]}'
    for path in photos(lambda r: r["image_id"][4] == "P")[:5]:
        assert post(client, path, answers)["triage"]["outcome"] == "URGENT", path.name


@needs_models
def test_real_suitability_passes_real_pet_photos():
    checker = SuitabilityChecker.from_weights(SUIT)
    from vetnexa_ai.quality import decode_image

    sample = photos(lambda r: True)[::30]  # 30 photos across all four collections
    passed = sum(checker.check(decode_image(p.read_bytes()))["suitable"] for p in sample)
    assert passed >= len(sample) - 1


@needs_models
def test_real_suitability_rejects_a_document_like_image(client):
    import cv2

    page = np.full((600, 450, 3), 185, dtype=np.uint8)  # grey: passes the exposure checks
    for y in range(60, 560, 28):  # lines of "text" on a white page
        cv2.putText(
            page,
            "Invoice item 001  qty 2  total 19.90",
            (30, y),
            cv2.FONT_HERSHEY_SIMPLEX,
            0.55,
            (20, 20, 20),
            1,
            cv2.LINE_AA,
        )
    body = post(client, encode(page))
    assert body["status"] == "REJECTED_QUALITY"
    assert body["suitability"]["suitable"] is False


@needs_models
@pytest.mark.skipif(not ANOM.is_file(), reason="skin anomaly model not available")
def test_real_anomaly_check_flags_most_lesion_photos():
    from vetnexa_ai.quality import decode_image

    checker = SkinAnomalyChecker.from_files(ANOM, ANOM_BACKBONE)
    lesions = photos(lambda r: r["category"] in ("ringworm", "mange_scabies", "dermatitis"))[::10]
    flagged = [checker.check(decode_image(p.read_bytes()))["flagged"] for p in lesions]
    assert sum(flagged) / len(flagged) >= 0.75
