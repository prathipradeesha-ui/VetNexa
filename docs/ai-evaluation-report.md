# AI Evaluation Report

**VetNexa: A Safety-Aware Multimodal Deep Learning Framework for Veterinary Wound Assessment
Using Reliability-Weighted Evidence Fusion and Uncertainty-Aware Triage**

Pradeesha Baskaran · final evaluation, 21 November 2026

> **Scope of these results.** No dataset yet pairs real dog and cat wound photos with owners'
> answers to symptom questions. Every number in this report comes from the **demonstration
> model**, trained on synthetic drawings, and from **simulated** owner answers. The results
> show whether the _method_ behaves as designed; they are **not** a measure of how well
> VetNexa assesses real wounds. Section 8 sets out how the same evaluation will be repeated on
> real, veterinarian-labelled cases.
>
> **One exception: real photos.** The advisory skin-condition check (section 5.5) was trained
> and tested on **767 real, curated dog and cat photos**. Its results do describe real photos,
> but with the limits in section 7 (labels come from the photo sources, not from a vet).
> Section 5.6 also shows how the demonstration wound model handles 44 real photos: it sets
> every one of them aside.
>
> **Update, 14 Dec 2026.** Since this evaluation, the drawing-based wound model has been
> replaced in the app by an open-wound model trained on real dog and cat photos (see the
> [dataset audit, sections 5f–5g](dataset-audit-and-skin-models.md)). Its own cross-validation
> on real photos is reported there. The triage evaluation in this document has **not yet been
> repeated** with that model, so its numbers describe the earlier model only.

## 1. Aim and questions

The project poster proposes that a wound check should not trust a photo alone. It should
combine the photo with symptom answers, weight each by how reliable it is, and refuse to answer
when the evidence is too weak. The evaluation asks:

1. **Safety:** does reliability-weighted fusion find more urgent cases than a photo-only model
   or an unweighted combination? (primary measure: urgent-case sensitivity)
2. **Robustness:** when the photo is poor or unfamiliar, or the answers are missing, does it
   avoid telling owners that a wound needing a vet is routine?
3. **Honesty:** are confidence values calibrated, and are unfamiliar images recognised
   (out-of-distribution detection)?
4. **Cost:** how often does it abstain ("unable to assess safely") or send owners to a vet
   unnecessarily?

## 2. System evaluated

| Stage             | Implementation                                                                                                                                                         |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Input checks      | OpenCV quality score (sharpness, exposure, size); 8 red flags; questionnaire completeness                                                                              |
| Photo model       | EfficientNet-B0 (ImageNet weights) with a five-class head: abrasion, laceration, puncture, abscess or infection, healthy skin                                          |
| Calibration       | Temperature scaling fitted on the validation set, never below 1 (confidence is only ever softened)                                                                     |
| Unfamiliar images | Energy score and Mahalanobis distance (Ledoit-Wolf covariance), thresholds at the 97.5th percentile of validation photos                                               |
| Symptom evidence  | 7 questions and 23 documented rules combined with a noisy-OR into a risk and a level                                                                                   |
| Fusion            | Photo reliability = quality × familiarity × (0.5 + 0.5 × certainty); answer reliability = completeness; risk = Σ reliability × risk / Σ reliability                    |
| Triage            | Four outcomes (routine, consultation, urgent, unable); safety overrides for red flags, reliable inputs and always-refer wound types; abstention below 0.35 reliability |

Model version: `wound-efficientnetb0-20261121-0936` (demonstration). Baseline backbone:
ResNet-18 trained the same way. Full method: [model card](ai-model.md).

## 3. Data

| Set                 | Content                                                                                                                                                                       |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Training data       | Synthetic drawings of the five classes (`vetnexa_ai.synthetic`), group-aware split                                                                                            |
| Test photos         | **44** held-out drawings: 8 abrasion, 8 laceration, 12 puncture, 8 abscess or infection, 8 healthy skin; never used for training, calibration or thresholds                   |
| Unfamiliar images   | 60 generated non-wound images (patterns, gradients, noise, shapes)                                                                                                            |
| Owner answers       | Simulated from each photo's true class with a fixed, documented protocol                                                                                                      |
| Real data collected | **841** clear, real dog and cat photos (62 verified Mendeley photos plus 779 curated community photos: 474 dog, 305 cat) in 22 skin and wound categories; only 19 show wounds |
| Real data requested | PetWound (290 wound photos of 208 dogs and 82 cats) and clinical photos from a partner clinic                                                                                 |

