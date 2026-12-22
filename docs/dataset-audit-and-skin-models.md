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
| Clinical                  | VNX-C         | –      | PetsVcare Animal Hospital (Dr Sumith)                           | Preliminary AI-assisted, not veterinary-verified     |
| Supplementary wound       | VNX-P01–P37   | 37     | Openly licensed photos (CC0, CC BY, CC BY-SA, public domain)    | Preliminary AI-assisted, not veterinary-verified     |
| Reference skin, verified  | VNX-V001–V062 | 62     | Published research dataset (CC BY 4.0) with a consent statement | From the original dataset                            |
| Reference skin, community | VNX-K001–K779 | 779    | Community-shared collections                                    | From the original dataset; origin not fully verified |

Each photo is stored as `<ID>_<species>_<what it shows>.jpg` and linked to its original file, so nothing is duplicated. The folder also holds:

- `index.csv`, which lists every photo;
- `attribution.csv`, which gives the source, author, licence and required credit for each photo;
- `VetNexa-Dataset-Documentation-900.xlsx`, the workbook version of the same information.

**Veterinary review.** Dr Sumith reviewed and approved the clinical and supplementary wound photos **for use**, as reported by the project owner. This is approval for use, not an individual clinical diagnosis. **No photo has a veterinarian-confirmed wound label.** On 12 Dec 2026 the project owner reported that Dr Sumith also approved the clinical photos **for model training**; before that they were kept out of training and used only for testing. On 22 Dec 2026 he confirmed in writing that the clinical photos may be used in the project, the thesis and academic presentation; that message did not mention model training. No written permission from the animals’ owners is held.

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

## 5. Real-photo injury model (trained, not deployed)

- **Purpose:** a two-class model (`visible_injury` or `healthy_skin`) trained only on real photos. The data was 43 openly licensed and community injury photos from 37 animals, and 231 healthy-skin or uninjured photos. Clinic photos were left out because there is no training consent.
- **Training:** EfficientNet-B0 with leak-proof animal groups. Best epoch 10, validation macro-F1 0.826. Files: `models/injury-real/`, `reports/injury-real/evaluation.json`.
- **Internal test (39 unseen photos):** accuracy 84.6 %, AUROC 0.879. Visible injury: recall 0.67 (4 of 6), precision 0.50. Healthy skin: recall 0.88.
- **Clinic photos (never used for training):** almost all wound photos were called injuries. But most non-wound conditions were also called injuries, and so were 24 of 26 healthy photos from another camera.
- **Decision:** the pass criteria were fixed before the results were seen: injury recall ≥ 0.80, healthy recall ≥ 0.85 and clinic wound recognition ≥ 0.70. The model failed the injury-recall criterion and mostly detects "unusual photo" rather than injury, so it was **not connected**. The live app keeps the demonstration wound model and its honest notice.

### 5a. Second real-photo injury model (12 Dec 2026, trained, not deployed)

- **Data added:** the clinic photos approved for training by Dr Sumith (reported by the project owner): wound or abscess photos as injuries, and photos with no skin wound (eye, mouth, lumps, no visible wound) as "no visible injury". The 62 verified skin photos from another camera were also added as "no visible injury", to stop the model treating an unfamiliar camera as an injury. Uncertain clinic photos were left out. Total: 51 injury and 303 no-injury photos, split by animal.
- **A mistake found and fixed:** in the first run the 62 verified photos had no animal ID and were treated as one animal, so all of them landed in the test set and the model never learned from them (test accuracy 8.7 %). That run was discarded; its log is kept. Each of those photos now counts as its own animal.
- **Pass rule, fixed before the results:** injury recall ≥ 0.80 and no-injury recall ≥ 0.85 on the internal test, and at most 30 % of unseen non-wound skin-condition photos called injuries. The earlier clinic-photo check could not be repeated, because those photos are now in training.
- **Results (model `injury-efficientnetb0-20261211-2042`, best epoch 6):** internal test of 51 photos, accuracy 90.2 %; injuries found 6 of 7 (recall 0.86, precision 0.60); no-injury photos cleared 40 of 44 (recall 0.91). But on 529 unseen community skin-condition photos, **81.5 % were called injuries** (ringworm, mange, fungal infection and dermatitis most often).
- **Decision:** it passes the first two checks but **fails the third**: it treats almost any abnormal-looking skin as an injury. It was **not connected**, and the demonstration notice stays. The internal test has only 7 injury photos, so even its good recall is uncertain. Next step: train with non-wound skin conditions as negatives and test on skin photos held out from training, and add veterinarian labels.

