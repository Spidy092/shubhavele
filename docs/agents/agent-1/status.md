# Agent 1 · customer platform

Continue in /workspace/shubhavele on development/customer-platform. Base 1782343. See [checkpoint](../../phase0/evidence/customer-journey-checkpoint.md) for test commands and next steps. Production untouched.

- 230605e extends the single-session browser journey through authenticated media, verified recipient preview, payment simulation and publication retry.
- c7caabe migrates ownership. Run python3 scripts/ph0/progress.py for the 112/59 split. Agent 1 has 95 partial and 17 pending in the register. No additional formal acceptance claimed.
- 9a3db17 covers preview boundary and credit races.
- Studio remote agent2/studio 0d5429a responded. Separate review checkout /workspace/a1-studio-review at 0ffc744. Also monitor development/studio-photography. See integration-requests.md.

36f92b6 added explicit local TEST offer selection and fixed-term publication. See the checkpoint for verification and pending operational work.

25ba631 adds the local administrator commerce dashboard, reviewed offers, account subscriptions and fixed-term hosting renewal. [Verification and next actions](../../phase0/evidence/customer-journey-checkpoint.md). Latest Studio comparison b0a344c passed 30 isolated checks. No Studio changes or hosted acceptance.

Agent 3 audit fixes and the full Studio queue reconciliation are recorded in the [independent retest handoff](../../phase0/evidence/agent-3-audit-remediation.md). Resume the 112-item Agent 1 queue with GUEST01 event status, scheduled offers, and renewal reminders.

Shared integration cc1bfa2 combined 82b8540, e6bde6b and 83e9db7. Local customer suite 114 passed. Private pilot deployment and verification remain open. See deploy/customer-staging/PILOT.md.

DEV-07 · 7fb730cca3569bed212fee438342c225664e0a60 keeps renewal warnings visible and distinguishes unknown save outcomes from confirmed changes followed by failed refresh. Local node --test tests/commerce-admin.test.mjs passed 2/2 including Chromium at five widths and network interruption fixtures. Acceptance remains open. Agent 4 owns integration, deployment and infrastructure. See integration-requests.md for TEST dependencies.
