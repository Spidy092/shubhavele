# REQ-073 manual invitation sharing: current link certainty (2026-12-26)

Owner direction recorded in #111 and register work.csv row REQ-073: manual sharing now; any future automated reminder availability must be Super Admin configurable and disabled until separately approved. Original acceptance requires manual share links labeled as manual, and any future automated sends to use authorized recipients, suppress opt-outs and deduplicate retries. No scheduler, delivery provider, recipient/channel consent policy, contact list or message is created here. No real customer, provider, payment, external clipboard, publishing, guest-link navigation, QR download, artwork or media. This is a bounded manual action UI correction, not full REQ-073 acceptance.

## Exact source and ownership

Dependent reviewed #321 head `56b3b47daff541a9d257814f5fef2484385b0a64`, current main separately `6f8d1b8eb08aaf8ad6eb28601f76804e07bfa9f0`. Fresh 91 open PR exact path lists intersect studio/shell only intended #321/#316/#315/#139/#121; the new test and evidence paths are clear. Root reserved exact H shared studio.js only; I coordinated no concurrent shared edit. No shell edit necessary. Read AGENTS, AGENT-HANDOFF, DESIGN, design and Webapp Testing skills, SaaS UX01 existing product controls; existing direction retained, manually inspected rendered screenshots. Impeccable automated detector not run, no visual acceptance or full responsive audit.

Parent `public/app/studio.js` Git blob `d5618b134368fb46a316de5702018fc209a8867d`, final `677567dcf3c989ec1dc2c440b2bf835c5694e659`, exactly two small hunks:
- linkLine optional copy control defaults true, preserving previously existing shared preview links and labels.
- permanent guest-link call uses the existing publicationUncertain state to omit Copy link when status is unconfirmed, retaining the explicitly last-known link and existing Check publishing status guidance. For confirmed link only, existing copy and QR controls plus concise manual sharing cue: Share this link yourself. Invitations and reminders are not sent automatically.

No added request, permission gate, publish action, provider or timing. No change to existing QR predicate/ownership, private preview, formal, payment, readback, design-copy/source or retry behavior. This UI does not prevent manual copying from a user's already known URL; it removes the contradictory convenience action while the product explicitly warns against sharing. Existing denial status handling, stale read sequencing and pending tombstone policy unchanged; not asserted as newly fixed.

## Actual baseline and corrected local compiled browser

Used exact existing #321 actual one-route compiled parent (prior H build 1 page/3.81s, unchanged shell `00d404f1a266d13c2d7025ac34920b10858a5cdf`, HTML `8df6c5726c00a8e633a200b9c7ecb1e616671382`, canonical bundle `10bbaf62180a6626e7ad9ed810e4d9a53e9e79c3`, design-copy module `64b51d391d4d20a1b8cb199bf196f78a4cda7128`, CSS `c5c0e193c7e3a3e6b7200ebe039d0e86c70ae7d5`). Node 24.24.0, Playwright 1.65.1, Chromium 158.0.8127.0. Actual static JS is an unchanged-byte Astro public file, so after source syntax check, copy exact source into isolated dist/app/studio.js; both hashes final `677567dc...`. Full recursive dist comparison to exact parent shows only studio.js differs. No need to rebuild unchanged HTML/bundle, no full repository build claimed.

Exact new test `tests/customer-manual-invitation-sharing.browser.mjs` Git blob `f9c608eb99f1488483805796094fc663ef9ab9a7`, identical both executions. Uses actual compiled UI with fictional intercepted GET owner, invitation, publication and preview responses based on existing synthetic readback fixture; local browser clipboard stub captures only fictional URL in memory. All non-GET/external requests intercepted, zero observed; actual UI confirmed guest Copy keyboard Enter captured exactly one fictional URL, no actual clipboard write. Preview Copy stays visible through all states, QR is visible after confirmed reads and absent during failure, no QR/guest-link click. Last-known link and Check status remain. 390px reduced motion, exact equal-size capture before/after.

```sh
node --check public/app/studio.js
PLAYWRIGHT_CHROMIUM_EXECUTABLE=<existing pinned binary> CUSTOMER_PUBLICATION_CAPTURE_DIR=<isolated capture dir> \
node --test --test-concurrency=1 tests/customer-manual-invitation-sharing.browser.mjs
```

Baseline **0/1**, test 10185.198494ms, process 12881.282282ms, raw log Git blob `41e6d90deebfce806b0647814ffd968fe8e5c2fd`: all four 409, 503, network abort, malformed-state response yielded copyVisible true and lastKnown true, causal asserted failure; all other assertions reached beforehand passed. Corrected **1/1**, test 6442.31155ms, process 8280.776736ms (0 fail/skip/cancel), raw log Git blob `67e3cadbcad008397d4584a4828406231fa75f06`: all four copyVisible false and lastKnown true, confirmed copy restored each time with QR, private preview unaffected, manual text present; no page errors, writes or outside requests.

Actual local 390px captures SHA256:
- baseline/manual-confirmed-390.png d5def3d2a099b5f03edfbad18d74e66843ac7af052ed0f91c96591144af81460
- baseline/manual-uncertain-390.png 98b7ec25af1150e6b7e305d69ee41ac6e450a41247c56bfcd00b9664e20b7038
- candidate/manual-confirmed-390.png 05a8338a0c1a30b190b1d9c69bb1311f20c9550d42bae5d5dff9babc09490396
- candidate/manual-uncertain-390.png cb375a5bb5c4956bfa1acd958e0595e03bd5270feee914ebe4b039d6c3449d8b

Manually reviewed actual corrected narrow captures: confirmed link, copy, readable explicit manual copy text and QR; uncertain status has Check status and separately labeled last-known link, no contradictory copy or QR; unchanged private preview controls visible above. Not a broad multi-width/200%/AT design acceptance. Existing separate native funded initial publication test `b6b4390ed3ed3900b707f0b1fa64bc0a8b8bd199` proves native QR blocked before live and SVG/no-store after live in its prior technical fixture; not rerun. Existing prior readback test `171fc84338a2b5f2a8518f300a018a75bdb9c04e` asserts last-known/QR/publish/status not Copy; not rerun. #321 native copy result is a distinct new unpaid draft workflow, not manual sharing. No hosted activation or external delivery.

Future automation remains explicitly held: approved per-invitation sender/recipient eligibility and channel, evidenced consent and withdrawal/opt-out, per-recipient/function scope, exact cadence/time rules, status vocabulary and audit retention, repeat attempt idempotency, provider qualification and Super Admin default-off gate. None assumed or implemented here. No GitHub publication, no main/tracker/deployment change. Independent peer review required.