The real photos are not used for the main wound evaluation because only 19 of them show wounds.
They are used for the separate skin-condition check (section 5.5), and 44 of them for a check
of how the demonstration wound model handles real photos (section 5.6). Every photo was checked for
duplicates, clarity, watermarks and species, and its source and licence are recorded. The data policy and its evidence are in
[services/ai/datasets/README.md](../services/ai/datasets/README.md).

## 4. Method

### 4.1 Photo model

`python -m vetnexa_ai.evaluate` on the 44 test photos: accuracy, balanced accuracy, macro-F1,
per-class precision and recall, confusion matrix, expected calibration error (ECE), coverage
and the **under-triage rate** (a moderate or severe wound shown as minor).

### 4.2 Triage

Every test photo was combined with every answer scenario, three times with different random
answers (seed 7):

| Factor  | Levels                                                                                                                                     |
| ------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| Photo   | _clean_; _degraded_ (Gaussian blur, 38 % darker); _unfamiliar_ (replaced by a non-wound image)                                             |
| Answers | _accurate_ (10 % random); _noisy_ (40 % random); _sparse_ (70 % "not sure"); _none_                                                        |
| Method  | **image only** (baseline); **unweighted fusion** (ablation: equal weights); **reliability-weighted fusion** (proposed, as used in the app) |

That gives 1 320 cases per method. True urgency: healthy skin and grazes → routine; cuts and
punctures → consultation; abscess or infection → urgent.

| Measure                     | Definition                                                                             |
| --------------------------- | -------------------------------------------------------------------------------------- |
| Urgent sensitivity          | Urgent cases shown as _urgent_ (primary measure)                                       |
| Urgent sent to a vet        | Urgent cases shown as urgent, consultation or unable (all tell the owner to see a vet) |
| Needed a vet, shown routine | The most dangerous error                                                               |
| Under- and over-triage      | Outcome less or more urgent than the truth, on assessed cases                          |
| Macro-F1, accuracy          | Over the three urgency levels, on assessed cases                                       |
| Coverage, AURC              | Share of cases assessed; area under the risk–coverage curve                            |

## 5. Results

### 5.1 Photo model

| Measure                      | EfficientNet-B0         | ResNet-18 (baseline) |
| ---------------------------- | ----------------------- | -------------------- |
| Accuracy / balanced accuracy | 100 % / 100 %           | 100 %                |
| Macro-F1                     | 1.000                   | 1.000                |
| ECE after calibration        | 0.167                   | 0.141                |
| Coverage (not "uncertain")   | 81.8 %                  | –                    |
| Accuracy when answered       | 100 %                   | –                    |
| Under-triage                 | 0 % of 28 serious cases | –                    |

Every class has precision and recall 1.00. The synthetic drawings are too easy to separate,
so this test cannot distinguish the two backbones or say anything about real photos.

### 5.2 Triage: overall

The triage figures in 5.2 come from a re-run on the current code on 21 December 2026 (seed 7,
1,320 cases per method). They include the fix in `e5fba1c`, after which a photo that was not used
can no longer make a weak result urgent, and the 18 December rule that a reported open wound
always leads to a vet visit. The scenario tables in 5.3 come from the earlier December re-run.

| Method                              | Urgent sensitivity | Urgent sent to a vet | Needed a vet, shown routine | Under-triage | Over-triage | Macro-F1  | Accuracy   | Coverage | AURC  |
| ----------------------------------- | ------------------ | -------------------- | --------------------------- | ------------ | ----------- | --------- | ---------- | -------- | ----- |
| **Reliability-weighted (proposed)** | **77.1 %**         | 99.2 %               | **2.7 %**                   | **3.3 %**    | 25.7 %      | **0.705** | **71.0 %** | 80.8 %   | 0.321 |
| Unweighted fusion (ablation)        | 68.3 %             | 93.8 %               | 9.4 %                       | 10.3 %       | 27.6 %      | 0.613     | 62.1 %     | 96.7 %   | 0.354 |
| Image only (baseline)               | 41.7 %             | 100 %                | 1.2 %                       | 8.0 %        | 30.7 %      | 0.564     | 61.4 %     | 66.7 %   | 0.163 |

### 5.3 Triage: by scenario

Urgent sensitivity (coverage in brackets):

