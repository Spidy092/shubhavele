#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
bash scripts/ph0/run.sh
npm run check
npm run build
npm run test:customer
npm run test:customer:browser
node --test tests/catalogue-owner-browser.test.mjs
node --test tests/owner-editor-deep-links.browser.test.mjs
CROSS_BROWSER=1 npm test
node --test tests/studio-auth-boundary.workerd.test.mjs
(cd studio-source/service && npm test)
bash scripts/ph0/phase8-local.sh
(cd studio-source && node qa/run.cjs)