### 5b. Open-wound model with the corrected dataset (12 Dec 2026, trained, not deployed)

The dataset correction plan was carried out before this run. Nothing original was changed;
the new files sit beside `index.csv` (`labels-v2.csv`, `groups-v2.csv`, `needs-review.csv`),
built by `vetnexa_ai/open_wound_data.py`.

- **Two separate labels per photo** (open wound yes / no / unsure; skin: healthy, a named
  condition, or not assessable). Ringworm, mange, dermatitis and other skin conditions are never
  open wounds. Abscesses, "uninjured", hot spots and near-identical photos with different labels
  went to **Needs review** (62 photos), left out until a veterinarian checks them.
- **Animal groups** from the clinic and supplementary records, the research photos' original case
  names, and every near-identical pair (868 groups). Community photos have no animal records, so
  their independence is assumed.
- **Training pool:** 47 open-wound photos and 525 without one (230 healthy skin, 295 skin
  conditions from both cameras). Half of the community skin-condition groups (260 photos) were
  kept out of training completely.
- **Evaluation:** grouped 5-fold cross-validation, so every photo is tested once by a model that
  never saw it; the leakage audit was clean on all five folds. Pass rules unchanged.

| Check (fixed before the results)        | Rule   | Result (95% interval)                 | Pass |
| --------------------------------------- | ------ | ------------------------------------- | ---- |
| Open wounds found                       | ≥ 0.80 | **0.60** (28 of 47; 0.45–0.72)        | ❌   |
| "No open wound" correct                 | ≥ 0.85 | **0.90** (472 of 525; 0.87–0.92)      | ✅   |
| Held-out skin conditions called a wound | ≤ 0.30 | **0.14** (mean of 5 folds; 0.10–0.19) | ✅   |

Open-wound precision was 0.35 (28 of 81). Healthy skin was cleared 89 % of the time. By source,
the clinic wounds were found 3 of 4 times, the openly licensed ones 14 of 24 and the community
ones 11 of 19.

- **What improved:** the skin-condition false alarms fell from 81.5 % (section 5a) to 14 %, so
  the model no longer treats every abnormal skin photo as a wound. This shows the corrected labels
  and the two-camera skin examples work.
- **What still fails:** it finds only about 60 % of open wounds. With 47 wound photos (about 31 in
  each training fold) there are too few examples to learn what an open wound looks like.
- **Decision:** not connected. The demonstration notice stays. The models and the report are in
  `models/open-wound/` and `reports/open-wound/cv-evaluation.json`. The final all-data model
  was not trained, because it is only needed after a pass.
- **What would fix it:** more open-wound photos (at least 150 from 100 or more animals, ideally
  from the clinic camera) and a veterinarian's review of the 62 Needs-review photos. The pipeline
  (labels, groups, leakage audit, cross-validation, evaluation) is ready to rerun as soon as they
  arrive.

### 5c. Clinic photo labels (12 Dec 2026)

Dr Sumith (PetsVcare Animal Hospital) approved the clinic photos for use and training and
asked the project to label them using reference sources; the project owner reports that he also
agreed to be named. Each photo was looked at and labelled with the condition it shows and the
veterinary reference topic used (`clinic-labels-v2.csv`, beside `index.csv`; the photos stay
private and are not in the repository). These are project labels, **not individual veterinary
diagnoses**.

| Category                           | Photos | Used for                                        |
| ---------------------------------- | ------ | ----------------------------------------------- |
| Open wound                         | Some   | open-wound examples                             |
| No open wound: lumps and swellings | Some   | "no open wound" examples from the clinic camera |
| Not a skin photo: mouth and eye    | Some   | neither task                                    |

With these labels the open-wound pool has 48 open-wound and 533 "no open wound" photos, and
**Needs review** falls from 62 to 44 (none of them clinic photos). The model results in 5b were
measured before these labels were added; the pipeline can be rerun with them.

