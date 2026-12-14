# Alignment with the Project Poster

The submitted poster, _A Safety-Aware Multimodal Deep Learning Framework for Veterinary Wound
Assessment Using Reliability-Weighted Evidence Fusion and Uncertainty-Aware Triage_, defines
what VetNexa must deliver. This document maps every poster idea to the system and lists the
work that closes the remaining gaps (stages 19–24 in [project-plan.md](project-plan.md)).

The final AI results are in the [AI evaluation report](ai-evaluation-report.md); how each feature
looks and works is in the [user guide](user-guide.md).

Status: **Done** = implemented and tested · **Partial** = some of it exists · **Planned** = not
built yet · **Not done** = in the proposal but not carried out, with the reason given.

## AI framework (poster sections 4, 6 and 10)

| Poster idea                                              | Status  | In VetNexa now                                                                                                                                                                                              | Work to do                 | Stage |
| -------------------------------------------------------- | ------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------- | ----- |
| Image or photo input (wound / skin)                      | Done    | Photo upload, and the phone camera opens directly in the wound check and emergency mode                                                                                                                     | –                          | 19    |
| Symptoms and context input (species, location, duration) | Done    | Questionnaire: body location, duration, cause, signs, appetite, energy, pain; species from the pet profile                                                                                                  | –                          | 19    |
| Input quality checks: image quality                      | Done    | OpenCV checks; continuous quality score used as part of the photo's reliability                                                                                                                             | –                          | 20    |
| Input quality checks: missing inputs                     | Done    | Unanswered questions listed; completeness is the reliability of the answers                                                                                                                                 | –                          | 20    |
| Input quality checks: red flags                          | Done    | Eight red flags; any one forces urgent attention, even with a poor photo                                                                                                                                    | –                          | 19    |
| Input quality checks: OOD detection                      | Done    | Energy + Mahalanobis detector; unfamiliar photos are not used                                                                                                                                               | –                          | 20    |
| Image model: EfficientNet-B0, calibrated probabilities   | Partial | EfficientNet-B0. The live model is trained on real photos (open wound or not) and is not calibrated (temperature 1.0); the earlier drawing-based model used temperature scaling, with ResNet-18 as baseline | –                          | 20    |
| Symptom and context evidence (rule-weighted)             | Done    | 23 documented rules combined as a noisy-OR into a risk and level                                                                                                                                            | –                          | 19    |
| Reliability-weighted evidence fusion, combined risk      | Done    | risk = Σ reliability × risk / Σ reliability, explained per input                                                                                                                                            | –                          | 20    |
| Uncertainty-aware triage: calibrated confidence          | Partial | Temperature scaling (T ≥ 1) on the earlier model; the live open-wound model has T = 1.0, so its confidence is not calibrated                                                                                | –                          | –     |
| Uncertainty-aware triage: safety overrides               | Done    | Red flags, reliable-input floors; a reliable photo showing an open wound always refers to a vet; "no open wound seen" never lowers the urgency                                                              | –                          | 20    |
| Uncertainty-aware triage: safe abstention                | Done    | Unable to assess safely when overall reliability < 0.35                                                                                                                                                     | –                          | 20    |
| Four triage outcomes                                     | Done    | Routine / monitor · Veterinary consultation recommended · Urgent veterinary attention · Unable to assess safely                                                                                             | –                          | 20    |
| Explanation and history (follow-up)                      | Done    | 'Why this result' with each input's risk, reliability and weight; history list; follow-up check-ins (better, same or worse) on the result and dashboard                                                     | –                          | –     |
| Evaluation: urgent-case sensitivity                      | Done    | Primary metric; 77.1 % (proposed) vs 68.3 % unweighted and 41.7 % image only, on synthetic data                                                                                                             | Repeat on real cases       | 21    |
| Evaluation: macro-F1, per-class recall                   | Done    | `evaluate.py`                                                                                                                                                                                               | –                          | –     |
| Evaluation: calibration and ECE                          | Done    | ECE and a reliability diagram for each backbone                                                                                                                                                             | –                          | 21    |
| Evaluation: selective risk and coverage                  | Done    | Risk–coverage curves and AURC for each method                                                                                                                                                               | –                          | 21    |
| Evaluation: OOD detection                                | Done    | AUROC 0.939, FPR at 95 % TPR 48 % (synthetic)                                                                                                                                                               | Real non-wound images      | 21    |
| Baselines and ablations                                  | Done    | Image only, unweighted and reliability-weighted; EfficientNet-B0 vs ResNet-18                                                                                                                               | Repeat on real cases       | 21    |
| Evaluation on real photos                                | Partial | Open-wound model: grouped 5-fold cross-validation on 701 real photos (81 % of open wounds found, 88 % of other photos cleared). The triage evaluation above has not been repeated with it                   | Repeat with the live model | –     |

### Proposal items not carried out

These appear in the proposal or poster but are not in the system. They are listed so that
nothing is claimed that was not done.

| Proposal idea                             | Status   | Why                                                                                                                                                                                                                                                                                |
| ----------------------------------------- | -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| U-Net wound localisation (segmentation)   | Not done | A segmentation model needs real wound photos with the wound outlined pixel by pixel. The project has no such masks (its 168 real open-wound photos are labelled per photo, not outlined), so a U-Net could not be trained or tested honestly. The model classifies the whole photo |
| Dice and IoU for localisation             | Not done | These measure segmentation and depend on the U-Net and the masks above                                                                                                                                                                                                             |
| Veterinary review of rules and thresholds | Not done | The 23 symptom rules, class risks, triage thresholds and the assistant's articles are the developer's drafts from published sources. No veterinarian has reviewed them yet; this needs a qualified vet's time                                                                      |
| Usability testing with users              | Not done | No sessions with rescuers, owners or vets have been run. It needs participants and, for the university, ethics approval. Automated accessibility checks (axe) are not a substitute                                                                                                 |
| Cost-sensitive decision rules             | Partial  | The triage is deliberately asymmetric: a serious class with ≥ 25 % probability raises the severity, red flags force urgent attention and some wound types always refer to a vet. Training uses class-balanced weights, not a cost matrix. No costs were set with a vet             |