| Photo / answers     | Reliability-weighted | Unweighted     | Image only     |
| ------------------- | -------------------- | -------------- | -------------- |
| clean / accurate    | 100 % (100 %)        | 100 % (100 %)  | 100 % (100 %)  |
| clean / sparse      | 95.8 % (92.4 %)      | 45.8 % (100 %) | 100 % (100 %)  |
| clean / none        | 100 % (79.5 %)       | 100 % (100 %)  | 100 % (100 %)  |
| degraded / noisy    | 95.8 % (100 %)       | 95.8 % (100 %) | 0 % (0 %)      |
| degraded / sparse   | 25.0 % (32.6 %)      | 25.0 % (100 %) | 0 % (0 %)      |
| degraded / none     | 0 % (0 %)            | 0 % (0 %)      | 0 % (0 %)      |
| unfamiliar / noisy  | 95.8 % (100 %)       | 70.8 % (100 %) | 25.0 % (100 %) |
| unfamiliar / sparse | 25.0 % (50.0 %)      | 8.3 % (100 %)  | 25.0 % (100 %) |
| unfamiliar / none   | 0 % (0 %)            | 25.0 % (100 %) | 25.0 % (100 %) |

An unfamiliar photo is not used (reliability 0). With no answers there is nothing else to go on,
so reliability weighting always gives "unable to assess safely", which still tells the owner to
see a vet.

Share of cases that needed a vet but were shown as routine:

| Photo / answers     | Reliability-weighted | Unweighted | Image only |
| ------------------- | -------------------- | ---------- | ---------- |
| degraded / sparse   | **4.8 %**            | 58.3 %     | 0 %\*      |
| unfamiliar / sparse | **8.3 %**            | 26.2 %     | 3.6 %      |
| unfamiliar / none   | **0 %**              | 3.6 %      | 3.6 %      |
| clean (any answers) | 0 %                  | 0 %        | 0 %        |

\* The image-only method cannot assess degraded photos at all, so it never shows them as anything.

### 5.4 Unfamiliar images and calibration

| Measure                                          | Value     |
| ------------------------------------------------ | --------- |
| AUROC, familiar vs unfamiliar                    | **0.939** |
| False-positive rate at 95 % true-positive rate   | 48.3 %    |
| Unfamiliar images flagged at the app's threshold | 71.7 %    |
| Familiar test photos wrongly flagged             | 11.4 %    |

![Reliability diagram](images/evaluation-reliability-diagram.svg)

![Risk–coverage curves](images/evaluation-risk-coverage.svg)

### 5.5 Skin-condition check on real photos

A second EfficientNet-B0 (`skin-efficientnetb0-20261128-0613`) was trained with the same
script on five classes built from the curated photos: healthy skin (232), ringworm (138),
mange or scabies (137), other fungal infection (101) and dermatitis (159: allergic, flea
allergy, bacterial, hot spot). Split 547 / 110 / 110, stratified; the 110 test photos were
never used for training, calibration or thresholds.

| Measure                                           | Value           |
| ------------------------------------------------- | --------------- |
| Accuracy / balanced accuracy                      | 67.3 % / 61.5 % |
| Macro-F1                                          | 0.621           |
| ECE (temperature 1.05)                            | 0.076           |
| Suggestion rate (confidence ≥ 0.55, not "unsure") | 68.2 %          |
| Accuracy when it gives a suggestion               | 77.3 %          |
| Test photos flagged as unfamiliar                 | 8.2 %           |

| Class            | Precision | Recall | F1   | Test photos |
| ---------------- | --------- | ------ | ---- | ----------- |
| Healthy          | 0.76      | 0.94   | 0.84 | 34          |
| Ringworm         | 0.56      | 0.45   | 0.50 | 20          |
| Mange or scabies | 0.80      | 0.63   | 0.71 | 19          |
| Other fungal     | 0.50      | 0.36   | 0.42 | 14          |
| Dermatitis       | 0.59      | 0.70   | 0.64 | 23          |

Healthy skin is recognised well (32 of 34). Most errors are between the skin diseases:
ringworm, other fungal infections and dermatitis look alike in photos, and vets usually confirm
them with a skin scrape, culture or Wood's lamp. Below 0.55 confidence the app says "not sure"
rather than guessing, which raises accuracy from 67 % to 77 % on the photos it answers.

### 5.6 Wound model on real photos

The demonstration wound model was also tried on **44 real dog and cat photos** from the
community tier: 19 labelled as a wound or injury and 25 as uninjured. The model was not
retrained and no threshold was changed. Each photo was sent to the running AI service (which
stores nothing) four times: with no answers (S0), with mild answers (S1), with concerning
answers (S2: neck, bite, open wound, swelling, pus) and with mild answers plus heavy bleeding
(S3). The figures below are from a run on the current code (December 2026).

**No accuracy can be measured.** No photo has a veterinarian-confirmed wound type, and for 6 of
the 19 "wound" photos no wound is clearly visible at the distance they were taken. Most are
whole-animal photos, not the close-ups the app asks for. The check therefore reports only how
the photos were handled.

