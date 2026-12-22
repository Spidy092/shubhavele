# Saved editor links beyond the recent list

Baseline: review commit `6956330899128474a272707fada12ef0ac35bbe4`.
The owner dashboard lists the newest 100 drafts. In a disposable D1 fixture
with 101 Classic Ivory drafts, the oldest was absent from that list but
the existing owner-scoped detail API returned it. Before the fix, a signed-in
owner using that saved editor link saw the recent list and an empty editor.
The focused browser regression failed before the change.

The signed-in editor now attempts the same owner-scoped, read-only detail
lookup for a saved link even if that draft is outside the recent list.
Only a successful response is added to the in-memory sidebar and selected.
An inaccessible or nonexistent link gets the same neutral message; the
application Worker, access rules, route, and list limit are unchanged.

## Local verification

```sh
ASTRO_TELEMETRY_DISABLED=1 npm run build
node --test tests/owner-editor-deep-links.browser.test.mjs
```

In local Chromium at 390×844, compiled Studio loaded the older draft and
marked it current. For a second account and a missing ID, the real local
Workerd/D1 API returned the same 404 payload and the browser displayed the
same message, without showing the editor or the other owner's draft.
The fixture supplied synthetic account sessions. It made no app writes or
external requests. No hosted sign-in, deployment, or login-provider
redirect behavior is established by this check.
