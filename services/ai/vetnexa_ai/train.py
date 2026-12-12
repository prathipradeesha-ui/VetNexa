"""Training script.

    python -m vetnexa_ai.train --data-dir data/wounds --epochs 25

Steps:
 1. Scan the dataset and make a group-aware train / validation / test split (saved to JSON
    so evaluation uses exactly the same test images).
 2. Train the new head for a few epochs with the backbone frozen, then fine-tune everything.
 3. Keep the epoch with the best validation macro-F1 (treats every wound type equally), and
    stop early when it stops improving.
 4. Calibrate confidence on the validation set (temperature scaling).
 5. Fit the out-of-distribution detector (ood.py) and save everything in one checkpoint.

Two-stage training (e.g. human wound photos first, then dog and cat photos):

    python -m vetnexa_ai.train --data-dir data/human-wounds --output-dir models/stage1
    python -m vetnexa_ai.train --data-dir data/wounds --init-from models/stage1/wound-classifier.pt

Interruptions: after every completed epoch the full training state (weights, optimiser, epoch,
history, random-number generators) is written to <output-dir>/training-state/last.pt, and the
best-so-far weights to <output-dir>/training-state/best.pt. Run the same command again with
--resume to continue from the last completed epoch. Resuming is refused if the settings or the
data split differ from the interrupted run, so a resumed run is the same experiment.
"""

from __future__ import annotations

import argparse
import copy
import hashlib
import json
import os
import random
import time
from dataclasses import asdict
from pathlib import Path

import numpy as np
import torch
from sklearn.metrics import f1_score
from torch import nn
from torch.utils.data import DataLoader

from .calibration import fit_temperature
from .config import CLASSES, IMAGE_SIZE
from .dataset import WoundDataset, class_weights, scan_dataset, split_dataset
from .model import ARCHITECTURES, DEFAULT_ARCH, build_model, save_checkpoint, set_backbone_trainable
from .ood import fit_ood
from .preprocessing import eval_transform, train_transform


def set_seed(seed: int) -> None:
    """Makes runs repeatable."""
    random.seed(seed)
    np.random.seed(seed)
    torch.manual_seed(seed)


@torch.no_grad()
def predict_logits(model: nn.Module, loader: DataLoader, device: str):
    model.eval()
    all_logits, all_labels = [], []
    for images, labels in loader:
        all_logits.append(model(images.to(device)).cpu())
        all_labels.append(labels)
    return torch.cat(all_logits), torch.cat(all_labels)


def load_initial_weights(model: nn.Module, path: Path) -> None:
    """Starts from an earlier VetNexa checkpoint (two-stage training).

    Example: train first on a large human wound dataset, then continue on the smaller set of
    dog and cat photos. Layers whose shape no longer matches (e.g. a head trained for a
    different list of classes) are skipped and start fresh.
    """
    state = torch.load(path, map_location="cpu", weights_only=False)["state_dict"]
    own = model.state_dict()
    usable = {k: v for k, v in state.items() if k in own and own[k].shape == v.shape}
    model.load_state_dict(usable, strict=False)
    print(f"Initialised {len(usable)}/{len(own)} tensors from {path}")


def run_epoch(model, loader, loss_fn, optimizer, device) -> float:
    model.train()
    total = 0.0
    for images, labels in loader:
        images, labels = images.to(device), labels.to(device)
        optimizer.zero_grad()
        loss = loss_fn(model(images), labels)
        loss.backward()
        optimizer.step()
        total += loss.item() * len(labels)
    return total / len(loader.dataset)


STATE_DIR = "training-state"


def run_config(args: argparse.Namespace, classes: tuple[str, ...]) -> dict:
    """Settings that must be identical for a resumed run to be the same experiment."""
    return {
        "data_dir": str(Path(args.data_dir).resolve()),
        "classes": list(classes),
        "arch": args.arch,
        "seed": args.seed,
        "epochs": args.epochs,
        "frozen_epochs": args.frozen_epochs,
        "patience": args.patience,
        "batch_size": args.batch_size,
        "lr": args.lr,
        "pretrained": not args.no_pretrained,
        "init_from": args.init_from,
    }


def split_fingerprint(split) -> str:
    """SHA-256 of the exact train / validation / test assignment."""
    data = {key: [asdict(s) for s in getattr(split, key)] for key in ("train", "val", "test")}
    return hashlib.sha256(json.dumps(data, sort_keys=True).encode()).hexdigest()


