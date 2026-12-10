# Real-photo dataset, audit and skin models

This document records the final stage of the AI work. It covers:

- building and auditing one dataset of 900 real dog and cat photos;
- training an audited skin-condition model and testing it on two test sets;
- a healthy-skin anomaly check built without wound labels;
- the safety controls that decide when a skin result may be shown.

All numbers come from the files listed at the end. Nothing here is a clinical validation.

## 1. Dataset (`services/ai/data/vetnexa-dataset/`)

| Collection                | IDs           | Photos | Source                                                          | Labels                                               |
| ------------------------- | ------------- | ------ | --------------------------------------------------------------- | ---------------------------------------------------- |
| Clinical                  | VNX-C01–C22   | 22     | A partner veterinary clinic (Sri Lanka)                          | Preliminary AI-assisted, not veterinary-verified     |
| Supplementary wound       | VNX-P01–P37   | 37     | Openly licensed photos (CC0, CC BY, CC BY-SA, public domain)    | Preliminary AI-assisted, not veterinary-verified     |
| Reference skin, verified  | VNX-V001–V062 | 62     | Published research dataset (CC BY 4.0) with a consent statement | From the original dataset                            |
| Reference skin, community | VNX-K001–K779 | 779    | Community-shared collections                                    | From the original dataset; origin not fully verified |

Each photo is stored as `<ID>_<species>_<what it shows>.jpg` and linked to its original file, so nothing is duplicated. The folder also holds:

- `index.csv`, which lists every photo;
- `attribution.csv`, which gives the source, author, licence and required credit for each photo;
- `VetNexa-Dataset-Documentation-900.xlsx`, the workbook version of the same information.

**Veterinary review.** The partner veterinarian reviewed and approved the 59 clinical and supplementary wound photos **for use**, as reported by the project owner. This is approval for use, not an individual clinical diagnosis. **No photo has a veterinarian-confirmed wound label.**

## 2. Quality audit (`audit/AUDIT-REPORT.md`)

- **Records:** all 900 records match readable files and their original checksums.
- **Duplicates:** no exact duplicates. Three repeated community pairs were confirmed by eye and kept in the same animal group (VNX-K221/K229, K227/K651, K528/K534); K227/K651 also carry conflicting labels. Automatic perceptual and feature-based duplicate checks gave many false matches, so every match was confirmed visually.
- **Same animal across collections:** VNX-P09 and VNX-K778 show the same dog and share one animal group.
- **Leak-proof grouping:** photos are grouped by animal (878 groups), and every group stays in a single split.
- **Privacy:** the vehicle number plate in VNX-P09 is pixelated in the workbook and in `presentation/`.
- **Eligibility:**

| Use                    | Photos | Reason                                 |
| ---------------------- | ------ | -------------------------------------- |
| Training or validation | 836    | Verified 62 and community 774          |
| Test                   | 62     | Verified photos only                   |
| Wound-model training   | **0**  | No veterinarian-confirmed wound labels |

## 3. Audited skin-condition model (`models/skin-audited/`)

- **Classes:** the nine species-specific classes with at least 30 eligible animal groups: dog and cat healthy skin, mange, ringworm and fungal infection, plus dog dermatitis.
- **Data:** 638 community photos, split 454 / 92 / 92 (70/15/15) with whole animal groups kept together. All 21 split checks passed: no shared animal group, no wound photo and no verified photo in the training pool.
- **Training:** EfficientNet-B0 with ImageNet weights, a frozen backbone for 3 epochs, then fine-tuning. Training stopped early at epoch 23, and the best epoch (18) reached validation macro-F1 0.767. A checkpoint is saved after every epoch and training can resume.

| Test set                                                              | Photos | Accuracy                       | Macro-F1              |
| --------------------------------------------------------------------- | ------ | ------------------------------ | --------------------- |
| Internal (same sources, never used for training or tuning)            | 92     | **81.5 %** (95 % CI 72.8–89.1) | **0.765** (0.65–0.85) |
| External (verified photos, different multispectral camera, 2 classes) | 37     | **0 %**                        | 0.00                  |

- **Weak classes:** cat fungal infection (F1 0.40) and cat mange (0.60). In 7 of 92 internal photos, diseased skin was called healthy.
- **No transfer to the other camera:** the model does not carry over to a very different camera, so it is **not used in the live app**.
- **Calibration:** temperature scaling made no change. The model is slightly underconfident, and the calibration routine only lowers confidence (T ≥ 1).

## 4. Healthy-skin anomaly check (`models/skin-anomaly/`)

- **Method:** built only from 147 healthy-skin training photos, with no wound or condition labels. It uses ImageNet EfficientNet-B0 features and a Mahalanobis distance to typical healthy skin. The threshold was chosen on the validation split to catch at least 90 % of abnormal skin.
- **Internal test (92 photos):**
  - AUROC 0.805 (95 % CI 0.70–0.90);
  - 92 % of abnormal skin flagged;
  - 53 % of healthy skin correctly passed.
- **Other photo sets:** it flagged 82 % of real wound photos and 84 % of community injury photos. It also flagged 80 % of whole-animal photos, and it fails on the other camera (AUROC 0.46).
- **In the app:** it only adds a "looks different from healthy skin, a vet should check it" note to the skin check. It never reassures and never changes the triage.

## 5. Safety controls in the live app

| Control              | Where                              | Effect                                                                                                                                                                                                    |
| -------------------- | ---------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Suitability check    | `vetnexa_ai/suitability.py`        | A photo with almost no "animal" content (ImageNet animal share below 0.05) is handled like a poor photo. It wrongly rejects 0.4 % of real pet photos and stops about half of clearly non-animal pictures. |
| Skin-check gate      | `service.py`, `skin_check_allowed` | The skin check runs only when the owner reports a skin sign, the photo passed the quality and suitability checks, and no open wound was reported.                                                         |
| No false reassurance | `service.py`, `never_reassure`     | A "healthy skin" suggestion is never shown.                                                                                                                                                               |
| Validation label     | `skin_check.py`                    | Every skin result carries `validated: false`, and the app shows "Research prototype".                                                                                                                     |
| Emergency override   | `triage.py`, `fuse`                | Emergency signs always give "urgent", even when the photo is unsuitable.                                                                                                                                  |

## 6. Live configuration at submission

| Component                  | Model                                                                                                               |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| Wound model                | `wound-efficientnetb0-20261121-0936` (demonstration model trained on synthetic images; labelled as such in the app) |
| Skin check                 | `skin-efficientnetb0-20261128-0613` (earlier 5-class model, not audited, marked as not externally validated)        |
| Suitability check          | ImageNet ResNet-18                                                                                                  |
| Healthy-skin anomaly check | Section 4                                                                                                           |

## 7. What is still needed

- **Labels:** veterinarian-confirmed wound labels for the 59 wound-collection photos. Without them, no real wound model can be trained or tested.
- **Consent:** written owner and clinic consent for training on clinical photos.
- **Wound data:** about 30 animals per wound class.
- **Skin data:** cat photos, and photos from more cameras, before any skin model can be called validated.

## Evidence files

- `services/ai/data/vetnexa-dataset/audit/`: `AUDIT-REPORT.md`, `audit_per_photo.csv`, `audit_summary.json`, `confirmed_links.json`
- `services/ai/data/skin-audited/`: `split.json`, `split_records.csv`, `split_audit.json`, `training.log`
- `services/ai/reports/skin-audited/`: `internal-test.md`, `external-test.md`, `evaluation-summary.json`
- `services/ai/reports/skin-anomaly/evaluation.json`

These folders are excluded from Git because they hold photos and large files. Keep a copy with the submission.
