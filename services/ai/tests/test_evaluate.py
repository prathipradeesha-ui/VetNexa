"""The written evaluation report must never present a demonstration model as a real one."""

from vetnexa_ai.evaluate import demo_warning, to_markdown

CLASSES = ["abrasion", "laceration", "puncture_wound", "abscess_or_infection", "healthy_skin"]


def report(demo: bool | None) -> dict:
    data = {
        "model_version": "wound-efficientnetb0-test",
        "test_images": 44,
        "accuracy": 1.0,
        "balanced_accuracy": 1.0,
        "macro_f1": 1.0,
        "per_class": {
            name: {"precision": 1.0, "recall": 1.0, "f1": 1.0, "support": 8} for name in CLASSES
        },
        "confusion_matrix": {
            "labels": CLASSES,
            "rows_true_cols_predicted": [[8 if i == j else 0 for j in range(5)] for i in range(5)],
        },
        "calibration": {"temperature": 1.0, "ece_before": 0.167, "ece_after": 0.167},
        "safety": {
            "min_confidence": 0.6,
            "coverage": 0.8182,
            "accuracy_when_answered": 1.0,
            "serious_cases": 28,
            "under_triage_rate": 0.0,
        },
        "data_summary": {
            "train": {
                "abrasion": 44,
                "laceration": 40,
                "puncture_wound": 40,
                "abscess_or_infection": 44,
                "healthy_skin": 44,
            },
            "val": {
                "abrasion": 8,
                "laceration": 12,
                "puncture_wound": 8,
                "abscess_or_infection": 8,
                "healthy_skin": 8,
            },
            "test": {
                "abrasion": 8,
                "laceration": 8,
                "puncture_wound": 12,
                "abscess_or_infection": 8,
                "healthy_skin": 8,
            },
        },
    }
    if demo is not None:
        data["demo_model"] = demo
    return data


def test_demo_model_report_starts_with_a_clear_warning():
    text = to_markdown(report(demo=True))

    assert "> **Demonstration model.**" in text
    assert "trained and tested only on synthetic drawings" in text
    assert "(212 training, 44 validation and 44 test images)" in text
    assert "**not** a measure of how well the model would assess real wounds" in text
    # The warning comes before the results, so nobody reads the scores without it.
    assert text.index("Demonstration model") < text.index("| Metric | Value |")
    # The results themselves are unchanged.
    assert "| Accuracy | 100.0% |" in text
    assert "| Calibration error (ECE) before → after | 0.167 → 0.167 |" in text
    assert "| Under-triage (serious shown as minor) | 0.0% of 28 |" in text


def test_real_model_report_has_no_demo_warning():
    for demo in (False, None):  # None: a report written before the flag existed
        text = to_markdown(report(demo=demo))
        assert "Demonstration model" not in text
        assert "synthetic" not in text
        assert "| Accuracy | 100.0% |" in text


def test_only_the_warning_differs_between_demo_and_real_reports():
    demo = to_markdown(report(demo=True)).splitlines()
    real = to_markdown(report(demo=False)).splitlines()
    warning = demo_warning(report(demo=True))

    # Title, blank line, test-image count, blank line, then the warning, then the same report.
    assert demo == real[:4] + warning + real[4:]
