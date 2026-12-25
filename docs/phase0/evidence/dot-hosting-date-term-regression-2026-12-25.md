# D05 local elapsed-day term regression — 2026-12-25

Scope: test-only durable coverage for D05/REQ-057, issue #111 reservation comment 8063542466. Exact main `eb31d6998eeb2652622494329ec813f5034c5e8b`. The existing pure hosting offer and lifecycle implementations are unchanged (blob `d3e1fc314fb3e92b607312789e86f948ea59aed0` and `12bf12b1d2a14cc9e8aee9b62894c8c679fa542d`). New test blob `25b2490a687510f837f3160075c4581b6486b4b5`.

`node --test tests/dot-hosting-date-term-regression.test.mjs`

Node 24.24.0, built-in Node test runner only; no installed dependency or network required. Exact isolated source and tests: 8 passed, 0 failed, 0 skipped (0.548s). No causal red or source correction: current source already satisfies these new controls.

- Early and late elapsed-day renewal across leap day, year rollover, spring DST and fall DST (explicit offset fixtures, not local calendar-day policy).
- Remaining grace-day rounding immediately before every day edge in the existing 15-day grace duration and expiration at the last edge.
- Configured reminder trigger at minus one millisecond, exact trigger, and plus one with an already-recorded key, across a month rollover. No actual reminder sent.
- Exact existing minimum/maximum explicit local synthetic offer duration; exact existing maximum renewal duration and safe-integer overflow rejection. The currently different technical bounds are not a harmonized business rule.

This supplements the existing hosting offer/lifecycle/reminder tests rather than reimplementing them. D05 requires controlled timing and documenting time basis, schedule and access before activation. The test observes the existing elapsed-millisecond implementation, not a new policy decision. No quote or real fee, payment, activation, notification, deletion, runtime/shared router or production/provider change. The separate REQ-087 activation-vs-payment timing dependency and visible app wording remain outside scope. No formal requirement acceptance, native deployed behavior, full-build or release claim. Independent review is a separate gate.
