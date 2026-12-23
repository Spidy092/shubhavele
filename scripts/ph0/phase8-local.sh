#!/usr/bin/env bash
# Complement to full.sh, not a second customer, Studio service or broad browser suite.
set -euo pipefail
cd "$(dirname "$0")/../.."

case "${1-}:$#" in
  :0) plan=0 ;;
  --plan:1) plan=1 ;;
  *) echo "Usage: bash scripts/ph0/phase8-local.sh [--plan]" >&2; exit 2 ;;
esac

printf '%s\n' 'Scope: local synthetic checks only.' \
  'NOT RUN: hosted identity/email, Cashfree TEST, paid guest parity, hosted backup/recovery, and routing.' \
  'NOT RUN: physical device, assistive technology, load and print-lab acceptance.' \
  'A local pass cannot close REQ-118 or establish a single hosted end-to-end journey.'

failed=0
run_case() {
  local title=$1
  shift
  printf '\n[%s]' "$title"
  printf ' %q' "$@"
  printf '\n'
  if (( plan )); then return; fi
  if "$@"; then
    printf 'PASS (local): %s\n' "$title"
  else
    local status=$?
    printf 'FAIL (local, exit %d): %s\n' "$status" "$title" >&2
    failed=$((failed+1))
  fi
}

# Pass an installed Chromium override (otherwise Playwright resolves its own Chromium).
chrome=${CHROME_BINARY:-${CHROMIUM:-}}
run_case 'Workerd/D1 approval, isolation, pin and layout boundaries' node --test --test-concurrency=1 \
  tests/approval-boundaries.workerd.test.mjs \
  tests/studio-context.workerd.test.mjs \
  tests/studio-album-pin.workerd.test.mjs \
  tests/studio-album-layout.workerd.test.mjs
run_case 'Team issue and owner activation through private exact-file receipt' \
  env CHROME_BINARY="$chrome" node studio-source/service/tests/staff-browser.cjs
run_case 'Offline fictional direct/Studio funnel counts and denial cases' \
  node --test tests/funnel-report.test.mjs
pdf_args=()
if [[ -n ${SHUBHAVELE_QA_PDF_DIR:-} ]]; then pdf_args+=("$SHUBHAVELE_QA_PDF_DIR"); fi
run_case 'Local exact-revision album PDF during a concurrent UI change' \
  env CHROMIUM="$chrome" node studio-source/album/pdf-revision.browser.cjs "${pdf_args[@]}"

if (( plan )); then
  printf '\nPlan only: no checks executed.\n'
  exit 0
fi
printf '\nLocal complementary groups failed: %d\n' "$failed"
(( failed==0 ))
