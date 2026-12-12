# Final demonstration script

This is a rehearsed path through the wound and skin check. It shows what VetNexa does and is honest about what it cannot do yet.

## Before the demo

1. Start the stack and check the AI service:
   ```bash
   docker compose up -d
   docker compose exec ai python -c "import urllib.request;print(urllib.request.urlopen('http://127.0.0.1:8000/health').read().decode())"
   ```
2. In that health output, expect all of these:
   - `"demoModel": true`, because the wound model is a demonstration model trained on synthetic images;
   - `"skinModelValidated": false`;
   - `"suitabilityCheck": true`.
3. Have three photos ready:
   - a clear dog or cat **skin** close-up;
   - a dog or cat **wound** photo;
   - a **non-pet** picture, for example a document or a screenshot.

## What to say up front

- **Wound model:** a demonstration model trained on synthetic images. On real photos it usually says it _cannot assess the photo safely_, and the result then comes from the owner's answers. The app shows a demo notice.
- **Skin check:** advisory only, and it never changes the triage. Its model is a **research prototype** that has not passed external validation; the app says so.
- **Safety:** none of this is a diagnosis. Emergency signs always lead to "urgent".

## Ready-made demo wound checks (real photos)

Run once on the demo database (safe to repeat; existing cases are skipped):

```bash
docker compose exec api node dist/add-demo-assessments.js
```

It adds two demo pets to the owner account `nimali.perera@example.com` and runs each case through the
normal assessment service and the live AI service, so every stored result is real VetNexa output.
Photos are public domain, CC0 or CC BY-SA, credited in `apps/api/demo-photos/CREDITS.md`.

| Pet         | Photo       | Answers                                                  | Outcome                                                                                              |
| ----------- | ----------- | -------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| Max (dog)   | neck wound  | heavy bleeding (emergency sign), open wound, severe pain | **Urgent**                                                                                           |
| Max (dog)   | leg         | small fresh cut from a sharp object, mild pain           | **Routine**                                                                                          |
| Misty (cat) | face injury | bite or fight, swelling, pus, eating less                | **Urgent**                                                                                           |
| Misty (cat) | neck wound  | none, photo only                                         | **Unable to assess safely**                                                                          |
| Misty (cat) | crusty face | itching, hair loss, scabs for over a week                | **Consult**, plus the skin check "Mange or scabies" and the "Looks different from healthy skin" note |

The demonstration-model notice stays on these results because it is true: the live wound model
was trained on computer-drawn images. Explain that the photo is assessed, judged unfamiliar and set
aside, so the outcome comes from the answers and the emergency rules. That is the safe abstention
part of the design.

## Scenarios

| #   | Steps                                                                                | What should happen                                                                                                                                                                                                                     | Point to show                                                                                     |
| --- | ------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| 1   | **Emergency.** Tick "Difficulty breathing", then add any photo.                      | **Urgent veterinary attention**, even if the photo is poor.                                                                                                                                                                            | Emergency signs always win (safety override).                                                     |
| 2   | **Wound with answers.** Wound photo. Signs: open wound, swelling, pus. Pain: severe. | **Consultation** or **Urgent**. The photo is usually _not used_ (unfamiliar), and the explanation says so. **No skin check** appears.                                                                                                  | Reliability-weighted fusion, explained. The skin check is skipped when an open wound is reported. |
| 3   | **Skin problem.** Skin close-up. Signs: itching, hair loss.                          | A triage result, plus a **Skin check** card with a suggestion or "Not sure", marked _Research prototype_. It **never** says "healthy". If the photo looks unlike healthy skin, it adds a **"Looks different from healthy skin"** note. | Advisory second model, gated to skin cases and labelled honestly.                                 |
| 4   | **Photo only.** Wound photo with no answers.                                         | Triage result, usually "Unable to assess safely". **No skin check.**                                                                                                                                                                   | Cautious abstention. No skin guess without context.                                               |
| 5   | **Not a pet.** Document or screenshot.                                               | "This photo does not look like a dog or cat…" and a request for a new photo.                                                                                                                                                           | Suitability check, with plain-language feedback.                                                  |
| 6   | **Poor photo.** A very dark or blurry photo.                                         | A retake request, with the reason given.                                                                                                                                                                                               | Image quality checks.                                                                             |

## Known limits (state them if asked)

- **Wound classifier:** trained on synthetic images. It has no veterinarian-confirmed real wound labels yet, so 0 real photos are eligible for wound training.
- **Audited 9-class skin model** (`models/skin-audited/`):
  - 81.5% accuracy on its internal test;
  - **0 of 37** on an external test from a different camera.
  - It is not used in the demo.
- **Healthy-skin comparison:** built from healthy photos only. It catches 92% of abnormal skin on the internal test (AUROC 0.81), but also flags about half of healthy photos and most whole-animal photos. It fails on other cameras. It only adds a "see a vet" note to the skin check and never reassures.
- **"Is this an animal?" check:** coarse. It wrongly rejects about 0.4% of real pet photos and stops only about half of non-animal pictures. It does not check that the photo shows skin.
- **Calibration:** can only lower confidence, never raise it. The audited skin model is slightly underconfident.
