# Local capture restart and disk preflight

This is the local-observation slice of LP-16 / LIVE-02 / DEV-16. It is opt-in and uses the capture journal already opened by a trusted local controller. It reads no capture files itself and accepts no directory argument. Camera, watcher, scope grants and actual deployment remain outside the helper.

```js
const check = journal.localDiskPreflight(
  {workspace, project, event},
  {plannedBytes, reserveBytes},
);
```

- The result includes the count of **recorded local references** for that scope, even after a restart. It is not an estimate of all frames on the camera, outstanding bytes to upload or current cloud processing.
- The helper measures space available to ordinary writes on the journal volume via a pinned Linux directory descriptor. The planned size and reserve must be explicit nonnegative safe integers in bytes (planned size greater than zero); no default budget is imposed. Returned filesystem counts and the sum are exact decimal byte strings.
- A smaller amount of available space yields `insufficient-local-space` with a pause-and-preserve-originals instruction. Missing measurement is `capacity-unknown`, not ready. With no budget supplied, `budget-not-set` reports the local facts without deciding. A passing result is a snapshot, not a reservation, and must not be used to approve a cloud quota, another disk's capacity, or guest release.
- Recheck from the trusted operator flow before each batch and after reboot or volume replacement. Device-specific thresholds, pressure behavior, card import and actual low-space field drills remain open. No files are deleted or copied, and the helper does not start or stop ingestion.

Run on Linux/Node 24: `node --test studio-source/capture/tests/local-disk-preflight.test.mjs`. The tests use a real disposable journal and an impossible requested budget (without filling the disk).
