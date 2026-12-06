#!/usr/bin/env bash
# Download the two raw player dumps the data build reads.
#
# They are third-party community datasets (~24 MB together) and are not committed,
# so run this once before `python3 -I tools/build_data.py`.
set -euo pipefail
cd "$(dirname "$0")/raw"

echo "FC 27 — EA public ratings snapshot (edition fc27, 2026-09-12)…"
curl -fsSL -o fc27_players.csv \
  "https://raw.githubusercontent.com/LakshmiKanth11/EA_FC_ANALYSIS/HEAD/EA_FC_PLAYERS_DATASET_AND_%20DASHBOARD/data/players.csv"

echo "FIFA 18 — sofifa scrape (Sept 2017)…"
curl -fsSL -o fifa18_players.csv \
  "https://raw.githubusercontent.com/kevinheavey/fifa18-even-more-player-data/HEAD/data/final/current/complete.csv"

echo "Club crests and nation flags from EA's ratings API…"
python3 -I ../harvest_badges.py

wc -l fc27_players.csv fifa18_players.csv
echo "Done. Now run: python3 -I tools/build_data.py"
