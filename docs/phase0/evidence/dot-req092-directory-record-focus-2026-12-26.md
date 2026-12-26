# REQ-092 / UX-01 — Directory keyboard record selection reaches the exact editor

26 December 2026 IST. Exact baseline directory source 5807d8a9a039eb1be6012ecc376f19a28c6d8cbe and actual desk CSS source 657ebc68555b0df1024688ff98437d40aa4d67c5, verified on current main 79c4063a9bb6552ba760cad97dd0080fe0e9b4a2 before edit (prior public-only serial movement did not change these blobs). [Reservation](https://github.com/Spidy092/shubhavele/issues/111#issuecomment-8085842587). Existing #233 selected-client handoff and all role/API/card data unchanged; held #158 is separate booking/office path.

## Skill-based scoped review and causal defect

Read AGENTS, AGENT-HANDOFF, DESIGN, Shubhavele design workflow 0c90e568, Impeccable 2692176a (Operate, manual, hooks off), SaaS UI c5932e63, UX-01 ce1449c3, webapp-testing and craft-floor 53e42cc7. Existing project reference: [Carbon data table usage](https://carbondesignsystem.com/components/data-table/usage/), documented in project SaaS reference 25 December 2026; task is keyboard open an exact row and keep context. No external reference assets fetched or new visual direction. Local scratch lacks the project Impeccable launcher, so manual source/render review only; no automated scan or installation claim.

Actual directoryPilot.page + CSS rendered in Chromium with intercepted fictional verified-context GET DTO, not actual private Worker, current identity/authorization, persisted case or live records. Open exact mixed English/Kannada project via Enter. At all 320/360/390/768/1440 CSS widths independent baseline audit observed activeElement BODY after region unlocked; next Tab went to second project row, not opened editor, despite correct selected project. No horizontal overflow, unexpected requests or page errors. Full-page before/after captures retained locally; manually reviewed 390 and 1440: correct selected row, heading lacks focus; narrow editor beyond first screen. Brand image deliberately not fetched in this fixture. No full visual/contrast/font audit or physical devices claimed.

Exact source: directory `act` L242+ sets root.inert until finally, prior mobile `edit` L421 focus occurs while inert; explicit row opener L479 only invokes edit. Candidate `studio-source/service/directory-pilot.mjs` 2bc4a347f8362e08dce185722f1f9b79701d81c6 changes ONLY explicit result opener callback. Capture current epoch and connected opener, and on successful exact current editor opening select its actual h2; after act releases inert, animation frame focuses only current connected target when focus is on document body/html. Dirty discard refusal or failed GET restores opener when connected; stale epoch, changed editor, detached denial or intentionally focused other control prevents focus steal. Existing shared act/edit/selection/role/API/dirty state unchanged. No new role, data, project link or submission.

## Final same-test causal receipt

New `studio-source/service/tests/directory-record-focus.browser.cjs` c352fdbd8f7a11ba181a37626f9ad1eb640a2546, exact baseline source hashes checked. Node24.24.0, locked Playwright1.65.1, existing pinned Chromium158.0.8127.0 (@sparticuz/chromium158.0.1). `DIRECTORY_RECORD_FOCUS_CAPTURE=<local dir> PLAYWRIGHT_CHROMIUM_EXECUTABLE=<local existing Chromium> node --test studio-source/service/tests/directory-record-focus.browser.cjs`.

- Exact baseline 0/2 (4.112s/4.205s test; process9.640s). Actual focused editor didn't receive focus; failed GET didn't restore explicit opener. Separate five-width baseline audit as noted above.
- Candidate **2/2 PASS** (12.203s + 5.323s, process18.676s), no skip/fail/cancel. Actual keyboard opens exact record and focuses current h2 visibly within viewport at five widths; subsequent Tab reaches Project stage, no horizontal overflow. Dirty refusal retains unchanged fictional notes/current editor and connected opener; 503 restores opener, keeps editor; delayed successful record open retains intentionally focused outside rail link; 403 removes private editor, no detached focus restoration. Zero unexpected/non-GET requests/page errors. Source syntax pass. No PUT, actual role/grant, case/project mutation, protected operation, real data or actual access test.
- Actual matched 390 and 1440 screenshot review shows existing amber focus outline on selected editor heading, no visual redesign. Geometric viewport/focus-visible checks automated for all five widths. Captures local, not new public assets; no claim of native authority, AT or hosted acceptance.

| Width | Baseline after-open SHA256 | Candidate focused SHA256 |
|---:|---|---|
| 320 | 41ee953f13cc8b73b854cbef082f81712b6cbc7582d461e4a9a92717a106de2c | 29f26d3b628bd2ed390cf95c978eb181a26eaf4b89eb127a14ca5d7a968b45b0 |
| 360 | 3bd5434630d690b6c6e0d16d07004b84611719ad077ccc8bbeaacb7636a21a27 | 910f873b8b56d59089ed4e3495c4ea5f7012f15db381a206ff08363f78be7d94 |
| 390 | a7f77a3366646ce12c0878c6778566c19986557a95b726b638176f476815c5f5 | f86a46a44ab360a107a6b214932627da8a62c02fcccb87163c7191e193864a70 |
| 768 | af2316624551fe854e92b36206c1832569e50b32c34c2c1fb29d9cb31353da9b | 09f7085dcacde63145388cdc4df7c54eef1e52b26df044505b3c1d10cb2cc57 |
| 1440 | cdd2ad7ddda5c547b58e3a421e476d4902692bb8315ece0ef55456af1815ba03 | c1b81ff2bbad084ef357800b6c00eb3a18048909c18a716cfcf61d5c86b7a70c |

Independent exact peer review required, designated current source integration/check/build and actual live release owner separate. No publication, source merge, deployment, protected operation or formal REQ-092 acceptance in developer receipt.
