#!/usr/bin/env bash
# Packs the trained models the live AI service uses into one archive, with checksums, ready to
# attach to a GitHub release. The models are not kept in git because of their size.
#
#   scripts/package-models.sh            # writes dist/vetnexa-models.tar.gz and .sha256
set -euo pipefail
cd "$(dirname "$0")/.."

MODELS=services/ai/models
FILES=(
  # The live photo model: open wound or not, trained on real dog and cat photos.
  open-wound-check/open-wound-classifier.pt
  # The older drawing-based model, used only when the open-wound model is missing.
  wound-classifier.pt
  skin/skin-classifier.pt
  skin-anomaly/skin-anomaly.pt
  skin-anomaly/efficientnet_b0-imagenet-features.pth
  suitability/resnet18-imagenet.pth
)

for file in "${FILES[@]}"; do
  [[ -f "$MODELS/$file" ]] || { echo "Missing $MODELS/$file" >&2; exit 1; }
done

mkdir -p dist
(cd "$MODELS" && sha256sum "${FILES[@]}") > dist/MODELS.sha256
tar -czf dist/vetnexa-models.tar.gz -C "$MODELS" "${FILES[@]}" -C "$PWD/dist" MODELS.sha256
(cd dist && sha256sum vetnexa-models.tar.gz > vetnexa-models.tar.gz.sha256)

echo "Wrote dist/vetnexa-models.tar.gz ($(du -h dist/vetnexa-models.tar.gz | cut -f1))"
echo "Attach it and dist/vetnexa-models.tar.gz.sha256 to a GitHub release."
