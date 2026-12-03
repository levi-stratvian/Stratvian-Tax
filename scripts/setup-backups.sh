#!/usr/bin/env bash
# Turns on Firestore's safety nets for the planner database. Run once after the database exists.
#   PROJECT=your-project DATABASE='(default)' bash scripts/setup-backups.sh
set -euo pipefail
: "${PROJECT:?Set PROJECT to the Google Cloud project id}"
DATABASE="${DATABASE:-(default)}"

# Point-in-time recovery: read or restore the database as it was at any minute in the last 7 days.
gcloud firestore databases update --project="$PROJECT" --database="$DATABASE" --enable-pitr

# Delete protection: the database can't be deleted until this is switched off.
gcloud firestore databases update --project="$PROJECT" --database="$DATABASE" --delete-protection

# Scheduled backups: daily kept 7 days, weekly (Sunday) kept 14 weeks.
gcloud firestore backups schedules create --project="$PROJECT" --database="$DATABASE" --recurrence=daily --retention=7d
gcloud firestore backups schedules create --project="$PROJECT" --database="$DATABASE" --recurrence=weekly --day-of-week=SUN --retention=14w

gcloud firestore backups schedules list --project="$PROJECT" --database="$DATABASE"
