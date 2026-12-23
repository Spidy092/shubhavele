# Private local capture retry sheet

This is an opt-in, read-only HTML diagnostic for a currently authorized operator. It calls the existing capture journal; the sheet generator has no filesystem, browser-server or provider interface. No photos, filenames, source paths, hashes or raw OS errors are included. Use the bytes only in an app-controlled private local surface. Do not publish or share it with guests; it is not an event handover record.

```js
import {buildPrivateRetrySheet} from './studio-source/capture/private-retry-sheet.mjs';

// Only after the caller has authorized the scope and the selected completed handles.
const sheet = await buildPrivateRetrySheet({
  journal, scope: {workspace, project, event},
  probes: [{ref, observation:'present', handle}],
  page: {limit: 100, after: 0},
  // Optional: latest in-memory result of recoverSelectedCaptures for this scope.
  // Pass it after reopening, and replace it when an explicit retry finishes.
  recoveryOutcome,
});
// The authorized local application may present sheet.html privately.
// sheet.cursor is the current page cursor, not evidence of completion.
```

The sheet places failures first, then sources not checked and local matches. It shows the saved and measured byte counts and next action for each row. An empty page does not establish that capture is complete. For a busy journal, an absent budget, an unmeasurable volume or insufficient space, the sheet reports why preflight paused and how many selected files were untouched. It identifies the explicit next step without listing paused sources or treating a possible write as untouched. A current successful result does not display the old notice. This count never changes the saved page or cursor, and the sheet does not store the outcome, display the paused source identities or read their files. If the journal cannot yet be reopened, the caller must keep the recovery outcome in memory and let the operator reopen explicitly; the sheet does not poll or retry. It makes no network requests and contains no scripts or external resources. The operator setup still needs an approved path grant, device pairing and a qualified producer under LIVE-01/D20. Hosted routing, actual camera/file grants, upload and end-of-night handover checks are unchanged.

Run `node --test studio-source/capture/tests/private-retry-sheet.test.mjs` on Linux with Node 24. The test uses only disposable capture files and the real local journal.