| Photo-only check (S0)                              | Wound (19) | Uninjured (25) | All (44)                                                   |
| -------------------------------------------------- | ---------- | -------------- | ---------------------------------------------------------- |
| Rejected as blurry                                 | 1          | 1              | 2                                                          |
| Flagged as unfamiliar (familiarity below 0.5)      | 18         | 24             | 42                                                         |
| **Photo used in the result** (reliability above 0) | **0**      | **0**          | **0 (0 %)**                                                |
| Result                                             | –          | –              | "unable to assess safely" for 42, "retake the photo" for 2 |

- **Familiarity** was far below the 0.5 threshold for every scored photo: median 0.008,
  highest 0.267.
- **The raw wound outputs would have been misleading.** For example, an uninjured animal was
  classed as a puncture wound with 0.99 confidence, and another as an abscess with 0.98. Because
  the unfamiliar-photo check set these photos aside, none of these outputs reached an owner.

| With answers           | Outcome                                                    | Same as the answers alone? |
| ---------------------- | ---------------------------------------------------------- | -------------------------- |
| S1, mild answers       | Routine for 42; "retake the photo" for the 2 blurry photos | Yes, for all 42 assessed   |
| S2, concerning answers | Urgent for 44, including both blurry photos                | Yes, 44 of 44              |
| S3, heavy bleeding     | Urgent for 44                                              | Yes, 44 of 44              |

Across all 176 checks there were no errors, and the photo never changed an outcome. Every
result that was given said the photo was not used, and none described a wound type for it. The
4 "retake the photo" answers give no result, only advice on taking a better photo.

**Skin check on the same photos.** The advisory skin check suggested "healthy" for all 24
scored uninjured photos. On the wound photos it suggested "healthy" 7 times (mostly photos where
no wound is visible), "ringworm" twice and "dermatitis" once (an ear wound, a wound with
maggots and an anal gland abscess). It never changes the triage, but those three suggestions
are not relevant to an injury. Since this run, the skin check is no longer shown when the
answers report an open wound, heavy bleeding or a very deep wound.

### 5.7 Audited real-photo dataset and skin models

The 900-photo audit, the audited nine-class skin model (internal test 81.5 % accuracy, macro-F1 0.765; external verified test 0 of 37), the healthy-skin anomaly check (AUROC 0.81) and the live safety gates are reported in [dataset-audit-and-skin-models.md](dataset-audit-and-skin-models.md).

## 6. Discussion

**Question 1, safety.** Reliability weighting found the most urgent cases: 77.1 % against
68.3 % (unweighted) and 41.7 % (image only), and had the lowest under-triage (3.3 %) and the
highest macro-F1 (0.705). Almost every urgent case (99.2 %) was sent to a veterinarian in some
form. This supports the poster's central claim on synthetic data.

**Question 2, robustness.** The difference is clearest when the evidence is weak. With a
degraded photo and mostly "not sure" answers, unweighted fusion told owners that 58.3 % of
cases needing a vet were routine; reliability weighting did so for 4.8 %. With a clean photo
and sparse answers, unweighted fusion let the vague answers dilute a clear photo (urgent
sensitivity 45.8 %), while reliability weighting kept 95.8 %. Down-weighting unreliable inputs
works as intended.

**Question 3, honesty.** The unfamiliar-image detector separates the two groups well
(AUROC 0.94) but not cleanly: at the app's threshold it catches 72 % of unfamiliar images and
wrongly flags 11 % of real test photos. Both photo models are under-confident on this easy task
(all reliability-diagram bars above the diagonal); because the temperature is never below 1, the
app never overstates confidence.

**Question 4, cost.** Safety is paid for with abstention and caution. Reliability weighting
answered 80.8 % of cases; the rest were "unable to assess safely", mostly where there was
neither a usable photo nor enough answers. Each abstention still tells the owner to see a vet,
so it is a safe failure, but a frequent one. Over-triage is high for every method (26–31 %),
because the symptom rules and the always-refer rules for cuts and punctures lean towards a
consultation. A veterinarian should review those weights.

**AURC.** The image-only method has the best AURC (0.161) only because it answers just the
clean photos, on which it is almost always right; its coverage (66.7 %) and urgent sensitivity
(41.7 %) show why AURC must be read together with coverage.

**Skin check on real photos.** The real-photo model is useful but not reliable enough to
name a condition on its own: 77 % accuracy when it answers, and only 0.42–0.50 F1 for the
fungal classes. This is why it is advisory: it never changes the triage, it is shown below the
main result with a clear "not a diagnosis" note, and it refuses to answer when unsure or when
the photo looks unfamiliar.

