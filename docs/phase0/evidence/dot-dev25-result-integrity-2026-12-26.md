# DEV-25 · reconcile displayed estimate to known cost breakdown

26 December 2026 IST. [Exact approval #111 8086049166](https://github.com/Spidy092/shubhavele/issues/111#issuecomment-8086049166). Current main c098db44b83c2b1d2f47e63cbe71d8b391a3c6bd planner ce08ef296176797326f82a617517f762e7676681; intentional local child of open [#237](https://github.com/Spidy092/shubhavele/pull/237) exact b2e4121e12e5d65e57ed6295462dd059a8b23642 planner e79bcaa30756c6e51f0c0c66e1a89d0eb3689fc2. Fresh 56 active PR filename lists, only reserved parent #237 planner source overlap; no other collision. Engineering, AGENTS, AGENT-HANDOFF, DESIGN, shubhavele-design, UX-01, Impeccable Operate source guidance and Webapp Testing reviewed. No visual direction, hook or tool installation.

## Concrete presentation mistake

The existing estimate renderer validates safe integer/nonnegative total and every individual known cost, but not their reconciliation. An exact source-extracted synthetic renderer probe accepted individually valid ten category values of 100 microcurrency each and reported total 1 microcurrency, even though the displayed breakdown sums to 1000. This is a result integrity failure on inconsistent data; **not a claim the existing server solver actually produces incorrect totals**. The estimator is manually entered, provider-neutral, never a supplier quote or spend authority.

After existing response-shape checks and before rendering any output, sum exactly the existing known categories using BigInt and require equality to the validated server total. Using BigInt avoids unsafe integer accumulation. An inconsistent or mathematically unrepresentable sum throws the existing "Estimate response could not be verified" error, and the existing submit error branch retains inputs and displays unavailable. Exact zero and maximum safe boundary remain valid. Existing dates/units, solver, pricing, result DTO, receipt labels, peak and retention disclosures, access/role, network, rate, provider and spend behavior unchanged. No recalc from actual provider, no new policy or accounting claim.

## Actual local source-renderer regression

Node24.24.0. Exact source and dependency blobs fetched from parent; test extracts real rateFields declaration (ten categories), decimal, retention and full existing render (including nested peak disclosure), with synthetic in-memory element model and inert timer; no full client or protected Worker/route/browser initialization, identity, real data or network. No visual change when consistent; malformed response is refused before clearing or rendering. New test validates normal, exact zero, high/low mismatch, overflow despite individually safe values, safe maximum and existing malformed category rejection.

- Exact parent against new test **3/5 pass, 2 causal failures**, exit1, 563.198 ms (mismatch and overflow accepted; normal/zero/shape tests already pass).
- Exact candidate **5/5 pass**, zero fail/skipped, 816.828 ms.
- New plus unchanged #237 peak and previous renewal/static/retention/reference: **32/32 pass**, zero fail/skipped, 4204.318 ms. Verified prior exact test blobs 10296c5d,1adb6787,685aaadb,26f64be3,b8382568 and dependencies 408c06ce,fe08e6e4.
- Both candidate source and focused test syntax pass. Candidate blobs 653bb40aefe2042be92de48f4ac70aca5a3979d9, test981bbbfab7329de43e3957a287d4c0ff1557fa57.

No actual provider quote, spend, billing, real booking, protected route, hosted release or full requirement acceptance; no browser/physical-device visual claim for this validation-only guard. Parent #237 unchanged; independent review then parent integration first; only three incremental paths, no deployment or merge. Actual booking/cost provenance/shared-cost allocation and D22 approval remain separate.
