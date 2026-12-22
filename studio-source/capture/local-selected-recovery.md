# Resume explicitly selected local captures

This is an opt-in local action for the interrupted-batch part of LP-16. The controller supplies the approved workspace/project/event and exact device/function/source references with already-open, completed handles. It must have current rights to every selected source. This helper does not identify sources by filename, discover files, open paths, recover cards or authorize access.

```js
const result = await recoverSelectedCaptures({
  journal,
  scope: {workspace, project, event},
  selection: [{ref, handle}], // verified producer completion; caller owns handle lifetime
  budget: {plannedBytes, reserveBytes},
});
```

Each action accepts at most 500 distinct references and validates the whole selection before touching any handle. The [local disk preflight](local-disk-preflight.md) must meet the caller's stated budget before any selected file is read or recorded. Missing budget, unavailable measurement or insufficient space pauses the batch. If another operation holds the SQLite journal lock past its existing wait, `journal-preflight-locked` means the batch paused before reading or writing any selected item. Keep the selected originals, wait for the operation to finish, reopen the journal and retry the same selection. It is not a capacity measurement or an uncertain write. The check does not reserve blocks; budgets, device pairing, producer completion and actual field behavior remain outside this action.

Reselect the same original references and retry after interruption. Exact already-recorded bytes retain their sequence; uncommitted sources get new pending records. Changed or unreadable selections are item-level exceptions, not silent overwrites. An unknown journal outcome stops the rest: preserve the originals, verify the journal, and replay this same selection. The result never marks an original uploaded or released. Always retain originals until the independently approved delivery process confirms safe custody.

`node --test studio-source/capture/tests/recover-selected-captures.test.mjs` uses no real source files. Its disposable subprocess stops before the second journal write and resumes two sources with identical basenames using independently supplied device identities. A second native SQLite connection also holds a real exclusive transaction across preflight; the batch reports no attempted items, then reopens and resumes the same selection without replacing the earlier reference. It does not qualify camera/card rescans, field disk exhaustion, a producer watcher, or a provider.