### 5d. Open-wound model retrained with the clinic labels (12 Dec 2026, not deployed)

The same pipeline and the same pass rules as 5b, now with the clinic photos labelled by the
project (5c): 48 open-wound and 533 "no open wound" photos, grouped 5-fold cross-validation, leakage
audit clean on all folds, 260 skin-condition photos kept out of training.

| Check (fixed before the results)        | Rule   | 5b (before the labels) | 5d (with the labels)             | Pass |
| --------------------------------------- | ------ | ---------------------- | -------------------------------- | ---- |
| Open wounds found                       | ≥ 0.80 | 0.60 (28 of 47)        | **0.65** (31 of 48; 0.50–0.77)   | ❌   |
| "No open wound" correct                 | ≥ 0.85 | 0.90                   | **0.88** (469 of 533; 0.85–0.91) | ✅   |
| Held-out skin conditions called a wound | ≤ 0.30 | 0.14                   | **0.15** (0.11–0.20)             | ✅   |

Precision was 0.33 (31 of 95); healthy skin was cleared 89 % of the time. By source, open wounds
were found 14 of 19 times in the community photos and 14 of 24 in the openly licensed ones. Clinic
photos are included in the totals and not reported separately.

- **Result:** open-wound recall improved a little (0.60 → 0.65) but is still below the 0.80 rule,
  so the model was **not connected** and the demonstration notice stays. The final all-data model
  was not trained, because it is only needed after a pass.
- **Why:** about 32 wound photos per training fold is too few. The interval (0.50–0.77) shows the
  model is better than before but not reliable enough for a safety-related decision.
- **What would fix it:** more real open-wound photos, ideally 150 or more from 100 or more animals.

### 5e. Decision threshold chosen on validation photos (12 Dec 2026, not deployed)

The 5d models were not retrained. Instead each fold's decision threshold was chosen on that
fold's **validation** photos only, by a rule fixed before the test results were seen: the highest
threshold whose validation open-wound recall is at least 0.80. The pass rules were not changed.
Thresholds by fold: 0.23, 0.65, 0.36, 0.39 and 0.26.

| Check                                   | Rule   | 5d (threshold 0.5) | 5e (validation thresholds)     | Pass |
| --------------------------------------- | ------ | ------------------ | ------------------------------ | ---- |
| Open wounds found                       | ≥ 0.80 | 0.65               | **0.77** (37 of 48; 0.64–0.87) | ❌   |
| "No open wound" correct                 | ≥ 0.85 | 0.88               | **0.63** (336 of 533)          | ❌   |
| Held-out skin conditions called a wound | ≤ 0.30 | 0.15               | **0.39**                       | ❌   |

- **Result:** a lower threshold finds more wounds (all 5 clinic wounds, 37 of 48 in total) but
  still not 80 %, and it raises false alarms sharply: 31 % of healthy skin and 39 % of skin
  conditions are called wounds, and precision falls to 0.16. It fails all three rules, so it was
  **not connected**.
- **What it shows:** the model cannot separate open wounds from other skin well enough at any
  threshold. Moving the threshold only trades missed wounds for false alarms; the limit is the
  amount of real wound data (about 32 wound photos per fold), not the setting.

### 5f. More real open-wound photos, and a pass (13 Dec 2026, connected as an advisory check)

The 5e result showed that the limit was the number of wound photos. More openly licensed dog and
cat wound photos were therefore collected from three Roboflow Universe datasets (all CC BY 4.0;
each photo is credited in `attribution.csv`):

| Source (Roboflow Universe)                  | Looked at      | Added | Not used, main reasons                                                        |
| ------------------------------------------- | -------------- | ----- | ----------------------------------------------------------------------------- |
| "injured animal" (project-ienbb)            | 44             | 21    | other animals, already held, unclear                                          |
| "Animal Wound" (animal-4cgdq)               | 90             | 44    | already held, repeats, species unclear, skin-condition-like, eye, stitches    |
| "animal-injury-detection" (Ksvss Workspace) | 385 (previews) | 55    | other animals, stock watermarks, already held, no clear wound, eye, close-ups |

