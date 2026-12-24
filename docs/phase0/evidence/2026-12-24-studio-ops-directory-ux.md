# Studio operations and directory — bounded professional UX improvement

**Evidence date:** 24 December 2026. **Starting source:** `1703260f6458839f94c01ec1e1ac57277457330d`. Requirements: UX-01.A–F/H/I (new separate supplement), REQ-091/092/093/094/096/107/109/115, DEV-09, and Phase 0 experience. This is source-only refinement of actual normal Studio routes; it does not enable the current owner evaluation's gated operations/directory modules, create an entitlement, change schema, collect payment, deploy, send customer messages or claim formal requirement completion.

## Source and workflow

* `studio-source/service/desk.mjs`: existing optional `/desk/operations/` gets the approved branded Studio product rail, responsive schedule-first order when real projects exist, current workspace/client/project context, actual booking state labels and event timezone, compact controls and scoped Gallery link. Existing client/project creation, rename, booking revisions, staff conflict detection, team/project access, lost-ack readback, operator-specific activation workflows, and payment boundaries remain server-owned. Workspace choice is deliberate when multiple are returned; only the same verified subject's still-authorized selection may be restored. The expected project-staff 404 is handled without rendering stale privileged data. Unsaved booking changes are retained when discard is cancelled, and the user is warned before navigation. Calendar-period boundaries use the browser timezone; the booking timestamps are displayed in their event-specific timezone. This is an agenda/list, not a completed visual month-grid or Google calendar sync.
* `studio-source/service/directory-pilot.mjs`: existing optional `/desk/directory/` uses the same identity and shell. Real server list/page results, client/project stage, deadline, selected record revision, actual full-width notes/deliverables fields, explicit current selection, scoped creation link, archive/restore and recoverable conflicts. Typed stale notes are not silently replaced; confirm reload or stay with the unsaved fields. An independently reproduced post-PUT failed-GET previously removed the editor and misleadingly implied unsaved work. The confirmed revision receipt now advances the saved state without clearing fields before readback; a refresh failure is explicitly from a confirmed save and authorization loss clears private scope. Workspace selection remains permission-bound. Studio business profile saves through existing versioned API. No fictional row or metric is added to an actual account.
* `studio-source/service/tests/operations.browser.cjs`: expanded existing comprehensive native Workerd/D1 browser test, isolated synthetic identity and fixture purchase only. The same-origin approved raster symbol is provided from the exact checked-in static asset in the browser fixture. The underlying permission APIs, mutation handling, schemas and entitlement remain unchanged.

## Executed local tests

Existing baseline native test 1/1 passed (17.37 s and separately 15.15 s for directory captures). Final exact stabilized candidate 1/1 passed (17.45 s wall; test 16.00 s); zero failed/skipped tests and page errors. Node checked both changed source modules for syntax. Independent reviewer reproduced baseline confirmed-save/readback RED and reran corrected exact final code/test on current dependency blobs: 1/1 pass, 17.53s. Explicit revision/lock wait prevents a test-only programmatic selection from bypassing the inert pending controls. The latest merged recipient dependency (not a changed file) was also matched to Git blob `6bbd3866f7fe36f44696a284544dd51b7cbdbc48`. Browser Chromium 158 on an isolated local environment; synthetic D1 data and identity only, no real hardware/provider or live deployment.

The expanded test covers real synthetic operator request/decline/purchase fixture activation/expiration/reissue; member access and revocation; actual client/project creation; project-specific roles; booking creation, overlap, time-zone/DST, partial network/lost-ack recovery, cancellation, search and booking history; unsaved booking discard cancellation; directory pagination, search, current server stage/deadline, actual revision conflict (typed text kept), cancel reload and then accept latest saved record, independently reproduced confirmed PUT followed by failed GET (native D1 exact increment and saved note, editor retained and truthful saved/refresh-failed state, no duplicate write), archive/restore with server acknowledgment, cross-studio access denial, profile persistence and existing costing guard. It creates a real synthetic **Kannada/English long project name** through the native collection endpoint and verifies display at 320/390. It checks responsive control/document bounds at 320/360/390/768/1440 (also 1024), calendar positioned before setup when populated, labels, native full-width notes and 44px archive label targets. Not a blanket screen-reader/axe/physical-device/line-by-line acceptance pass.

Reproduce from the candidate repository:
```sh
STUDIO_OFFICE_CAPTURE_DIR=/tmp/studio-ops-directory-captures \
PLAYWRIGHT_CHROMIUM_EXECUTABLE=/path/to/chromium \
node --test studio-source/service/tests/operations.browser.cjs
```

## Actual visual comparison (synthetic fixture, not a mock)