**Wound model on real photos.** The demonstration wound model adds nothing on real photos:
all 44 were set aside, 42 as unfamiliar and 2 as blurry. In VetNexa as it runs today, a real
owner's result therefore comes from their answers and the emergency rules alone. This is the
safety design working as intended. The raw model outputs on these photos were often
confidently wrong, and the unfamiliar-photo check stopped every one of them. The photo part of
the triage can only be judged once the model is trained on real, veterinarian-labelled wound
photos.

## 7. Threats to validity

- Synthetic photos and simulated answers. Real photos (fur, lighting, coat colour, phone
  cameras) and real owners' answers will be noisier and correlated in ways the simulation does
  not capture.
- Small test set: 44 photos; each scenario row is based on 44–132 cases, so differences of a
  few percentage points are not meaningful.
- The mapping from wound type to urgency is a simplification; real urgency depends on the
  individual animal.
- Rule weights, class risks and thresholds are the developer's drafts and have not been
  validated by a veterinarian.
- Skin-check labels come from the photo sources (public datasets and case reports), not from a
  veterinarian, and some community photos may be mislabelled. The test set is small (110
  photos, 14–34 per class), so per-class figures can move by ten points or more.
- Near-identical photos of the same animal were removed during curation, but photos from the
  same source can still share a camera, background or lighting, which may flatter the scores.
- The demonstration model reaches 100 % on drawings, so the evaluation cannot show how the
  fusion behaves when the photo model is often wrong, which it will be on real photos.
- The real-photo check (section 5.6) uses 44 photos labelled by their uploaders, not by a
  veterinarian, and they are used for testing only. Most are whole-animal photos rather than
  wound close-ups, and the four answer sets were written for the test, not given by owners.

## 8. Conclusions and next steps

On synthetic data, reliability-weighted evidence fusion behaves as the poster proposed:

- It found more urgent cases than either alternative.
- It was much harder to mislead with poor photos or vague answers.
- When the evidence was too weak, it said so instead of guessing.

The price is more abstentions and frequent caution.

None of this shows real-world performance. Before any clinical use:

1. **Real data.** Obtain PetWound and partner-clinic photos with ethics approval, and have
   veterinarians label the wound type and urgency.
2. **Real answers.** Collect owners' questionnaire answers for the same cases.
3. **Repeat this evaluation** unchanged (`vetnexa_ai.evaluate_triage`) on held-out real cases,
   reporting urgent sensitivity with confidence intervals, and compare EfficientNet-B0 and
   ResNet-18 again.
4. **Clinical review** of the rule weights, class risks and the 0.35 abstention threshold, aiming
   to lower over-triage without losing urgent sensitivity.
5. **Prospective study** comparing VetNexa's outcome with a veterinarian's on new cases, and
   monitoring under-triage in use.

## 9. Reproducing the results

```bash
cd services/ai
python -m vetnexa_ai.synthetic --out data/synthetic --per-class 60
python -m vetnexa_ai.train --data-dir data/synthetic --output-dir models --epochs 6 --demo
python -m vetnexa_ai.train --data-dir data/synthetic --output-dir models/baseline-resnet18 \
  --arch resnet18 --epochs 6 --demo
python -m vetnexa_ai.evaluate --model models/wound-classifier.pt
python -m vetnexa_ai.evaluate_triage --model models/wound-classifier.pt \
  --baseline-model models/baseline-resnet18/wound-classifier.pt --draws 3 --seed 7

# Skin-condition check on the curated real photos (section 5.5)
python -m vetnexa_ai.skin_dataset
python -m vetnexa_ai.train --data-dir data/skin-conditions \
  --classes healthy,ringworm,mange,fungal_infection,dermatitis \
  --output-dir models/skin --model-file skin-classifier.pt --task skin \
  --epochs 20 --frozen-epochs 3 --patience 5
python -m vetnexa_ai.evaluate --model models/skin/skin-classifier.pt \
  --split models/skin/split.json --report-name skin-evaluation
```

Outputs: `reports/evaluation.md`, `reports/skin-evaluation.md`, `reports/triage-evaluation.md` and `.json`, and the two SVG
charts. The scenario tables and further interpretation are in [evaluation.md](evaluation.md).

The real-photo check in section 5.6 is not a script in the repository. It was run by sending
each of the 44 photos to the running service's `/assess` endpoint with the four answer sets
described there, and comparing each outcome with the outcome the answers give on their own.
