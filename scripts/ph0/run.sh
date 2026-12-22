#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
python3 scripts/ph0/check.py "$@"
node --test tests/{customer-invitations,payment-sandbox,publication}.test.mjs studio-source/{album/model,gallery/model,service/tests/selection-handoff}.test.mjs
node --test scripts/ph0/identity.test.mjs
