# Wound image data

Images are **not stored in Git** (they are large, and photos of animals and their owners' homes
can be personal). Only this guide is committed.

## Folder layout

```
data/wounds/
  abrasion/
  laceration/
  puncture_wound/
  abscess_or_infection/
  healthy_skin/
```

- One folder per class, using exactly these names (see `vetnexa_ai/config.py`).
- JPG, PNG or WebP. At least 224 × 224 pixels; ordinary phone photos are ideal.
- **Several photos of the same wound** must share a prefix followed by two underscores, for
  example `case014__1.jpg`, `case014__2.jpg`. The split keeps them together, so the model is never
  tested on a near-copy of a wound it trained on.
- Exact duplicate files are skipped automatically.

## Labelling

- Each photo should be labelled by, or checked by, a veterinarian. Label the **main** problem
  visible in the photo; leave out photos where the wound type cannot be judged from the image.
- Keep a simple spreadsheet of who labelled each case and any disagreements. It is needed to
  describe label quality in the evaluation.

## Sources, licences and consent

**Policy: verified original data only.** Use only images published by the people who took them
(a research group with a DOI and consent statement) or supplied directly by a veterinary clinic
with owner consent. Community uploads on Kaggle and Roboflow are not used: inspection found
they contain stock and website photos their uploaders do not own. The full record is in
`../datasets/` (see `datasets/README.md`).

| Source | Status |
| --- | --- |
| Mendeley 10.17632/5dbht54kw7.1 (dog skin, CC BY 4.0) | In use: 62 dogs, 4 skin conditions |
| PetWound (208 dogs and 82 cats with real wounds) | Requested from the authors |
| Partner veterinary clinic | Requested. Needs written owner consent, removal of faces, people and house numbers, and university ethics approval |

Results must always be **evaluated on dog and cat photos only**.

## Wikimedia Commons wound search (12 Dec 2026)

To add more real open-wound photos, Wikimedia Commons was searched for 19 dog and cat wound
phrases (`raw/wikimedia-wounds-2026-12/search.py`). Of 779 results, 207 had an open licence and
101 mentioned dogs or cats and were not already in the dataset (`candidates.json`). Small previews
of the 101 were downloaded and every one was checked by eye (`screening.csv`).

**None showed a visible open wound on a dog or cat** (they were paintings, historic and war
photos, objects, other animals, bandaged or healed animals, eye injuries, or a skin disease), so
no full-size photos were downloaded and nothing was added to the dataset. The previews are kept
only as a record of the search.

## Roboflow Universe wound photos (12–13 Dec 2026)

To reach enough real open-wound photos, three openly licensed (CC BY 4.0) Roboflow Universe
datasets were used. Each has its own folder in `raw/` with the download script, a `manifest.csv`
(original name, address, licence, date), the copy check (`dedup_*.json`) and a `screening.csv`
with the decision and reason for every photo looked at.

| Folder in `raw/`                           | Dataset (author)                                   | Looked at | Added (IDs)                         |
| ------------------------------------------ | -------------------------------------------------- | --------- | ----------------------------------- |
| `roboflow-ienbb-injured-animal`            | "injured animal" (project-ienbb)                   | 44        | 21 (VNX-K780 to VNX-K800)           |
| `roboflow-animal-4cgdq-animal-wound`       | "Animal Wound" (animal-4cgdq)                      | 90        | 44 (VNX-K801 to VNX-K844)           |
| `roboflow-ksvss-animal-injury-detection`   | "animal-injury-detection" (Ksvss Workspace)        | 385       | 55 (VNX-K845 to VNX-K899)           |

- Only dogs and cats with a clearly visible open wound were added, in
  `4-reference-skin-collection-community/<species>/wound_injury/`, as community photos whose
  origin is not fully verified. The wounds were checked by eye by the project, **not by a
  veterinarian**.
- Before anything was added, every photo was compared with all photos already held (image
  fingerprints that also catch flipped and rotated copies); copies were skipped. For the
  385-photo set only small previews were fetched first (`previews/`, `candidates.csv`), and full
  photos were downloaded only for the 99 picks.
- `index.csv` and `attribution.csv` were backed up before each addition
  (`*.before-ienbb.csv`, `*.before-animal-wound.csv`, `*.before-ksvss.csv`).
- The Excel documentation workbook was not updated with these rows.