## Application (poster sections 6 and 9)

| Poster idea                                | Status  | In VetNexa now                                                                                                                                                                                                                                                                                                  | Work to do                  | Stage |
| ------------------------------------------ | ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------- | ----- |
| Assess wound: photo + symptom questions    | Done    | Three steps: pet and red flags, symptom questions, photo                                                                                                                                                                                                                                                        | –                           | 19    |
| Triage result with confidence, explanation | Done    | Four outcomes with reliability and per-input explanation                                                                                                                                                                                                                                                        | –                           | 20    |
| Nearby clinics on a map or list            | Partial | Live location on opening, nearest clinic card, radius filter, a map pin the person moves and confirms at street level, call and directions buttons. The Google map of the user and the vets around them needs a Google Maps API key (`VITE_GOOGLE_MAPS_API_KEY`); without one only a single-clinic map is shown | Add a Maps key for the demo | 22    |
| Rescue map, location shared safely         | Done    | Rescue map; exact spot only for reporter, assigned rescuer and admins, about 1 km area for others                                                                                                                                                                                                               | –                           | 22    |
| Web and mobile application                 | Done    | Installable app (PWA) with home-screen shortcuts; camera opens directly on phones; first aid offline                                                                                                                                                                                                            | –                           | 24    |
| Pet owners, rescuers, veterinary services  | Done    | Owner, rescuer, vet and admin roles                                                                                                                                                                                                                                                                             | –                           | –     |

## Technology stack (poster section 8)

| Poster item                 | Status | Notes                                                                            | Stage |
| --------------------------- | ------ | -------------------------------------------------------------------------------- | ----- |
| React + TypeScript          | Done   | `apps/web`                                                                       | –     |
| Node.js + Express           | Done   | `apps/api`                                                                       | –     |
| Python + FastAPI            | Done   | `services/ai`                                                                    | –     |
| PyTorch                     | Done   | Training, calibration, inference                                                 | –     |
| torchvision EfficientNet-B0 | Done   | Default backbone; ResNet-18 kept for comparison                                  | 20    |
| OpenCV                      | Done   | Image quality checks                                                             | –     |
| MySQL + Prisma              | Done   | –                                                                                | –     |
| MinIO storage               | Done   | Private MinIO bucket for photos, built from source; local folder for development | 23    |
| Docker                      | Done   | Full Compose stack                                                               | –     |

## Additions beyond the poster

| Addition                                    | Why                                                                                                                                                                                                                                                                                                                                                                     |
| ------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Emergency mode without an account           | In an emergency nobody should have to register first: nearest clinics, camera wound check (not stored) and rescue reports work signed out                                                                                                                                                                                                                               |
| Floating pet-care assistant                 | Quick questions from any page; emergencies in the chat are redirected to clinics                                                                                                                                                                                                                                                                                        |
| Call and directions buttons on clinics      | One tap to phone a clinic or open Google Maps directions                                                                                                                                                                                                                                                                                                                |
| Live location and nearest clinic            | The clinic and emergency pages find the user on opening and keep the nearest (and nearest open) clinic up to date while they move, on phones and computers                                                                                                                                                                                                              |
| Emergency help offline                      | Saved clinic list with call buttons, a danger-sign check, first-aid guides and rescue reports sent later all work without internet                                                                                                                                                                                                                                      |
| Advisory skin-condition check               | A second model trained on 767 real, curated photos suggests healthy skin, ringworm, mange, fungal infection or dermatitis; never changes the triage (macro-F1 0.62 on 110 test photos)                                                                                                                                                                                  |
| Audited real-photo dataset and safety gates | 900 real dog and cat photos audited for duplicates, licences and same-animal leakage; an audited 9-class skin model (81.5 % internal, 0 % on an external camera, so not deployed); a healthy-skin anomaly check (AUROC 0.81); a suitability check and a gated skin check that never reassures. See [dataset-audit-and-skin-models.md](dataset-audit-and-skin-models.md) |
| Dogs and cats only                          | The whole platform is scoped to the species the AI and knowledge base cover                                                                                                                                                                                                                                                                                             |

## Dataset and ethics (poster section 5)

Done: two clearly separated photo collections (see `services/ai/datasets/README.md`): a
verified tier (62 photos) and a curated community tier (779 photos), each with provenance,
licences and SHA-256 fingerprints recorded, and duplicates, unclear, watermarked and non-dog or
cat photos removed. Uploaded photos are stored without location metadata. 767 of the 841 photos train
the advisory skin check; only 19 of those show wounds. For the open-wound model, more community and openly licensed
wound photos were screened and added (168 open-wound and 533 other photos; see the
[dataset audit](dataset-audit-and-skin-models.md), section 5f); it is now the live photo model.
Still open: veterinarian-confirmed wound labels, more clinic photos (PetWound request, partner
clinic) and approval for any real-world data collection. The full multimodal triage evaluation
still uses synthetic photos and simulated answers, and older results from the drawing-based
demonstration model stay labelled as such.
