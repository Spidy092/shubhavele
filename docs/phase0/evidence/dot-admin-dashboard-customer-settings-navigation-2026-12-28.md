# Settings-only Super Admin dashboard navigation (2026-12-28)

Controller reservation #111 comment 8147246410. Main 45c2c98b69cefeb1c7d9f5f2f234011da114f6f7, baseline actual dashboard renderer becb294663de8269c9f2c7b5fdf0d27b85ccd3df, candidate 1f0f1d44f3535d3f287ff9cdf88e701533ad6245. All 85 active PR path inventories complete; latest main/source and no newly opened PR rechecked before write.

Confirmed source composition: `admin.mjs` supplies native workbench links plus independently enabled Customer settings. `native-workbench.mjs` only lists pricing/support/template tools, and the hub has its own narrower availability gate. Previously actual dashboard HTML always navigated to `/admin/tools/` if any displayed scoped tool existed, even when only Customer settings was in that list (hub may be empty/unavailable, while dashboard has valid direct Customer settings card). Do not infer anyone's deployed settings. Settings-only now uses the existing labeled dashboard section fragment with a keyboard-focusable heading and visible focus outline. If any genuine workbench tool is present, original hub link stays; no known tool means no link. No card/link destination changes other than this one navigation target, no access/authority/settings data, route, or deployment change.

Actual renderer source in-memory tests (import locator adapted only, no real data):
- baseline 1 PASS / 1 FAIL / 1 optional browser SKIP, exact wrong nav href `/admin/tools/` in settings-only.
- candidate 2 PASS / 0 FAIL / 1 optional browser SKIP.
- four complete unaffected documents byte-identical (empty, unknown, pricing-only, mixed).
- Included opt-in Chromium keyboard fixture exercises actual rendered dashboard HTML, 320/390 widths, presses Enter and checks exact same-document focused heading, visible outline, no extra document navigation, unchanged Customer settings card and no out-of-origin request. Author native NOT RUN due no usable Chromium/dependencies.
- Exact runner `SHUBHAVELE_TEST_CHROMIUM=/path/to/chromium node --test tests/admin-dashboard-customer-settings-navigation.test.mjs`; existing native dashboard integration suite is unchanged. Not formal full Admin acceptance or live activation.