def atomic_save(obj: dict, path: Path) -> None:
    """Writes to a temporary file first, so an interruption never leaves a half-written file."""
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(path.name + ".tmp")
    torch.save(obj, tmp)
    os.replace(tmp, path)


def rng_state() -> dict:
    return {
        "python": random.getstate(),
        "numpy": np.random.get_state(),
        "torch": torch.get_rng_state(),
    }


def restore_rng(state: dict) -> None:
    random.setstate(state["python"])
    np.random.set_state(state["numpy"])
    torch.set_rng_state(state["torch"])


def make_optimizer(model: nn.Module, args: argparse.Namespace, fine_tuning: bool):
    set_backbone_trainable(model, fine_tuning)
    lr = args.lr / 10 if fine_tuning else args.lr
    return torch.optim.AdamW(
        (p for p in model.parameters() if p.requires_grad), lr=lr, weight_decay=1e-4
    )


def train(args: argparse.Namespace) -> dict:
    set_seed(args.seed)
    device = "cuda" if torch.cuda.is_available() and not args.cpu else "cpu"
    data_dir, out_dir = Path(args.data_dir), Path(args.output_dir)

    classes = tuple(args.classes.split(",")) if args.classes else CLASSES
    samples = scan_dataset(data_dir, classes)
    split = split_dataset(samples, seed=args.seed, fold=args.fold, folds=args.folds)
    split.save(out_dir / "split.json")
    print(f"Images: {len(samples)} | split: {json.dumps(split.summary(classes))}")

    loaders = {
        "train": DataLoader(
            WoundDataset(split.train, train_transform),
            batch_size=args.batch_size,
            shuffle=True,
            num_workers=args.workers,
        ),
        "val": DataLoader(
            WoundDataset(split.val, eval_transform),
            batch_size=args.batch_size,
            num_workers=args.workers,
        ),
    }

    model = build_model(len(classes), pretrained=not args.no_pretrained, arch=args.arch).to(device)
    if args.init_from:
        load_initial_weights(model, Path(args.init_from))
    loss_fn = nn.CrossEntropyLoss(
        weight=class_weights(split.train, len(classes)).to(device), label_smoothing=0.05
    )

    best = {"f1": -1.0, "epoch": 0, "state": None}
    history = []
    epochs_without_improvement = 0
    optimizer = None
    start_epoch, finished = 1, False
    state_dir = out_dir / STATE_DIR
    config, fingerprint = run_config(args, classes), split_fingerprint(split)

    if args.resume:
        last_path = state_dir / "last.pt"
        if not last_path.exists():
            raise FileNotFoundError(f"Nothing to resume: {last_path} does not exist")
        saved = torch.load(last_path, map_location=device, weights_only=False)
        if saved["config"] != config:
            changed = sorted(k for k in config if saved["config"].get(k) != config[k])
            raise ValueError(
                f"Cannot resume: settings differ from the interrupted run ({', '.join(changed)})"
            )
        if saved["split_fingerprint"] != fingerprint:
            raise ValueError("Cannot resume: the data split differs from the interrupted run")
        model.load_state_dict(saved["model"])
        if (
            saved["epoch"] != args.frozen_epochs
        ):  # at the phase change the loop makes a new optimiser
            optimizer = make_optimizer(model, args, fine_tuning=saved["epoch"] > args.frozen_epochs)
            optimizer.load_state_dict(saved["optimizer"])
        history = saved["history"]
        epochs_without_improvement = saved["epochs_without_improvement"]
        best_saved = torch.load(state_dir / "best.pt", map_location=device, weights_only=False)
        best = {
            "f1": best_saved["val_macro_f1"],
            "epoch": best_saved["epoch"],
            "state": best_saved["model"],
        }
        restore_rng(saved["rng"])
        start_epoch, finished = saved["epoch"] + 1, saved["finished"]
        print(
            f"Resuming after epoch {saved['epoch']} (best so far: epoch {best['epoch']}, "
            f"val macro-F1 {best['f1']:.3f})"
            + (" - training had already finished" if finished else "")
        )

    for epoch in range(start_epoch, args.epochs + 1):
        if finished:
            break
        fine_tuning = epoch > args.frozen_epochs
        if optimizer is None or epoch == 1 or epoch == args.frozen_epochs + 1:
            optimizer = make_optimizer(model, args, fine_tuning)

        started = time.time()
        train_loss = run_epoch(model, loaders["train"], loss_fn, optimizer, device)
        logits, labels = predict_logits(model, loaders["val"], device)
        val_f1 = f1_score(labels, logits.argmax(1), average="macro", zero_division=0)
        val_acc = float((logits.argmax(1) == labels).float().mean())
        history.append(
            {
                "epoch": epoch,
                "train_loss": round(train_loss, 4),
                "val_macro_f1": round(val_f1, 4),
                "val_accuracy": round(val_acc, 4),
            }
        )
        print(
            f"epoch {epoch:>2} | loss {train_loss:.4f} | val acc {val_acc:.3f} | "
            f"val macro-F1 {val_f1:.3f} | {time.time() - started:.0f}s"
        )

        if val_f1 > best["f1"]:
            best = {"f1": val_f1, "epoch": epoch, "state": copy.deepcopy(model.state_dict())}
            epochs_without_improvement = 0
            atomic_save(
                {
                    "model": best["state"],
                    "epoch": epoch,
                    "val_macro_f1": val_f1,
                    "classes": list(classes),
                    "config": config,
                    "split_fingerprint": fingerprint,
                },
                state_dir / "best.pt",
            )
        else:
            epochs_without_improvement += 1
        stop_early = fine_tuning and epochs_without_improvement >= args.patience
        atomic_save(
            {
                "model": model.state_dict(),
                "optimizer": optimizer.state_dict(),
                "epoch": epoch,
                "history": history,
                "epochs_without_improvement": epochs_without_improvement,
                "finished": stop_early or epoch == args.epochs,
                "rng": rng_state(),
                "config": config,
                "split_fingerprint": fingerprint,
            },
            state_dir / "last.pt",
        )
        if stop_early:
            print(f"Stopping early: no improvement for {args.patience} epochs.")
            break

    model.load_state_dict(best["state"])
    logits, labels = predict_logits(model, loaders["val"], device)
    temperature = fit_temperature(logits, labels)
    # The detector uses un-augmented training photos for class centres.
    plain_train = DataLoader(
        WoundDataset(split.train, eval_transform),
        batch_size=args.batch_size,
        num_workers=args.workers,
    )
    ood = fit_ood(model, plain_train, loaders["val"], temperature, device)
    metrics = {
        "best_epoch": best["epoch"],
        "val_macro_f1": round(best["f1"], 4),
        "temperature": round(temperature, 3),
        "history": history,
    }
    version = save_checkpoint(
        out_dir / args.model_file,
        model,
        classes,
        temperature,
        metrics,
        split.summary(classes),
        IMAGE_SIZE,
        demo=args.demo,
        arch=args.arch,
        ood=ood.to_dict(),
        task=args.task,
    )
    print(
        f"Saved {version} (best epoch {best['epoch']}, val macro-F1 {best['f1']:.3f}, "
        f"temperature {temperature:.2f})"
    )
    return {"version": version, **metrics}


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Train the VetNexa wound classifier.")
    parser.add_argument("--data-dir", default="data/wounds")
    parser.add_argument(
        "--arch",
        choices=ARCHITECTURES,
        default=DEFAULT_ARCH,
        help="backbone: efficientnet_b0 (default) or the resnet18 baseline",
    )
    parser.add_argument("--output-dir", default="models")
    parser.add_argument(
        "--classes",
        help="comma-separated class folders (default: the wound classes in config.CLASSES)",
    )
    parser.add_argument("--model-file", default="wound-classifier.pt")
    parser.add_argument("--task", default="wound", help="name used in the model version")
    parser.add_argument(
        "--fold",
        type=int,
        default=None,
        help="cross-validation: test on this fold (0 to --folds minus 1) instead of a 15%% split",
    )
    parser.add_argument("--folds", type=int, default=5, help="number of cross-validation folds")
    parser.add_argument("--epochs", type=int, default=25)
    parser.add_argument("--frozen-epochs", type=int, default=3)
    parser.add_argument("--patience", type=int, default=5)
    parser.add_argument("--batch-size", type=int, default=32)
    parser.add_argument("--lr", type=float, default=1e-3)
    parser.add_argument("--workers", type=int, default=0)
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument(
        "--init-from", help="continue from an earlier checkpoint (two-stage training)"
    )
    parser.add_argument(
        "--demo",
        action="store_true",
        help="mark the model as a demonstration model (trained on synthetic images)",
    )
    parser.add_argument("--cpu", action="store_true", help="force CPU even if a GPU is available")
    parser.add_argument(
        "--resume",
        action="store_true",
        help="continue an interrupted run from <output-dir>/training-state/last.pt (same settings)",
    )
    parser.add_argument(
        "--no-pretrained",
        action="store_true",
        help="start from random weights (only for offline tests)",
    )
    return parser.parse_args(argv)


if __name__ == "__main__":
    train(parse_args())