- **How photos were chosen:** each one was looked at by the project (not by a veterinarian).
  Only dogs and cats with a clearly visible open wound were added; possible skin conditions, eye
  injuries, stitched or bandaged wounds and close-ups where the species could not be told were
  left out. Every decision is recorded in the source folder's `screening.csv`.
- **No copies:** every new photo was compared with all 17,000+ photos already held, using
  image fingerprints that also catch flipped and rotated copies. Copies and repeats were not
  downloaded or not added. For the largest set only small previews were fetched first, and full
  photos were downloaded only for the 99 picks.
- **Labels and groups:** the new photos are community photos (`trust_level` says the origin is
  not fully verified and the wound was checked by eye by the project). Photos of the same animal
  (video frames, repeated shots) share an animal group, so they never sit on both sides of a
  split.

The same pipeline, the same grouped 5-fold cross-validation, the same fixed 0.5 threshold and
the same three rules as 5b were used each time. The leakage audit was clean on every fold.

| Check (fixed before the results)        | Rule   | 5d (48 wounds) | v3 (69) | v4 (113) | **v5 (168 wounds)**              | Pass |
| --------------------------------------- | ------ | -------------- | ------- | -------- | -------------------------------- | ---- |
| Open wounds found                       | ≥ 0.80 | 0.65           | 0.52    | 0.73     | **0.81** (136 of 168; 0.74–0.86) | ✅   |
| "No open wound" correct                 | ≥ 0.85 | 0.88           | 0.90    | 0.87     | **0.88** (469 of 533; 0.85–0.91) | ✅   |
| Held-out skin conditions called a wound | ≤ 0.30 | 0.15           | 0.16    | 0.19     | **0.19** (0.15–0.25)             | ✅   |

In v5, precision was 0.68 (136 of 200) and healthy skin was cleared 93.5 % of the time. By
source, open wounds were found 118 of 139 times in the community photos and 14 of 24 in the openly
licensed ones. Clinic photos are included in the totals and not reported separately.

- **Decision:** v5 passes all three rules, so one model was trained on the whole pool (with the
  usual validation split) and connected to the app as an **advisory open-wound check**
  (`vetnexa_ai/open_wound_check.py`, `models/open-wound-check/`). It never changes the triage,
  and when it sees no wound it says this does not rule one out. Every result is marked
  `validated: false` and shown as a research prototype.
- **Limits, stated plainly:** recall only just clears the rule and its 95 % interval starts at
  0.74; most wound photos are community photos picked by the project, not confirmed by a
  veterinarian; there are only 5 clinic wound photos; and no external test set exists.
- **Held-out test of the live model (measured 18 Dec 2026, rechecked 19 Dec 2026):** on the 100 test
  photos kept out of training, 19 of 24 open wounds were found (0.79; 95 % interval 0.60–0.91) and
  69 of 76 other photos were cleared (0.91; 0.82–0.95), precision 0.73. Four of the five missed
  wounds scored between 0.30 and 0.50.
- **Where the wound photos come from:** 120 of the 168 come from three injury-detection datasets on
  Roboflow Universe, and the openly licensed photos, which look most like an owner's own photos,
  were found only 14 of 24 times (0.58).
- **Label conflict:** 11 photos labelled dermatitis in their source dataset show raw, red sores on
  the legs and paws and count as "no open wound" (10 in training, 1 in the test set), while similar
  raw sores from other sources count as "open wound". The four photos labelled hot spot were set
  aside for review, as described in section 5b.

### 5g. The real-photo model replaces the drawing-based model (14 Dec 2026)

The wound-type model (`wound-efficientnetb0-20261121-0936`) was trained on drawn images, and
no real wound-type labels exist to retrain it (section 5f collected wound photos labelled only
"open wound", not by type). It was therefore **removed from the live app**. The v5 open-wound
model is now the photo model, with these fixed rules (`triage.py`, `config.py`):

- **Open wound seen:** the photo counts with its usual reliability, and a reliable open-wound
  photo always recommends a vet (it is in `always_refer`). Calm answers cannot lower it to
  routine care.
