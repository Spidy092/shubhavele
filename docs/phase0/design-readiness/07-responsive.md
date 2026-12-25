# Responsive and state matrix

All rows are planned tests. Record outcomes against revision and fixture. Use [screen matrix](03-screens.csv) for roles and acceptance exercises. For every row, exercise initial load, no data, populated, long text, invalid input, provider failure, denied, expired, offline and recovery where relevant. Add pending, duplicate, stale version and quota on writes. Record N/A with reason for inapplicable states. Use English, Kannada and Hindi plus mixed names. Check 200% text, keyboard, landscape, missing assets and reduced motion.

| Screen | Task | 320 and 360 px | 390 px | 768 px | 1440 px | Critical failure transition |
| --- | --- | --- | --- | --- | --- | --- |
| CU-01 | Catalogue and occasion filters | Key fields then details | Filter drawer and clear | Compact rows, scoped sort | Table and stable pagination | Failed query → preserve scope and filters |
| CU-02 | Invitation demo | Fit media, stack actions | Keep caption visible | Grid with selection count | Compare versions, preserve crop | Asset fails → retry one, keep selection |
| CU-03 | Save the Date collection | Stack labels and controls | Action clear of keyboard | Group related fields | Constrain line length, retain context | Retry or return → preserve safe context |
| CU-04 | Save the Date demo | Stack labels and controls | Action clear of keyboard | Group related fields | Constrain line length, retain context | Retry or return → preserve safe context |
| CU-05 | Temporary invitation | Stack labels and controls | Action clear of keyboard | Group related fields | Constrain line length, retain context | Retry or return → preserve safe context |
| CU-06 | Guest section editor | Stack labels and controls | Action clear of keyboard | Group related fields | Constrain line length, retain context | Retry or return → preserve safe context |
| CU-07 | Local photographs | Fit media, stack actions | Keep caption visible | Grid with selection count | Compare versions, preserve crop | Asset fails → retry one, keep selection |
| CU-08 | Anonymous preview | Fit media, stack actions | Keep caption visible | Grid with selection count | Compare versions, preserve crop | Asset fails → retry one, keep selection |
| CU-09 | Register and sign in | Single column, keyboard clear | Wrap help and errors | Bounded form | Readable form width | Expired → reauthenticate without leaked state |
| CU-10 | Verification and recovery | Single column, keyboard clear | Wrap help and errors | Bounded form | Readable form width | Expired → reauthenticate without leaked state |
| CU-11 | Claim local draft | Stack labels and controls | Action clear of keyboard | Group related fields | Constrain line length, retain context | Retry or return → preserve safe context |
| CU-12 | Account and password | Single column, keyboard clear | Wrap help and errors | Bounded form | Readable form width | Expired → reauthenticate without leaked state |
| CU-13 | Invitation dashboard | Key fields then details | Filter drawer and clear | Compact rows, scoped sort | Table and stable pagination | Failed query → preserve scope and filters |
| CU-14 | Create invitation | Stack labels and controls | Action clear of keyboard | Group related fields | Constrain line length, retain context | Retry or return → preserve safe context |
| CU-15 | Save the Date drafts | Stack labels and controls | Action clear of keyboard | Group related fields | Constrain line length, retain context | Retry or return → preserve safe context |
| CU-16 | Printable workspace | Fit media, stack actions | Keep caption visible | Grid with selection count | Compare versions, preserve crop | Asset fails → retry one, keep selection |
| CU-17 | Owner editor | Stack labels and controls | Action clear of keyboard | Group related fields | Constrain line length, retain context | Retry or return → preserve safe context |
| CU-18 | Event schedule | Stack labels and controls | Action clear of keyboard | Group related fields | Constrain line length, retain context | Retry or return → preserve safe context |
| CU-19 | Cover media | Stack labels and controls | Action clear of keyboard | Group related fields | Constrain line length, retain context | Retry or return → preserve safe context |
| CU-20 | Sections | Stack labels and controls | Action clear of keyboard | Group related fields | Constrain line length, retain context | Retry or return → preserve safe context |
| CU-21 | Save failure | Stack labels and controls | Action clear of keyboard | Group related fields | Constrain line length, retain context | Retry or return → preserve safe context |
| CU-22 | Concurrent edits | Stack labels and controls | Action clear of keyboard | Group related fields | Constrain line length, retain context | Retry or return → preserve safe context |
| CU-23 | Private preview | Fit media, stack actions | Keep caption visible | Grid with selection count | Compare versions, preserve crop | Asset fails → retry one, keep selection |
| CU-24 | Shared preview | Fit media, stack actions | Keep caption visible | Grid with selection count | Compare versions, preserve crop | Asset fails → retry one, keep selection |
| CU-25 | Hosting and quote | Stack labels and controls | Action clear of keyboard | Group related fields | Constrain line length, retain context | Retry or return → preserve safe context |
| CU-26 | Payment status | Stack labels and controls | Action clear of keyboard | Group related fields | Constrain line length, retain context | Retry or return → preserve safe context |
| CU-27 | Payment return | Stack labels and controls | Action clear of keyboard | Group related fields | Constrain line length, retain context | Retry or return → preserve safe context |
| CU-28 | Orders | Key fields then details | Filter drawer and clear | Compact rows, scoped sort | Table and stable pagination | Failed query → preserve scope and filters |
| CU-29 | Subscription | Stack labels and controls | Action clear of keyboard | Group related fields | Constrain line length, retain context | Retry or return → preserve safe context |
| CU-30 | Publish and republish | Stack labels and controls | Action clear of keyboard | Group related fields | Constrain line length, retain context | Retry or return → preserve safe context |
| CU-31 | Correction review | Stack labels and controls | Action clear of keyboard | Group related fields | Constrain line length, retain context | Retry or return → preserve safe context |
| CU-32 | Public invitation | Stack labels and controls | Action clear of keyboard | Group related fields | Constrain line length, retain context | Retry or return → preserve safe context |
| CU-33 | Preview recipient | Fit media, stack actions | Keep caption visible | Grid with selection count | Compare versions, preserve crop | Asset fails → retry one, keep selection |
| CU-34 | Account unavailable | Single column, keyboard clear | Wrap help and errors | Bounded form | Readable form width | Expired → reauthenticate without leaked state |
| CU-35 | Template switch and history | Stack labels and controls | Action clear of keyboard | Group related fields | Constrain line length, retain context | Retry or return → preserve safe context |
| CU-36 | Custom domain settings | Stack labels and controls | Action clear of keyboard | Group related fields | Constrain line length, retain context | Retry or return → preserve safe context |
| CU-37 | Collaborators | Stack labels and controls | Action clear of keyboard | Group related fields | Constrain line length, retain context | Retry or return → preserve safe context |
| CU-38 | RSVP settings and response | Stack labels and controls | Action clear of keyboard | Group related fields | Constrain line length, retain context | Retry or return → preserve safe context |
| CU-39 | Guest directory and messages | Key fields then details | Filter drawer and clear | Compact rows, scoped sort | Table and stable pagination | Failed query → preserve scope and filters |
| CU-40 | Wishes and moderation | Stack labels and controls | Action clear of keyboard | Group related fields | Constrain line length, retain context | Retry or return → preserve safe context |
| CU-41 | Site analytics | Key fields then details | Filter drawer and clear | Compact rows, scoped sort | Table and stable pagination | Failed query → preserve scope and filters |
| CU-42 | Custom build and support | Stack labels and controls | Action clear of keyboard | Group related fields | Constrain line length, retain context | Retry or return → preserve safe context |
| CU-43 | Planning and attendance | Stack labels and controls | Action clear of keyboard | Group related fields | Constrain line length, retain context | Retry or return → preserve safe context |
| CU-44 | Assisted writing | Stack labels and controls | Action clear of keyboard | Group related fields | Constrain line length, retain context | Retry or return → preserve safe context |
| CU-45 | Welcome, guided creation and progress | Stack labels and controls | Action clear of keyboard | Group related fields | Constrain line length, retain context | Retry or return → preserve safe context |
| CU-46 | Template favorites | Stack labels and controls | Action clear of keyboard | Group related fields | Constrain line length, retain context | Retry or return → preserve safe context |
| CU-47 | Active sessions and help | Stack labels and controls | Action clear of keyboard | Group related fields | Constrain line length, retain context | Retry or return → preserve safe context |
| ST-01 | Sign in & select workspace | Single column, keyboard clear | Wrap help and errors | Bounded form | Readable form width | Expired → reauthenticate without leaked state |
| ST-02 | Studio overview | Key fields then details | Filter drawer and clear | Compact rows, scoped sort | Table and stable pagination | Failed query → preserve scope and filters |
| ST-03 | Client directory | Key fields then details | Filter drawer and clear | Compact rows, scoped sort | Table and stable pagination | Failed query → preserve scope and filters |
| ST-04 | Client record and permissions | Single column, keyboard clear | Wrap help and errors | Bounded form | Readable form width | Expired → reauthenticate without leaked state |
| ST-05 | Enquiries and booking pipeline | Stack labels and controls | Action clear of keyboard | Group related fields | Constrain line length, retain context | Retry or return → preserve safe context |
| ST-06 | Calendar and scheduling conflict | Stack labels and controls | Action clear of keyboard | Group related fields | Constrain line length, retain context | Retry or return → preserve safe context |
| ST-07 | Project queue | Key fields then details | Filter drawer and clear | Compact rows, scoped sort | Table and stable pagination | Failed query → preserve scope and filters |
| ST-08 | Project details and activity | Stack labels and controls | Action clear of keyboard | Group related fields | Constrain line length, retain context | Retry or return → preserve safe context |
| ST-09 | Client brief collection | Stack labels and controls | Action clear of keyboard | Group related fields | Constrain line length, retain context | Retry or return → preserve safe context |
| ST-10 | Invitations and Save the Dates | Stack labels and controls | Action clear of keyboard | Group related fields | Constrain line length, retain context | Retry or return → preserve safe context |
| ST-11 | Invitation editor · content and design | Single column, keyboard clear | Wrap help and errors | Bounded form | Readable form width | Expired → reauthenticate without leaked state |
| ST-12 | Static invitation and stationery editor | Stack labels and controls | Action clear of keyboard | Group related fields | Constrain line length, retain context | Retry or return → preserve safe context |
| ST-13 | Private invitation proof & decision | Fit media, stack actions | Keep caption visible | Grid with selection count | Compare versions, preserve crop | Asset fails → retry one, keep selection |
| ST-14 | Gallery list & contact sheet | Fit media, stack actions | Keep caption visible | Grid with selection count | Compare versions, preserve crop | Asset fails → retry one, keep selection |
| ST-15 | Import photos & recover interrupted uploads | Fit media, stack actions | Keep caption visible | Grid with selection count | Compare versions, preserve crop | Asset fails → retry one, keep selection |
| ST-16 | Couple/family selection and retouching | Stack labels and controls | Action clear of keyboard | Group related fields | Constrain line length, retain context | Retry or return → preserve safe context |
| ST-17 | Approved selection & handoff into Album | Fit media, stack actions | Keep caption visible | Grid with selection count | Compare versions, preserve crop | Asset fails → retry one, keep selection |
| ST-18 | Album spread editor | Fit media, stack actions | Keep caption visible | Grid with selection count | Compare versions, preserve crop | Asset fails → retry one, keep selection |
| ST-19 | Private album proof and revision feedback | Fit media, stack actions | Keep caption visible | Grid with selection count | Compare versions, preserve crop | Asset fails → retry one, keep selection |
| ST-20 | Album output, PDF proof & delivery | Fit media, stack actions | Keep caption visible | Grid with selection count | Compare versions, preserve crop | Asset fails → retry one, keep selection |
| ST-21 | Live Photos event setup and operating mode | Fit media, stack actions | Keep caption visible | Grid with selection count | Compare versions, preserve crop | Asset fails → retry one, keep selection |
| ST-22 | Event-day capture console | Stack labels and controls | Action clear of keyboard | Group related fields | Constrain line length, retain context | Retry or return → preserve safe context |
| ST-23 | Processing, consent & manual release | Stack labels and controls | Action clear of keyboard | Group related fields | Constrain line length, retain context | Retry or return → preserve safe context |
| ST-24 | Guest QR & access administration | Stack labels and controls | Action clear of keyboard | Group related fields | Constrain line length, retain context | Retry or return → preserve safe context |
| ST-25 | Guest photo access · manual first | Fit media, stack actions | Keep caption visible | Grid with selection count | Compare versions, preserve crop | Asset fails → retry one, keep selection |
| ST-26 | Team roles & project assignments | Single column, keyboard clear | Wrap help and errors | Bounded form | Readable form width | Expired → reauthenticate without leaked state |
| ST-27 | Brand, presets and reusable creative assets | Stack labels and controls | Action clear of keyboard | Group related fields | Constrain line length, retain context | Retry or return → preserve safe context |
| ST-28 | Usage, allowance, plans and platform billing | Key fields then details | Filter drawer and clear | Compact rows, scoped sort | Table and stable pagination | Failed query → preserve scope and filters |
| ST-29 | Studio settings & support | Stack labels and controls | Action clear of keyboard | Group related fields | Constrain line length, retain context | Retry or return → preserve safe context |
| ST-30 | Project delivery, hosting and handover | Stack labels and controls | Action clear of keyboard | Group related fields | Constrain line length, retain context | Retry or return → preserve safe context |
| ST-31 | Archive, restore & continuity queue | Key fields then details | Filter drawer and clear | Compact rows, scoped sort | Table and stable pagination | Failed query → preserve scope and filters |
| ST-32 | Event cost estimate and quote | Stack labels and controls | Action clear of keyboard | Group related fields | Constrain line length, retain context | Retry or return → preserve safe context |
| ST-33 | Mobile first · four core journeys | Stack labels and controls | Action clear of keyboard | Group related fields | Constrain line length, retain context | Retry or return → preserve safe context |
| ST-34 | Shared failure, empty and recovery states | Single column, keyboard clear | Wrap help and errors | Bounded form | Readable form width | Expired → reauthenticate without leaked state |
| SA-01 | Owner authentication & MFA | Single column, keyboard clear | Wrap help and errors | Bounded form | Readable form width | Expired → reauthenticate without leaked state |
| SA-02 | Platform overview | Key fields then details | Filter drawer and clear | Compact rows, scoped sort | Table and stable pagination | Failed query → preserve scope and filters |
| SA-03 | Scoped operator workbench | Stack labels and controls | Action clear of keyboard | Group related fields | Constrain line length, retain context | Retry or return → preserve safe context |
| SA-04 | Customer directory | Key fields then details | Filter drawer and clear | Compact rows, scoped sort | Table and stable pagination | Failed query → preserve scope and filters |
| SA-05 | Customer detail & account recovery | Single column, keyboard clear | Wrap help and errors | Bounded form | Readable form width | Expired → reauthenticate without leaked state |
| SA-06 | Studio applications & provisioning | Stack labels and controls | Action clear of keyboard | Group related fields | Constrain line length, retain context | Retry or return → preserve safe context |
| SA-07 | Studio workspace & team administration | Stack labels and controls | Action clear of keyboard | Group related fields | Constrain line length, retain context | Retry or return → preserve safe context |
| SA-08 | Private pricing catalogue | Key fields then details | Filter drawer and clear | Compact rows, scoped sort | Table and stable pagination | Failed query → preserve scope and filters |
| SA-09 | Plan detail, limits & version history | Stack labels and controls | Action clear of keyboard | Group related fields | Constrain line length, retain context | Retry or return → preserve safe context |
| SA-10 | Storage, trial & usage control | Key fields then details | Filter drawer and clear | Compact rows, scoped sort | Table and stable pagination | Failed query → preserve scope and filters |
| SA-11 | Template catalogue & launch inventory | Key fields then details | Filter drawer and clear | Compact rows, scoped sort | Table and stable pagination | Failed query → preserve scope and filters |
| SA-12 | Exact candidate review & release request | Stack labels and controls | Action clear of keyboard | Group related fields | Constrain line length, retain context | Retry or return → preserve safe context |
| SA-13 | Support case workbench | Stack labels and controls | Action clear of keyboard | Group related fields | Constrain line length, retain context | Retry or return → preserve safe context |
| SA-14 | Abuse, takedown & rights requests | Stack labels and controls | Action clear of keyboard | Group related fields | Constrain line length, retain context | Retry or return → preserve safe context |
| SA-15 | Orders & payment reconciliation | Key fields then details | Filter drawer and clear | Compact rows, scoped sort | Table and stable pagination | Failed query → preserve scope and filters |
| SA-16 | Refunds, disputes & adjustments | Stack labels and controls | Action clear of keyboard | Group related fields | Constrain line length, retain context | Retry or return → preserve safe context |
| SA-17 | Hosting, publishing & renewal operations | Stack labels and controls | Action clear of keyboard | Group related fields | Constrain line length, retain context | Retry or return → preserve safe context |
| SA-18 | Media, AI, consent & rights | Stack labels and controls | Action clear of keyboard | Group related fields | Constrain line length, retain context | Retry or return → preserve safe context |
| SA-19 | Marketing attribution & product analytics | Key fields then details | Filter drawer and clear | Compact rows, scoped sort | Table and stable pagination | Failed query → preserve scope and filters |
| SA-20 | Immutable audit history & incidents | Key fields then details | Filter drawer and clear | Compact rows, scoped sort | Table and stable pagination | Failed query → preserve scope and filters |
| SA-21 | Permissions, grants & revocation | Single column, keyboard clear | Wrap help and errors | Bounded form | Readable form width | Expired → reauthenticate without leaked state |
| SA-22 | Settings, policies & integrations | Stack labels and controls | Action clear of keyboard | Group related fields | Constrain line length, retain context | Retry or return → preserve safe context |
| SA-23 | Mobile, empty, denied & retry states | Stack labels and controls | Action clear of keyboard | Group related fields | Constrain line length, retain context | Retry or return → preserve safe context |
| ST-X1 | Portfolio and optional storefront | Stack labels and controls | Action clear of keyboard | Group related fields | Constrain line length, retain context | Retry or return → preserve safe context |
| ST-X2 | Team activation | Single column, keyboard clear | Wrap help and errors | Bounded form | Readable form width | Expired → reauthenticate without leaked state |
| ST-X3 | Owner activation | Single column, keyboard clear | Wrap help and errors | Bounded form | Readable form width | Expired → reauthenticate without leaked state |

Reject page overflow, obscured focus, hidden errors, clipped script marks and inaccessible primary actions. For genuine two-dimensional content constrain scrolling to a labelled region. Save full-page and task detail evidence at each width with fixture and browser versions.
