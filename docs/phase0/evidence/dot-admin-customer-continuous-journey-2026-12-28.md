# Fictional continuous Admin → Customer planning journey (2026-12-28)

Controller scope #111 / comment 8145646194. Current source fixtures inspected at 766120fe and unchanged on 717d2f0484d24f0f24e243ac8d975b695ee5e55e:
- `tests/customer-submission.workerd.test.mjs` blob 837c849994f4ee41c2106ddaec57e514e01ee8cb (actual mounted Admin form and Save handler, explicit simulated assurance).
- `tests/customer-published-settings-mounted-native.browser.mjs` blob bc706994a0ec7592ee34f6666294e58d8c7d1654 (actual ordinary application Worker, private publication service, native D1, and built Customer UI).

This new joined fixture uses those existing local patterns in one Miniflare runtime with disposable, separate operator and Customer D1 databases, explicit simulated Admin assurance (not native enrollment), capture-only fictional account verification, and separate browser contexts. No deployed route, real credentials, actual user data, provider call or production setting changes. There is no app source change, new endpoint, permission change, or activation. It does not establish complete Super Admin acceptance.

Expected assertions (not yet executed natively): seed only fictional planning disabled at revision 1; actual Admin browser enables Tasks and saves revision 2; private readback shows exact persisted Tasks row revision 2; actual Customer API and fresh Customer browser display available Tasks and read exact committed configuration reference while an Admin unsaved edit remains unpublished. Concurrent fictional trusted publication changes the label limit at revision 3; the stale browser Save retains input and locks with conflict guidance; later edit sends no extra POST. Invitation and excluded ledger row snapshots unchanged; no outbound traffic.

Author checks: complete candidate parsed with `node --input-type=module --check` (exit 0). Native execution NOT RUN: this environment has no repository checkout/dependencies or usable Chromium executable. Existing /usr/bin/chromium points to absent browser distribution. No synthetic fallback is presented as native evidence; independent runner must execute this exact new file against current built dist.

Runner: `LOCAL_CHROMIUM=/path/to/chromium CUSTOMER_NATIVE_DIST=/path/to/current/dist node --test tests/admin-customer-continuous-journey.browser.mjs`, with the established package/build setup. Passing and failing controls are in the fixture; a fresh result and independent review are required before formal acceptance.
