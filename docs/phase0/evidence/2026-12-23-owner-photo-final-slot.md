# Simultaneous owner uploads at the existing photo limit

Review [`426b4e6abdb5f2fa3ed4ccd4bcc14e2742172582`](https://github.com/Spidy092/shubhavele/commit/426b4e6abdb5f2fa3ed4ccd4bcc14e2742172582), application `42e94c9c1b1731ce4b0027b0bde650c9abbccb21`. Existing code and policy are unchanged. The native Workerd fixture uses D1, private R2, local email capture and two verified sessions belonging to one fictional owner. Its reduced two-photo limit tests the existing configurable behavior; it is not a proposed customer limit.

Both legitimate second-photo uploads prepared native R2 objects before either reached D1 admission. Native D1 admitted one (`201`) and rejected one (`409 image_limit`). The losing object's private bytes were removed, and the original and winning image still read through ordinary owner endpoints with private no-store headers. Neither saved draft nor its owner preview changed when the uploads completed. A second invitation under the same owner retained its own final slot. No preview grants, revisions, payment orders, publication jobs or egress were observed.

```sh
TMPDIR="$PWD/tmp" node --test --test-concurrency=1 --test-timeout=120000 tests/owner-upload-final-slot.workerd.test.mjs
```

**1 passed, 0 skipped** (8.13 s Node test runner). Narrow local evidence related to REQ-028 and REQ-035 only. This does not test UI messaging, transient storage/cleanup failure, crash orphan collection, hosted storage, provider interactions, Studio asset rules or formal acceptance.
