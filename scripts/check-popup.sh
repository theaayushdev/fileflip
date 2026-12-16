#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
profile=$(mktemp -d)
trap 'rm -rf -- "$profile"' EXIT
export FILEFLIP_SCRIPT="$PWD/scripts/check-popup.js"
export FILEFLIP_NODE="$(command -v node)"
xvfb-run -a node_modules/.bin/electron --user-data-dir="$profile" .
