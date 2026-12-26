# REQ025 — Customer Saved Cards list read recovery (SW/H)

Current inspected main `6f8d1b8eb08aaf8ad6eb28601f76804e07bfa9f0`, 63 open PR file lists checked with no overlap for the three reserved paths. This is a narrow Customer account presentation/read-recovery change, not Studio operations, account authorization, or Save-Date editor deep-link recovery. Existing Save-Date editor route and shared invitation application script unchanged.

## Actual causal browser and candidate

On the existing compiled normal /app/ at 390×844, a fictional already-verified owner and valid full Save-Date capability response initiated a held Saved Cards GET. Prior direct probe held 12.032s: root hidden, Retry hidden, one list read/one capability read, no status. Releasing deliberately as 503 triggered the fresh capability check and existing error/Retry, and explicit Retry restored the fictional card. This demonstrates loss of action during the bounded observation, not proof of an infinite wait.

Dedicated browser baseline, existing unchanged local compile (`SAVE_DATE_STATIC_DIST=dist-off`, test name headers): **0/1**, 18.019s test / 20.218s process; the expected second fresh capability read was not reached within 15 seconds. Only baseline headers was executed. Actual candidate isolated Astro build of existing `src/pages/app/index.astro`, 1 page in 2.09s. Pinned existing Node v24.24.0, Playwright 1.65.1, Chromium 158.0.8127.0, mute audio, reduced motion. Local minimal Astro config, one route; no full production/site build.

Exact patch only existing `acq` in `src/studio/save-date-entry.mjs`: list-only linked AbortController and 10s deadline spanning Fetch and awaited JSON/body; existing scope abort propagated, timer/listener cleanup in finally. Capability checks retain original fail-closed behavior (no timeout added there). Existing `still`, fresh full capability/owner/scope comparison, conceal/list validation, existing status, Retry and continuation handling unchanged. A timeout maps through existing list error, and does NOT expose choices or Retry until fresh valid scope. No auto resubmit or write. This is not a global app/network recovery claim; capability hangs remain outside scope.

Final exact `node --test tests/save-date-account-read-recovery.browser.mjs` with LOCAL_CHROMIUM and candidate dist: **4/4**, 0 failures/skips/cancellations, 58.547s process.
- Headers held: 13.488s; real abort closes held local HTTP response, second full capability check occurs, existing error + Retry visible; keyboard Enter explicitly retries, exactly two list/four capability reads, expected fictional card link and status.
- Partial JSON body held: 14.259s; same actual abort/close, fresh check + explicit keyboard Retry and card link.
- Fresh capability returns 403: 14.330s; abort closes held list, current panel, retry and links remain concealed.
- Fresh capability returns otherwise well-shaped capability for different fictional owner: 12.112s; abort closes held list, existing stale-owner denial remains concealed.

Actual compiled product DOM + loopback HTTP fixture; synthetic auth/session/template/list DTOs, not actual identity, Worker/DB access or hosted product. All non-GET and unexpected API requests would fail tests; blocked off-origin requests and media/art URLs before fetch; no assets retrieved, no actual users, account actions, content edits, uploads, provider, payment or deployed product. No full-suite runner. No performance claim beyond local timings. No new visual affordance; manual Operate/UX01 review uses existing truthful recovery text and keyboard-native Retry, not independent detector audit. No screenshot claim.

## Source pins

| Path | Inspected main blob |
| --- | --- |
| src/studio/save-date-entry.mjs | bf620f08e76a6ebd87a611cfa3fa4789512c99b9 |
| src/pages/app/index.astro | 7e7d197ffde4ac076c1d19c73e0d7646018167e7 |
| src/lib/save-date-draft-contract.mjs | b6590e720c14d69766453d300f9b1339f88646f2 |
| workers/shared/invitation-themes.mjs | 9d7db1a86366d849b96f08abd22a74b9cab65664 |
| workers/shared/invitations.mjs | 1cacc9024f2a23310874b96131db51d0af474658 |
| public/app/studio.js | ffe30df688e9a9c5bd03312eb07a01e77c6cd193 |
| public/app/studio.css | c5c0e193c7e3a3e6b7200ebe039d0e86c70ae7d5 |
| src/studio/guest-naadu.js | 7617cfe0618584c2922cb77ddc59f97118fc0427 |
| src/studio/guest-entry.mjs | 9c4564e2581ed49c5ea91bc86e2de43d0acfc627 |
| src/studio/trial-applicant-entry.mjs | 24a2b8b70493bfcbcac5e4e5ef7527335f112614 |
| src/studio/local-guest-images.mjs | 6e3d134983bb9af4dda0c1ea66857c99261613b0 |
| src/lib/public-site-target.mjs | 07ab2b84225d008fce6aae9b51b6dbdd7a7fc599 |
| src/components/LocalPrivacyChoices.astro | be5d03e6fe9a15b668301c602b6688d060089201 |
| src/styles/base.css | 0228bc08dac816f411647b1baca6d06ed8de6bf1 |
| src/styles/save-date-account.css | bec180e153bc2068fa8460a5449b67ad6e5ad1f9 |
| src/printable/normal-entry-contract.mjs | 09a0f1779521267ada9ebb663fd8d5faebc6b9d4 |
| package-lock.json | 7d0ea766868447205925898ca2dcd6b8c37f4f70 |

Candidate source `5c32ce1fccb9c26509eba189db82bd8195a9583e`; exact final test `4a7f480a54846f2d0250d91bc93c43b99a666cdf`. Author only; two independent peer reviews, cross-Dot verification and controller-owned integration remain separate gates.
