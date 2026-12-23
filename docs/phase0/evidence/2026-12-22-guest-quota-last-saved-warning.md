# Late guest-draft quota warning — 22 December 2026

Scoped REQ-030 / AT-B01. A browser may save one local guest draft version, then reject later edits when storage fills. Those later edits are still usable for this tab's preview but are not stored for refresh or account claiming.

A quota error now mentions the last saved version only when an immediate read confirms the same complete prior draft record. No warning assumes a prior version on the first failed write or if storage cannot be reread. This change does not create, discard, restore, claim, merge, or rewrite any draft, and does not change pending-save or sign-in rules.

The local synthetic Chromium fixture checks late quota, first-write quota, quota with an unreadable copy, earlier no-storage modes and successful local reload, with no API writes or outside requests. Hosted, physical-device and cross-device recovery remain outside this evidence.
