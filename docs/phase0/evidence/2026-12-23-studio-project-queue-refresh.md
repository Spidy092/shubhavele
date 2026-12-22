# Local Studio · Keep the open Projects queue current

**Scope:** Browser-local project queue behavior in REQ-096. No archive action, deletion, retention rule, new access, or hosted synchronization was added.

On [d4cb958](https://github.com/Spidy092/shubhavele/commit/d4cb9584c9bed336dadeabc3a6239fd8c1d40f91), app blob `7ceeabf5114314e6dba917168875f336910b444d`, an already-open Projects tab kept displaying “No matching projects” when another same-browser tab moved a synthetic project into its active Ready for delivery filter. Both 320px and 390px reproduced the outdated queue.

The open directory now rereads saved project rows after an existing local project storage update. It keeps the search field, caret, stage filter and selected project; rows and the result count reflect the saved values. If a card action had keyboard focus, the corresponding action gets focus back, or Search gets focus if that card no longer matches. Project updates received while a modal is open are applied after it closes, so an in-progress edit isn't replaced. This does not patch the separate project-removal path, add new storage keys or make a hosted/cross-device promise.

## Rehearsal

```sh
CHROMIUM=/path/to/chromium node --test --test-concurrency=1 \
  studio-source/web/project_queue_refresh.browser.cjs \
  studio-source/web/project-reschedule-conflict.browser.cjs
CHROMIUM_PATH=/path/to/chromium python studio-source/web/project_queue.browser.py
git diff --check
```

The focused browser regression opens two tabs with a normal synthetic project. It exercises a stage change into and out of the live filter, a venue edit that keeps the same keyboard action, and a separate stage change while the other tab has unsaved details. The queue refreshes after Cancel; the unsaved value is not written. At 320px and 390px it checks the displayed result count, search range and filter, unchanged project selector, fit and absence of browser errors or external requests. No project was deleted.

**Archival remains open:** D05, D10 and D13 do not approve a local or hosted Archive/Restore control, lifecycle periods, restoration authority or post-handover retention. The existing Delivered stage is not archival. REQ-057/REQ-058 still need authorized retention/export/restore evidence. The Phase 0 decision log has not resolved those gates.
