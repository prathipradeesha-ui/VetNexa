"""Per-epoch checkpoints, the separate best checkpoint, and safe resume after an interruption.

Uses tiny synthetic data and random weights (no internet). The numbers say nothing about real
performance; the tests only check that interrupted-and-resumed training equals uninterrupted
training and that unsafe resumes are refused.
"""

import shutil

import pytest
import torch

from vetnexa_ai import train as train_module
from vetnexa_ai.synthetic import generate
from vetnexa_ai.train import parse_args, train

EPOCHS = 3


def make_args(data, out, *extra):
    return parse_args(
        [
            "--data-dir",
            str(data),
            "--output-dir",
            str(out),
            "--epochs",
            str(EPOCHS),
            "--frozen-epochs",
            "1",
            "--patience",
            "10",
            "--batch-size",
            "16",
            "--no-pretrained",
            "--cpu",
            *extra,
        ]
    )


@pytest.fixture(scope="module")
def data(tmp_path_factory):
    root = tmp_path_factory.mktemp("ckpt-data")
    generate(root, per_class=10)
    return root


@pytest.fixture(scope="module")
def full_run(data, tmp_path_factory):
    out = tmp_path_factory.mktemp("full")
    return out, train(make_args(data, out))


def interrupt_after(monkeypatch, completed_epochs):
    """Make the next training epoch after `completed_epochs` fail, like a closed terminal."""
    real = train_module.run_epoch
    calls = {"n": 0}

    def flaky(*a, **k):
        calls["n"] += 1
        if calls["n"] > completed_epochs:
            raise KeyboardInterrupt("simulated interruption")
        return real(*a, **k)

    monkeypatch.setattr(train_module, "run_epoch", flaky)


def test_every_epoch_saves_last_and_best(full_run):
    out, result = full_run
    state = out / "training-state"
    last = torch.load(state / "last.pt", weights_only=False)
    best = torch.load(state / "best.pt", weights_only=False)
    assert last["epoch"] == EPOCHS and last["finished"] is True
    assert len(last["history"]) == EPOCHS
    assert {"model", "optimizer", "rng", "config", "split_fingerprint"} <= set(last)
    assert best["epoch"] == result["best_epoch"]
    assert round(best["val_macro_f1"], 4) == result["val_macro_f1"]
    assert not list(state.glob("*.tmp")), "no half-written files left behind"
    assert (out / "wound-classifier.pt").exists()


def test_checkpoint_is_written_after_each_epoch(data, tmp_path, monkeypatch):
    interrupt_after(monkeypatch, 2)
    with pytest.raises(KeyboardInterrupt):
        train(make_args(data, tmp_path))
    last = torch.load(tmp_path / "training-state" / "last.pt", weights_only=False)
    assert last["epoch"] == 2 and last["finished"] is False
    assert not (tmp_path / "wound-classifier.pt").exists(), "final model only after training ends"


def test_resume_gives_the_same_result_as_an_uninterrupted_run(
    data, full_run, tmp_path, monkeypatch
):
    _, uninterrupted = full_run
    interrupt_after(monkeypatch, 2)
    with pytest.raises(KeyboardInterrupt):
        train(make_args(data, tmp_path))
    monkeypatch.undo()
    resumed = train(make_args(data, tmp_path, "--resume"))
    assert [h["epoch"] for h in resumed["history"]] == list(range(1, EPOCHS + 1))
    for a, b in zip(resumed["history"], uninterrupted["history"], strict=True):
        assert a["train_loss"] == pytest.approx(b["train_loss"], abs=1e-3)
        assert a["val_macro_f1"] == pytest.approx(b["val_macro_f1"], abs=1e-3)
    assert resumed["best_epoch"] == uninterrupted["best_epoch"]


def test_resume_across_the_frozen_to_fine_tuning_change(data, tmp_path, monkeypatch):
    interrupt_after(monkeypatch, 1)  # stops exactly at the end of the frozen phase
    with pytest.raises(KeyboardInterrupt):
        train(make_args(data, tmp_path))
    monkeypatch.undo()
    resumed = train(make_args(data, tmp_path, "--resume"))
    assert len(resumed["history"]) == EPOCHS


def test_resuming_a_finished_run_trains_no_more_epochs(data, full_run, tmp_path):
    out, result = full_run
    copy = tmp_path / "copy"
    shutil.copytree(out, copy)
    again = train(make_args(data, copy, "--resume"))
    assert again["history"] == result["history"]
    assert again["best_epoch"] == result["best_epoch"]


def test_resume_refuses_changed_settings(data, full_run, tmp_path):
    out, _ = full_run
    copy = tmp_path / "copy"
    shutil.copytree(out, copy)
    with pytest.raises(ValueError, match="lr"):
        train(make_args(data, copy, "--resume", "--lr", "0.01"))


def test_resume_refuses_a_different_split(data, full_run, tmp_path, monkeypatch):
    out, _ = full_run
    changed = tmp_path / "data"
    shutil.copytree(data, changed)
    sorted((changed / "laceration").iterdir())[0].unlink()  # one photo fewer
    copy = tmp_path / "copy"
    shutil.copytree(out, copy)
    real_scan = train_module.scan_dataset
    # same recorded settings, but the photos behind them changed
    monkeypatch.setattr(
        train_module, "scan_dataset", lambda root, classes: real_scan(changed, classes)
    )
    with pytest.raises(ValueError, match="split"):
        train(make_args(data, copy, "--resume"))


def test_resume_without_a_saved_state_fails_clearly(data, tmp_path):
    with pytest.raises(FileNotFoundError, match="Nothing to resume"):
        train(make_args(data, tmp_path, "--resume"))
