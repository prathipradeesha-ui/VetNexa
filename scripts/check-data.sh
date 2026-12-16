#!/usr/bin/env bash
# Counts the records and photos VetNexa has saved, to confirm that data survives a restart.
# Run from the project folder in WSL: bash scripts/check-data.sh
# It only reads. The database password stays inside the database container.
set -euo pipefail
cd "$(dirname "$0")/.."

echo 'Saved records in the database:'
docker compose exec -T db sh -c 'mysql -u"$MYSQL_USER" -p"$MYSQL_PASSWORD" "$MYSQL_DATABASE" --table -e "
  select (select count(*) from User) as users,
         (select count(*) from Pet) as pets,
         (select count(*) from AdoptionListing) as listings,
         (select count(*) from RescueReport) as rescue_reports,
         (select count(*) from WoundAssessment) as wound_checks,
         (select count(*) from Consultation) as consultations" 2>/dev/null'

echo
echo 'Stored photos (MinIO):'
# Only the photo buckets: MinIO's own hidden housekeeping folder (.minio.sys) changes by itself.
docker compose exec -T minio sh -c 'echo "files: $(du -a /data/*/ | grep -c xl.meta)   size: $(du -sch /data/*/ | tail -1 | cut -f1)"'
