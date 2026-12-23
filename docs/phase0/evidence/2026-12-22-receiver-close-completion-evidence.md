# Receiver close is not source completion

**Scope:** synthetic Photo Studio intake/proof boundary against
`8a67d32655c050b52e2c7dbd90c41bf2f416f9f2`. See the [camera and receiver research](2026-12-22-camera-transfer-qualification-research.md)
and the [local pilot checklist](2026-12-22-phase6-private-pilot-checklist.md).
This extends the existing Workerd/D1/R2 interoperability fixture. It does not
change runtime code, introduce an adapter or change the field register.

1. Simulate an ordinary receiver-close notice for an interrupted local
   synthetic copy, then explicitly select its short file handle. Neither the
   notice nor the candidate creates a journal row, original verification,
   proof metadata or proof object. Reopening the real SQLite journal still
   shows no false completion.
2. The fixture caller independently knows the expected source size and hash.
   Give the existing selected-capture recovery helper the separately
   completed, matching open handle. It records a local pending reference.
   Reopen and reselect the same exact file: its original sequence is reused
   and no second row is written. The fixture did not infer these byte facts
   from a receiver callback, filename or candidate.
3. Local readiness alone uploads nothing. The separate existing private
   gallery API writes a synthetic review derivative only after deliberate
   authorization; neither it nor a local reference satisfies the immutable
   original or album-original contract.

```sh
node --test tests/capture-gallery-proof.workerd.test.mjs
```

Passed locally: one integrated test, no skips, with no outbound traffic.
No device, listener, real capture, provider call, biometric processing,
qualified gateway or field acceptance. The trusted upstream producer,
controller grants and actual immutable original storage remain open.