| Surface | Desktop before | Desktop after | Phone before | Phone after |
|---|---|---|---|---|
| Booking operations | [1440](studio-ops-directory-ux/office-before-1440.webp) | [1440](studio-ops-directory-ux/office-after-1440.webp) | [390](studio-ops-directory-ux/office-before-390.webp) | [390](studio-ops-directory-ux/office-after-390.webp) |
| Directory | [1440](studio-ops-directory-ux/directory-before-1440.webp) | [1440](studio-ops-directory-ux/directory-after-1440.webp) | [390](studio-ops-directory-ux/directory-before-390.webp) | [390](studio-ops-directory-ux/directory-after-390.webp) |
| Long project name created through actual native API | — | — | [320](studio-ops-directory-ux/directory-long-320.webp) | [390](studio-ops-directory-ux/directory-long-390.webp) |

Baseline booking action was buried after the access/client/team forms (on the 390 full-page capture below 2000px); the new selected-workspace calendar and New ceremony action appear in the first viewport (approximately y485, 390px). The baseline directory wrapped its notes/textarea labels and had a detached oversize checkbox; the after view has a real selected-record panel, exact server revision, named status, aligned search controls, screen-width notes and an accessible archive label. At 320 the compact account label retains access; long Kannada/English text wraps with no overflow. Intentional narrow layout: a period/booking agenda rather than squeezing a month grid; when a record is opened on mobile focus proceeds to real editor. Photos/camera/payment are not mocked into this surface.

## Design and benchmark evidence

Approved sources: [DESIGN.md](../../../DESIGN.md), [project design skill](../../../.agents/skills/shubhavele-design/SKILL.md), [UX-01](../requirements/professional-ui-ux-v1.md) and the existing approved normal Studio product shell/brand icon. Bounded reuse, not a new visual direction. Semantic palette reuses approved Studio tokens (ink #243730, surface #fff, base #f7f7f0, control border #78897e, rail #203e35); actual text state labels remain visible. Token contrast computed with WCAG relative luminance: ink/base 11.73:1, muted/base 5.94:1, control border/white 3.70:1, white/accent 10.13:1, focus/base 3.79:1. These token checks do not replace full screen-reader or contrast audits. The approved original brand-symbol asset is SHA-1 Git blob `2994351522fca81ec2a0dd373ac4198a1aa96e61`. Read project Impeccable SKILL version 4.12.0 and [auditor setup](../../../research/skills/design-auditor-setup.md) as the primary design guidance; the pinned compiled detector was not available in this isolated checkout. No third-party installer/hooks/download were run and no detector pass is claimed. Required independent screenshot/code review remains distinct from the author’s test.

First-party competitor documentation checked 24 Dec 2026 (documented capability/guide, **not a matched live UI performance comparison**):

- [Pixieset projects workflow](https://help.pixieset.com/hc/en-us/articles/24724197072397-Using-projects-to-organize-your-client-work) documents grouped client project work, stage visibility, list/board choice and archive restoration. This improvement prioritizes actual local stage/deadline, record selection and current-version edit; full project board and cross-deliverable document management are not implemented by this change.
- [Pixieset contact management](https://help.pixieset.com/hc/en-us/articles/4405174014861-Managing-clients-leads-and-other-contacts) describes contacts with linked client work. We show a scoped workspace and selected client/project stage and preserve private notes; not a full lead/contact integration.
- [Pixieset booking and scheduling guide](https://help.pixieset.com/hc/en-us/articles/8379317938701-Getting-Started-with-Booking-Scheduling) describes distinct session/calendar tasks and booking intake settings. We keep the real server booking agenda and direct new-ceremony action visible, display state and event timezone, and preserve actual conflict/readback handling. No booking page/payment, Google Calendar, online availability, competitor copying or superiority claim.

## Exact candidate source blobs

- desk: `0da605ab35738f1a958737d0680a6e07af825db8`
- directory: `d7ff9ae3c9977ca111c2ec7b8cec8a967fc4b5c0`
- operations browser test: `89d69f1ca213c64c397cdcf390f7505141e1d4a4`

The original UI/test preimages were rechecked unchanged on main `222bbc50d053ad9db40df08275afdc541522d87e`. Concurrent recipient/album release changes are outside this diff and remain independently tested.

## Release limitations

The existing optional Studio operations/directory route flags have not been changed. Before offering these areas to a real owner or customers, verify the exact active route and signed-in permitted workspace, corresponding schemas/options and entitlement on the intended environment, plus UX-01 independent reviewer and applicable security/release check. No formal scenario newly accepted merely from this local test. Actual account data, public booking, payment provider integration, physical cameras, real AI and broader product modules remain separate.