- **Open wound not confirmed:** the photo is **not used** (reliability 0), because the model
  misses about one wound in five. The result comes from the answers and the safety rules; with
  no answers it is "unable to assess", never "routine". The guidance says a wound is not ruled
  out, and since 18 Dec 2026 scores from 0.30 up to 0.5 are shown as "could not tell".
- **Skin problems:** when the photo check does not confirm an open wound and the advisory skin check
  names a condition, the headline says so; the urgency still comes from the answers.
- **Unchanged:** emergency signs always give "urgent"; poor or unsuitable photos are rejected.

The app no longer names wound types (cut, bite, burn) from the photo; a possible problem comes
from the open-wound check, the skin check and the owner's answers. The demonstration notice is
only shown for older results made with the drawing-based model. The drawing-based model stays
in the repository as a documented fallback (used only if no open-wound model exists).

- **Files:** `models/open-wound-v3`, `-v4`, `-v5` (folds and the final model),
  `reports/open-wound/cv-evaluation-v3.json`, `-v4.json`, `-v5.json`, and the logs in
  `data/open-wound/`.

## 6. Safety controls in the live app

| Control              | Where                               | Effect                                                                                                                                                                                                    |
| -------------------- | ----------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Suitability check    | `vetnexa_ai/suitability.py`         | A photo with almost no "animal" content (ImageNet animal share below 0.05) is handled like a poor photo. It wrongly rejects 0.4 % of real pet photos and stops about half of clearly non-animal pictures. |
| Skin-check gate      | `service.py`, `skin_check_allowed`  | The skin check runs only when the owner reports a skin sign, the photo passed the quality and suitability checks, and no open wound was reported.                                                         |
| No false reassurance | `service.py`, `never_reassure`      | A "healthy skin" suggestion is never shown.                                                                                                                                                               |
| Validation label     | `skin_check.py`                     | Every skin result carries `validated: false`, and the app shows "Research prototype".                                                                                                                     |
| Emergency override   | `triage.py`, `fuse`                 | Emergency signs always give "urgent", even when the photo is unsuitable.                                                                                                                                  |
| Open-wound check     | `open_wound_check.py`, `service.py` | Advisory only: it never changes the triage; "not seen" always says a wound is not ruled out and shows no percentage; marked `validated: false` and shown as a research prototype.                         |

## 7. Live configuration at submission

| Component                  | Model                                                                                                        |
| -------------------------- | ------------------------------------------------------------------------------------------------------------ |
| Photo model                | `open-wound-efficientnetb0-20261212-2011` (v5, real photos; section 5g)                                      |
| Skin check                 | `skin-efficientnetb0-20261128-0613` (earlier 5-class model, not audited, marked as not externally validated) |
| Open-wound check panel     | Same v5 model; shows its answer and limits (not externally validated)                                        |
| Drawing-based wound model  | `wound-efficientnetb0-20261121-0936`, **not used** (fallback only if the photo model is missing)             |
| Suitability check          | ImageNet ResNet-18                                                                                           |
| Healthy-skin anomaly check | Section 4                                                                                                    |

## 8. What is still needed

- **Labels:** veterinarian-confirmed wound labels for the 59 wound-collection photos. Without them, no real wound model can be trained or tested.
- **Consent:** written owner and clinic consent for training on clinical photos.
- **Wound data:** about 30 animals per wound class.
- **Skin data:** cat photos, and photos from more cameras, before any skin model can be called validated.
- **Open-wound labels:** a veterinarian's decision on raw, licked sores and hot spots, so they are labelled the same way everywhere.
- **Open-wound photos:** more openly licensed close-up photos of leg and paw sores and grazes, then retraining and a new evaluation.

## Evidence files

- `services/ai/data/vetnexa-dataset/audit/`: `AUDIT-REPORT.md`, `audit_per_photo.csv`, `audit_summary.json`, `confirmed_links.json`
- `services/ai/data/skin-audited/`: `split.json`, `split_records.csv`, `split_audit.json`, `training.log`
- `services/ai/reports/skin-audited/`: `internal-test.md`, `external-test.md`, `evaluation-summary.json`
- `services/ai/reports/skin-anomaly/evaluation.json`

These folders are excluded from Git because they hold photos and large files. Keep a copy with the submission.
