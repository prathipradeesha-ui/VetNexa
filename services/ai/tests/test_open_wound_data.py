from pathlib import Path

import numpy as np
from PIL import Image

from vetnexa_ai.dataset import Sample, group_of, split_dataset
from vetnexa_ai.leakage_audit import audit_split
from vetnexa_ai.open_wound_data import label_row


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
        item = label_row(row("VNX-K1", "4-reference-skin-collection-community", condition))
        assert (item.open_wound, item.category) == ("no", "SKIN_CONDITION")
        assert item.skin == condition


def test_uncertain_and_borderline_photos_need_a_vet():
    cases = [
        row("VNX-C03", "1-clinical-collection", "wound-type-uncertain"),  # abscess
        row("VNX-C02", "1-clinical-collection", "other-condition-not-a-wound"),  # mouth
        row("VNX-K9", "4-reference-skin-collection-community", "hot_spot"),
        row("VNX-K8", "4-reference-skin-collection-community", "uninjured"),
    ]
    for case in cases:
        assert label_row(case).category == "NEEDS_REVIEW", case["image_id"]


def test_open_wounds_and_healthy_skin():
    assert (
        label_row(row("VNX-C08", "1-clinical-collection", "wound-type-uncertain")).category
        == "OPEN_WOUND"
    )
    assert (
        label_row(row("VNX-K7", "4-reference-skin-collection-community", "wound_injury")).category
        == "OPEN_WOUND"
    )
    healthy = label_row(row("VNX-V1", "3-reference-skin-collection-verified", "healthy_skin"))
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
    from vetnexa_ai.dataset import Split

    split = Split(
        train=[Sample(str(tmp_path / "a.jpg"), 0, "G1")],
        val=[],
        test=[Sample(str(tmp_path / "b.jpg"), 0, "G1")],
    )
    problems = audit_split(split)
    assert not problems["clean"]
    assert problems["shared_groups"] == ["G1 in train and test"]
    assert problems["near_identical"]
