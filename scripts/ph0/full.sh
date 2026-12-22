#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
bash scripts/ph0/run.sh
npm run check
npm run build
npm run test:customer
npm run test:customer:browser
CROSS_BROWSER=1 npm test
(cd studio-source/service && npm test)
(cd studio-source && node qa/run.cjs)
