# Operator view: retry the local source

`await journal.retryReport(scope, probes, {after: 0, limit: 100})` reads the same pending page as `pendingReferences`. Each probe is pre-authorized by the caller and must refer to exactly one row on that page:

- `{ref, observation:'present', handle}` for an explicitly selected, completed local file. Use the open file handle, not a path.
- `{ref, observation:'missing'}` or `{ref, observation:'unreadable'}` when the caller has actually observed that finding. Omit a probe to leave the source “Not checked”.

The report shows expected and observed byte counts, a precise status and a next action for each row. A shorter file is not labelled corrupt based on length alone. A same-size file still needs to match the saved fingerprint. Nothing is marked uploaded, verified in cloud storage, indexed or released, and a missing observation is not treated as a missing original. Counts cover only the returned page; use `cursor` as `after` to continue until an empty page yields `null`. The report contains scope/source references but no fingerprints, filenames, paths or OS error text. It cannot authorize access or establish that a source has finished writing; the selected producer remains responsible for that signal.

There is no Desk capture console, directory watcher or provider connection in this local code. The existing end-of-night, field and storage acceptance gates are unchanged.

An authorized local application can opt into the [private diagnostics sheet](private-retry-sheet.md) for one report page without adding a Desk route or granting filesystem access.
