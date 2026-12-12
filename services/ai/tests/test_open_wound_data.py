from pathlib import Path

import numpy as np
from PIL import Image

from vetnexa_ai.dataset import Sample, Split, group_of, split_dataset
from vetnexa_ai.leakage_audit import audit_split
from vetnexa_ai.open_wound_data import label_row

#: Clinic labels as they appear in clinic-labels-v2.csv (the photos themselves are private).
CLINIC = {
    "VNX-C08": {
        "open_wound": "yes",
        "label": "Open wound around the eye",
        "category": "OPEN_WOUND",
    },
    "VNX-C03": {
        "open_wound": "no",
        "label": "Swelling under the jaw",
        "category": "NO_OPEN_WOUND_OTHER",
    },
    "VNX-C02": {"open_wound": "no", "label": "Oral lesion of the gums", "category": "NOT_SKIN"},
}


def row(image_id, section, category):
    return {
        "image_id": image_id,
        "section": section,
        "category": category,
        "dataset_path": f"x/{image_id}.jpg",
        "animal_group": "",
    }


def test_skin_conditions_are_never_open_wounds():
    for condition in ("ringworm", "mange_scabies", "dermatitis", "fungal_infection"):
        item = label_row(row("VNX-K1", "4-reference-skin-collection-community", condition), CLINIC)
        assert (item.open_wound, item.category) == ("no", "SKIN_CONDITION")
        assert item.skin == condition


def test_uncertain_and_borderline_photos_need_a_vet():
    cases = [
        row("VNX-C99", "1-clinical-collection", "wound-type-uncertain"),  # no clinic label yet
        row("VNX-K9", "4-reference-skin-collection-community", "hot_spot"),
        row("VNX-K8", "4-reference-skin-collection-community", "uninjured"),
    ]
    for case in cases:
        assert label_row(case, CLINIC).category == "NEEDS_REVIEW", case["image_id"]


def test_clinic_photos_use_their_labels():
    wound = label_row(row("VNX-C08", "1-clinical-collection", "wound-type-uncertain"), CLINIC)
    assert (wound.open_wound, wound.category) == ("yes", "OPEN_WOUND")
    lump = label_row(row("VNX-C03", "1-clinical-collection", "wound-type-uncertain"), CLINIC)
    assert (lump.open_wound, lump.category) == ("no", "NO_OPEN_WOUND_OTHER")
    mouth = label_row(row("VNX-C02", "1-clinical-collection", "other-condition"), CLINIC)
    assert mouth.category == "NOT_SKIN"


def test_open_wounds_and_healthy_skin():
    community = row("VNX-K7", "4-reference-skin-collection-community", "wound_injury")
    assert label_row(community, CLINIC).category == "OPEN_WOUND"
    healthy = label_row(
        row("VNX-V1", "3-reference-skin-collection-verified", "healthy_skin"), CLINIC
    )
    assert (healthy.open_wound, healthy.skin, healthy.category) == ("no", "healthy", "HEALTHY_SKIN")


def test_a_shared_animal_group_crosses_class_folders():
    assert group_of(Path("open_wound/Gabc123__VNX-C21.jpg")) == "Gabc123"
    assert group_of(Path("no_open_wound/Gabc123__VNX-V07.jpg")) == "Gabc123"
    # Older pools keep their per-folder groups.
    assert group_of(Path("laceration/case014__2.jpg")) == "laceration/case014"


def _samples(n_groups=40, per_group=2):
    samples = []
    for g in range(n_groups):
        for k in range(per_group):
            samples.append(Sample(f"img{g}_{k}.jpg", int(g % 5 == 0), f"G{g}"))
    return samples


def test_every_photo_is_tested_exactly_once_across_folds_and_groups_never_split():
    samples = _samples()
    tested = []
    for fold in range(5):
        split = split_dataset(samples, seed=42, fold=fold, folds=5)
        assert audit_split(split, check_images=False)["clean"]
        tested += [s.path for s in split.test]
    assert sorted(tested) == sorted(s.path for s in samples)


def test_the_audit_catches_a_group_and_a_near_identical_image_in_two_sets(tmp_path):
    image = (np.random.default_rng(0).random((32, 32, 3)) * 255).astype("uint8")
    for name in ("a.jpg", "b.jpg"):
        Image.fromarray(image).save(tmp_path / name)

    split = Split(
        train=[Sample(str(tmp_path / "a.jpg"), 0, "G1")],
        val=[],
        test=[Sample(str(tmp_path / "b.jpg"), 0, "G1")],
    )
    problems = audit_split(split)
    assert not problems["clean"]
    assert problems["shared_groups"] == ["G1 in train and test"]
    assert problems["near_identical"]


def test_the_threshold_is_chosen_for_recall_on_validation_photos_only():
    from vetnexa_ai.evaluate_cv import choose_threshold

    labels = np.array([1, 1, 1, 1, 1, 0, 0, 0])
    probs = np.array([0.9, 0.8, 0.7, 0.6, 0.2, 0.65, 0.3, 0.1])
    # 4 of 5 wounds (0.80) are found at 0.60; anything higher finds fewer.
    assert choose_threshold(probs, labels) == 0.6
    # With no wound photos there is nothing to tune: the usual 0.5 is kept.
    assert choose_threshold(probs[5:], labels[5:]) == 0.5
