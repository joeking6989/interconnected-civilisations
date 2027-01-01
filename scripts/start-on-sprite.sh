#!/usr/bin/env bash
# Starts the built game as a Sprite service. See docs/sprite.md.
set -euo pipefail
cd "$(dirname "$0")/.."
export APP_MODE=production HOST=0.0.0.0 PORT=8080
export DATA_FILE="${DATA_FILE:-$HOME/holobiont-data/holobiont.sqlite}"
export GUIDE_REF="${GUIDE_REF:-build/entry}"
exec npm start
