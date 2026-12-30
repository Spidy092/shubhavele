# Customer Budget aggregate total guidance — 30 Dec 2026

Scope: ordinary presentation only, REQ-081, ledger #111 comment 8210317022. Exact baseline main d739dbac9084dabe81cd3c5f12eb18ef88ad5fd0, planning blob 17305ed1f261ff447c5bded3aa63bfda564c2620. Complete 132/132 open PR filename inventory. Historical #326/#328/#357 retained; #588/#589 verification-only retained, no competing aggregate display hunk.

## Actual isolated DOM baseline

Agent mounted the exact planning source with current app markup and the existing #509 fictional two-row record (one mocked Budget GET; zero writes, not a compiled native browser result). INR12.34 + INR5.67 = INR18.01 initially saved; changing the first amount to INR120.00 gives INR125.67 on a configured INR123.45 cap. Save correctly disabled; neither valid field was marked invalid, total and configured cap appeared separately, and status said only Unsaved planning changes. INR117.78 + INR5.67 = INR123.45 enabled Save, as expected.

## Narrow correction and isolated verification

Product blob e80f9c625b3dab01d8a54536e8f600f10d21b31c, source commit 7c445aad94ed39010facccd7fc1471ee05e3b216. Only existing Budget total presentation computes the existing draft total once and appends a configured-limit correction while controls are editable and the total exceeds the existing threshold. The first independent source review confirmed valid safe-integer input/limits and BigInt formatting, existing boundary and invalid cases. The second independent reviewer requested gating the instruction with existing live/editable state to avoid misleading instructions during conflict/loading/pending. Guard incorporated, then isolated DOM rerun.

Five isolated DOM states passed, same one fictional read and zero writes:
- saved INR18.01, unchanged/Save disabled;
- INR125.67, targeted "Reduce the total to INR 123.45 or less to save." feedback, no field-level false invalid marker, Save disabled;
- exact INR123.45, no warning, Save enabled;
- restored INR18.01, saved status and Save disabled;
- INR12.345 invalid precision, retained existing associated up-to-two-decimal message, invalid total guidance, Save disabled.

Other row remained INR5.67. Generic status and configured limit string unchanged. No arithmetic, parse, policy, permission, data, settings, save or API changes. No real data, payments, publication, provider or deployment.

## Native regression awaiting independent gate

New ordinary browser fixture `tests/customer-planning-budget-total-guidance.browser.mjs` derives from #509 and preserves its fictional interception, two 320/390 widths at native default font 32, precision and restoration assertions, strict static paths and zero-write checks. Exact current Studio and candidate planning blobs pinned. Compiled app/index.html blob must be supplied as `CUSTOMER_NATIVE_APP_HTML_BLOB` from an independent exact-current-build receipt; not guessed from older releases. Controller/QA must build exact current source with only candidate overlay, independently compare actual source/build/static bytes, set `CUSTOMER_NATIVE_DIST`, `CUSTOMER_NATIVE_APP_HTML_BLOB`, and designated `LOCAL_CHROMIUM`, then execute the ordinary fixture. Requires full actual pass before merge. Isolated DOM evidence is not native geometry, production, or formal acceptance. Current cloud checkout is read-only and lacks this exact compiled build; native result NOT RUN.
