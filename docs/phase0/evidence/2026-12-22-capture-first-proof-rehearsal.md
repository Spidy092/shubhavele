# First-photo rehearsal: two source slots to one private proof

This is an operator worksheet for a disposable fictional event, not a compatibility list, a deployment plan or field acceptance. It complements the [go/no-go checklist](2026-12-22-phase6-private-pilot-checklist.md) and [transport research](2026-12-22-camera-transfer-qualification-research.md). Local fixture reference: [`785a629`](https://github.com/Spidy092/shubhavele/commit/785a629ec7e86b036350c2d7e05ed789915faf91). **No physical camera ran.**

## Fill in before a physical rehearsal

Obtain the owner's approval for one isolated test, the named operator who can stop it, the second operator if available, and the workspace/project/event/function scope. Record both actual model and firmware pairs, dedicated test cards, reader or tether utility/version, laptop OS/version, formats, explicit file grant and revocation rules, and a local capacity budget. Photograph only numbered cards or colour blocks; never use a client's card, personal image, real guest details, or biometric processing. Keep the synthetic originals until the named reviewer checks the exception list. If only one body is available, record a one-device trial; the two-source software fixture is not a second physical camera.

| Shortlist slot | Verify on the actual device before considering any connection |
|---|---|
| **A · Sony α7 IV (ILCE-7M4), reference v6.02** | Read the installed version and compare with [Sony's v6.02 firmware note](https://www.sony.co.in/electronics/support/e-mount-body-ilce-7-series/ilce-7m4/software/00280504). The [guide](https://helpguide.sony.net/di/ftp_2110/v1/en/contents/TP1000657890.html) documents explicit FTPS and root-certificate validation, not active FTP mode. If a secure transport trial is approved separately, record actual protocol/certificate acceptance and [per-image transfer state](https://helpguide.sony.net/di/ftp_2110/v1/en/contents/TP1000657886.html); a suffixed retry or “complete” state alone does not establish the source or independent receipt. |
| **B · Canon EOS R5 Mark II, reference v1.3.2** | Compare installed version with [Canon's v1.3.2 note](https://in.canon/en/support/0401187102) and [v1.3.0+ manual](https://cam.start.canon/en/C017/manual/html/index.html). The [transfer guide](https://cam.start.canon/en/C017/manual/html/UG-06_Network_0060.html) lists FTPS with certificate trust and separate SSH SFTP. Record what was actually negotiated and how the failed/unsent status changes after manual resume. Do not assume automatic retry after power-off or cancellation or equate its FTPS negotiation with Sony's. |

The recommended first approved physical path is manual selection of completed files from a test card. Record producer completion and independently expected bytes before selecting a handle. Unsupported firmware, missing completion evidence, or unapproved file and device grants mean **blocked**, not a reason to change settings or enable a receiver. Any later secure transfer trial needs a separately approved isolated receiver, scoped upload-only device authentication and revocation, authenticated certificate/server trust and no plaintext fallback. Record those outcomes without recording keys, passwords, bearer proof links, serial numbers or source paths. Do not hand bucket credentials to either camera. None of the local commands below offers a receiver endpoint.

## Numbered drill and readout

Use A/01, A/02, A/03, B/01 and B/02 as fictional event-manifest rows. These IDs specify the exercise, not a change to device identity rules. Preserve a separate authorized function/device/source/version per original; filename, suffix and camera time are not identity.

| Step | Operator action after approval | Required evidence or stop |
|---|---|---|
| **First frame** · LP-04/11 | Select the completed A/01 through the approved local method. Record when the frame was captured and when its exact local source is first accepted. | Journal reference, byte count and digest against independent known source bytes; local pending only. Record camera/receiver status independently if it exists. No way to prove the exact complete source means stop that item. |
| **Second source** · LP-12/15 | A/01 and B/01 have the same test basename but different bytes, from separate authorized sources; replay the same B/01 once. Test arrival in the opposite order. | Two distinct source references/bytes, no added row on exact replay and no function reassignment based on time/order/name. The separate upload-only permission and closed-scope denial remain field checks. |
| **Interruption and restart** · LP-09/10/16/17/25 | Pause transfer or stop the test process after A/01; A/02 completes later on the retained test card, A/03 has an intentionally malformed test copy, and B/01 continues independently. If qualified later, repeat with the approved outage/battery/card change. | After reopen, no inferred completion from a short/closed file. Preserve the earlier exact row, reconcile A/02 against its original, show incomplete or rejected A/03 separately with a reason, and do not hold the healthy source. Intentionally exclude B/02 with a recorded reason. Use an explicit budget and keep originals if disk space is insufficient. |
| **First private reviewer proof** · local companion to LP-46/49 | When A/01 is ready locally, have the authorized operator separately prepare only its private derivative for a named synthetic reviewer. Check the expected proof and revoke the disposable pass. | Record local acceptance, private proof availability and revoke outcome in separate columns. No link or original is granted by local capture alone. Record elapsed capture → approved private proof only in the lab; no live target, QR/guest release, public gallery, original delivery or print approval. |
| **Close** · LP-56/58 | Stop intake, retain the test originals, and show the reviewer the pinned manifest, current bins and next action per exception. | Record operator and reviewer, exact revision and command exits, redacted stage times, source byte/digest evidence, balances, stop reason and what is still blocked. With no trusted full population, record total **unknown** and no completion percentage. |

For a **known** five-row fictional manifest, an illustrative local-only final readout is: **0 independently verified originals, 1 rejected, 1 deliberately excluded, 3 unresolved** (local references awaiting independent immutable-original confirmation). Record e.g. **1 private review proof** separately; this is not a sixth source and cannot increment verified originals. If A/03 was only interrupted, keep it unresolved instead of claiming a format rejection. Do not use these example bins as observed physical counts. One complete report row needs: fixture source/version and grant alias · expected/observed bytes/digest · camera/receiver diagnostic · local sequence · independent original version or “none” · final disposition and reason · approved next action. Stop on mismatched scope, missing authority or unknown completion; never move the capture to another event by guess.

## Commands only for the local reference fixtures

Run from the isolated repo root on Linux/Node 24 with the repo's pinned Miniflare and an already available local Chromium/Playwright setup. These commands create disposable synthetic files and local services only; they do not run the physical exercise or connect to any account, camera, gateway or venue network.

```sh
node --test studio-source/capture/tests/*.test.mjs
node --test tests/capture-gallery-proof.workerd.test.mjs
CHROME_BINARY=/path/to/installed/chromium node studio-source/service/tests/staff-browser.cjs
```

The first command verifies local source identity, restart, interruption and operator retry. The second checks the separate isolated SQLite → Workerd proof boundary without equating it with an immutable original. The third observes a private synthetic browser reviewer path, exact proof bytes and revocation. Record actual per-command results below; all live/field LP rows remain **Not run**. A single PC or an emulated phone width does not qualify venue networking or a recipient's physical phone.

Verified in the pinned disposable checkout: Node v24.24.0, Miniflare
5.20261210.0. Capture suite: **38 passed, 0 failed, 0 skipped**. Isolated
capture/proof handoff: **1 passed, 0 failed, 0 skipped**. Existing browser
runner exited 0: 320/393px operator and 390px reviewer checks passed,
including oriented proof pixels, exact approval, and pass revocation.
Chromium viewport emulation is not a hardware or venue-network result.
