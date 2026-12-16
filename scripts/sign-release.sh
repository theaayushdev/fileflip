#!/bin/bash
set -euo pipefail
artifact=${1:?Supply a release file}
key=${2:?Supply the path to an Ed25519 signing key}
digest=$(mktemp)
trap 'rm -f -- "$digest"' EXIT
openssl dgst -sha256 -binary "$artifact" >"$digest"
openssl pkeyutl -sign -rawin -inkey "$key" -in "$digest" -out "$artifact.sig"
