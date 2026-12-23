# AT-B06 partial: native direct-owner publication fence

Review [`383fbd2b6ed411e1144a3efa4b46b40444978be4`](https://github.com/Spidy092/shubhavele/commit/383fbd2b6ed411e1144a3efa4b46b40444978be4). The exact scenario lists delaying a publication and completing a newer publication, rollback, unpublish or suspension before it resumes. The expected result also requires independent entitlement and privacy revalidation at promotion. This test covers the existing direct-owner unpublish alternative and the final entitlement check, not the independent privacy policy clause.

Actual local Better Auth, application Workerd, D1 and R2 established one paid fictional invitation. The older replacement waited at the native conditional live write based on the previously published ETag, with its lease still current. The verified owner took the page offline and another native Worker request committed the tombstone. Resuming the older write returned a native conditional failure; the stale generation was superseded and signed-out GET and HEAD still returned 404/no-store with the old ETag. Later, a separately selected revision paused just after its immutable history write. Temporarily withholding its entitlement row only in disposable D1 caused the final eligibility read to stop it before any live write with `entitlement-required`. Restoring fixture data did not itself publish. The private draft survived, the original billing rows were unchanged, and provider/mock counters did not increase during publication.

The current final eligibility check reads lease, superseding generation, paid entitlement and stored expiry. It has no independent current access/privacy/rights policy check; filtering already hidden fields in a frozen render or honoring an unpublish tombstone does not prove such a check. Keep AT-B06 open pending the approved applicable privacy rule and its actual enforcement. D10/D13 and the broader AT-G10/REQ-088 custody, approval and rights work remain open. The fixture's missing row is not a customer refund, team revocation, or retention decision.

```sh
TMPDIR="$PWD/tmp" node --test --test-concurrency=1 --test-timeout=120000 tests/at-b06-direct-publication-fence.workerd.test.mjs
```

**1 passed, 0 skipped** (6.56 s Node test runner; 23 exact input preimages). Local forensic proof only, no actual payment, hosted CDN/media removal proof, runtime change, or execution register update.
