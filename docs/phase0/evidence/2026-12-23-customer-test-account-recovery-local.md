# Customer TEST rehearsal: private draft survives account recovery

Review [`cfce6e09831c4fbe3a2f76d0fedaf1932069e81c`](https://github.com/Spidy092/shubhavele/commit/cfce6e09831c4fbe3a2f76d0fedaf1932069e81c). The fixture runs the existing worker `42e94c9c1b1731ce4b0027b0bde650c9abbccb21` and auth `b7aa3ec6bda15e2e6bc0190cc87fc45fcdafcc96` with the four reviewed application migrations, disposable D1 and private R2, and one fictional mailbox. Deployable staging settings were not changed. Real email capture is not being emulated: messages stay queued in the existing local capture outbox and no real email is sent. The app deliberately allows capture only in `development` on loopback, not in deployed `staging`.

The fixture exercises normal verification and two original sign-ins. The owner claims a draft, uploads a synthetic cover and saves updated text plus an enabled and a hidden ceremony. A clean device follows the actual locally captured password recovery route and changes the password. The old password and the two former sessions are no longer accepted; anonymous and former sessions cannot read draft JSON, private preview HTML or cover bytes. A new verified sign-in returns the same owner, exact saved draft and version, byte-identical owner preview and cover, and the same invitation on claim retry. The hidden ceremony remains in the owner's draft only. No shared preview credits, revision, payment order or publication job was created. Egress count was zero.

```sh
TMPDIR="$PWD/tmp" node --test --test-concurrency=1 --test-timeout=120000 tests/customer-test-account-recovery.workerd.test.mjs
```

**1 passed, 0 skipped**, 7.28 seconds (Node test runner). This adds local recovery evidence to REQ-029; it is not hosted TEST sign-off, a browser autosave/device test, a Google or email-provider test, a rehearsal against production records, or authorization to enable staging sign-in.
