# Synthetic completed folder drops · Linux test fixture

This fixture covers the handoff to the local SQLite journal, not real folder watching (D20 / DEV-16 / LIVE-02). It accepts exactly one explicitly referenced file in a disposable private directory. It never lists directories, starts a watcher, renames or deletes originals, uses a device or uploads anything. It has no application route or production entry point.

- The test runner creates private temporary directories and issues synthetic workspace/project/event, device/function and versioned source IDs. These stand in for pre-authorized upstream records; authorization is not inferred from a file, directory, timestamp or basename.
- The synthetic producer writes `<token>.part` privately, closes it, then atomically renames it in the same directory to `<token>.ready`. Only this fixture protocol marks a file complete. A missing ready file is “not ready”; a wrong type, permission or conflicting fingerprint is an error. No local checkpoint advances on these outcomes.
- The fixture does not infer new IDs when bytes change. The journal deduplicates same-version retries and exposes a paged pending replay cursor. A new edited version requires a separate, explicitly provided source version ID. Missing bytes do not count as a persisted original; local journal rows do not count as cloud receipts.

Run from the repository root on Linux/Node 24:

```sh
node --test studio-source/capture/tests/*.test.mjs
```

Before adapting this to a real camera, card or chosen watched folder, qualify **what reliably signals file completion per producer**, **how stable source/version IDs are recovered across card rollover and rescans**, and **how the operator authorizes and revokes access to selected paths and the event/function**. The fixture's suffixes are not production conventions. It does not verify storage capacity, power-loss recovery, Windows/macOS support, real devices, uploads, retention, or end-of-night reconciliation.
