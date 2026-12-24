#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
python3 scripts/ph0/check.py "$@"
python3 -m unittest discover -s scripts/ph0 -p test_progress.py
python3 scripts/ph0/progress.py >/dev/null
node --test tests/{customer-invitations,payment-sandbox,publication}.test.mjs studio-source/{album/model,gallery/model,service/tests/selection-handoff}.test.mjs
node --test scripts/ph0/identity.test.mjs
node --test studio-source/processing/tests/processor-qualification.test.mjs
node --test tests/navigation-renderer-v4.test.mjs
