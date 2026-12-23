# Opt-in capture retry handoff (local view fixture)

The checked review source (`c6ed02d429ec2e8ad70c42c4ce2ebc588153b00a`) has no authorized capture CLI or operator route. The Photo Studio Desk accepts private review proofs, not a laptop journal or a source directory. Path approval, event/function/device pairing and revocation remain LIVE-01/D20 decisions. Do not give the Desk or a shell job permission to scan a user folder, to accept a path in request JSON, or to fetch this evidence by guessing an event ID.

Run the **display-only, no-files** opt-in fixture from the repository root:

```sh
node --test studio-source/capture/tests/local-retry-report-view.test.mjs
```

It uses the structured `local-retry-only` output shape of the separately reviewed retry report, with literal synthetic records and no platform, local file, DB or camera access. It proves one Phase 0 [UX](../../docs/phase0/08-experience.md) handoff rule: after switching or deselecting a workspace/project/event, discard all older requests and their rows. Matching scope is necessary but not sufficient when switching away and back; only the current request may populate the view. The visible projection keeps byte comparisons and the next action, and labels its count as the current page only. It does not accept or display an alleged cloud inventory or a file path.

For a real opt-in operator action, first confirm the operator's current scope and device, select individual completed handles using the approved path-grant mechanism, and request that pending page. Clear the displayed snapshot when scope or authorization changes; cancel old reads and release handles where possible. The future controller—not this fixture—must check authority before reading and again before displaying. Never count local matches as uploaded, authorize release, or mark out-of-page sources missing.
