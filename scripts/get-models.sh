#!/usr/bin/env bash
# Downloads the trained models from the project's GitHub release, checks them and puts them
# where the AI container expects them. Run it once after cloning, before `docker compose up`.
#
#   scripts/get-models.sh                       # latest release of this repository
#   scripts/get-models.sh <url-of-archive>      # a specific archive
set -euo pipefail
cd "$(dirname "$0")/.."

REPO_URL=https://github.com/prathipradeesha-ui/VetNexa
URL="${1:-$REPO_URL/releases/latest/download/vetnexa-models.tar.gz}"
MODELS=services/ai/models
TMP="$(mktemp -d)"
trap 'rm -r "$TMP"' EXIT

echo "Downloading $URL"
curl -fL --retry 3 -o "$TMP/vetnexa-models.tar.gz" "$URL"
if curl -fsL -o "$TMP/archive.sha256" "$URL.sha256"; then
  (cd "$TMP" && sha256sum -c archive.sha256)
fi

tar -xzf "$TMP/vetnexa-models.tar.gz" -C "$TMP"
(cd "$TMP" && sha256sum -c MODELS.sha256)
while read -r _ file; do
  mkdir -p "$MODELS/$(dirname "$file")"
  cp "$TMP/$file" "$MODELS/$file"
done < "$TMP/MODELS.sha256"

echo "Models are in $MODELS. Start or restart the AI service: docker compose up -d ai"
