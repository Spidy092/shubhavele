# REQ-028 · Local photo upload and draft-save acknowledgement

**23 December 2026 · Diagnostic only · No acceptance status change**

Tested review commit [`8650d52`](https://github.com/Spidy092/shubhavele/commit/8650d52e2fd82ef536fe6c8453188bae135fe0b2). The 505 selected build/fixture inputs matched that Git tree before the test-only overlay. The production Astro build emitted 42 pages. The diagnostic used Chromium at 390 × 844, the compiled app, Better Auth, native Workerd D1/R2, and separate signed-out delivery in a loopback-only network. No product code changed. The provider was not configured; a fictional previously paid publication was only a fixture prerequisite.

- An actual private PNG upload reached 201 while its acknowledgement was held. The editor showed **Uploading**, disabled the picker, and the owner draft on the server was still unchanged.
- The ensuing save started, then lost its connection before reaching the Worker. A later title edit entered while the save was pending remained in the editor with the photo; the interface moved from **Saving** through **Unsaved changes** to **Not saved**. The old server draft was preserved and no automatic retry occurred.
- One explicit retry saved the newer title and photo to exactly one new D1 draft version. The editor still said **Saving** after the write but before the held 200 response was delivered. Only after the response did it say **Saved**; a reload recovered the exact acknowledged title and photo.
- The earlier signed-out URL, full HTML and ETag remained identical, as did the previously issued private preview and exact revision, grant, publication, order and entitlement records. No guest publication or provider request occurred during the test.

The isolated diagnostic passed **1/1, 0 skipped** (18.42 seconds in the Node runner). An earlier attempt failed before exercising the scenario because the test proxy omitted the existing private share-preview route; only the fixture was corrected. This note records the result; the one-off harness is not a committed test.

[REQ-028](../tickets/REQ-028.md) and [AT-B01](../registers/execution.csv) remain open for full acceptance. This run did not reload before the edit was acknowledged or reopen the same account on a second independently authenticated device. It does not establish durable offline recovery, Studio approval behavior, hosted behavior, or physical-device coverage.
