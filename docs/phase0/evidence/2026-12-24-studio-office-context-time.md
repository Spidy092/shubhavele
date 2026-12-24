# Studio bookings office – context and time clarity

Scope: migration-free normal `/desk/operations/` UI correction; no API, persistence schema, provider, route, entitlement, public sharing or deployment changes. Reviewed on main `86b090db6c229259f982a8309d860112c22d5812`, desk base blob `b26b989c84408e6efae2ae0806e5aa2fc0a48c2a` and unchanged Worker blob `30a52be779315d4cd86c4f484362635af412b075`. Independent Studio reviewer confirmed the edits are restricted to the office function and do not overlap the separate event-navigation candidate.

Actual baseline synthetic D1/native Chromium reproduced two workflow defects. Selecting a different real fixture client and project and refreshing access silently replaced them with the first client/project. An event at 12:00–13:00 Asia/Kolkata displayed 12:00 in the agenda but 06:30 in booking history on a UTC device, with neither a time zone nor a clear field label.

The candidate preserves the exact current authorized subject/workspace/client/project on refresh, requires explicit choice if there are multiple eligible clients/projects or a previous scope disappeared, clears invitation input when switching context, disables invite without project, and requires an explicit booking project rather than silently falling back. After workspace membership removal, another workspace is not silently selected. History uses the same event wall clock as the agenda, labels it “Ceremony start”, and independently labels the stored revision `recorded` Unix-second timestamp in UTC. The history test asserts values against the real disposable D1 row (not invented timestamps). It does not change booking times or reassign existing records. Existing unsaved-booking confirmation still applies.

## Regression evidence

Run from repo root with installed Worker test dependencies and Chromium:

```sh
STUDIO_OFFICE_CAPTURE_DIR=/tmp/studio-office-context-qa PLAYWRIGHT_CHROMIUM_EXECUTABLE=/path/to/chromium node --test --test-concurrency=1 studio-source/service/tests/operations.scope-time.browser.cjs studio-source/service/tests/operations.browser.cjs
```

Final serial native Workerd/D1 and Chromium run **2/2 passed, 28.26s** (existing paid studio operations/directory workflow 20.61s; new focused context/time workflow 5.28s). One concurrent run timed out in the original workflow; the final serial run passed both. The cause of the concurrent timeout was not established. Focused test uses fictional authorized Studio records and native activation migration triggers, actual ordinary same-origin booking save, a browser configured UTC, and synthetic project removal/membership revocation. It checks all five widths (320/360/390/768/1440) for no horizontal overflow; all five locally captured. Existing full regression covers access approval/recovery, booking CRUD/conflict/recovery, staff, directory and isolation. No real identity, photo, payment, external network or live writes.

Actual representative native-browser captures: [390 history](studio-office-context-time/office-history-390.webp), [1440 history](studio-office-context-time/office-history-1440.webp), [withdrawn project at 390](studio-office-context-time/withdrawn-project-390.webp), [withdrawn workspace at 390](studio-office-context-time/withdrawn-workspace-390.webp). Captures retain synthetic names/timestamps only. Source-only evidence, no claim hosted acceptance or formal backlog completion.
