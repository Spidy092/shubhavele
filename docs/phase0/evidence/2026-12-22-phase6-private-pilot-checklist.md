# Phase 6: first private laptop capture pilot

**Decision: not ready to pair or run a camera.** Source reviewed at `80e6594d21bad5db9c23dfc93b8e4f9b6ecad11c`; no device, provider, media or field trial was used. This is a go/no-go checklist, not a choice of camera, approved permissions or field sign-off.

## Two inputs needed from the studio

1. **One real setup:** exact camera model and firmware; card and reader or tether utility/version; laptop OS/version. Select one first intake method. I would start with explicit selection of completed files from a test card, then qualify tethering or a watched folder separately. Linux/Node 24 is the journal's verified test environment, not a supported camera/OS combination. Do not send credentials or customer photos.
2. **One authorized test:** name the studio owner who may enroll the device and stop the test, the individual operator, the isolated fictional event/function, and the approved local intake designation. Confirm how the operator may select and reopen completed files and who may revoke this permission. The required scope and questions are below; leave expiry, offline behavior and local retention undecided until recorded.

## Minimum controller and acceptance

| Gate | Before proceeding | Evidence or stop condition |
|---|---|---|
| **Pairing and revocation (LIVE-01 / D16, LP-01–03)** | A current, explicitly delegated owner or photographer can pair for the selected studio/workspace, project, event, function and device. A second shooter's grant is upload only; it never allows guest viewing, search, export or release. Device session expiry and emergency revoke need their own decision. [D16-A](../registers/decisions-log.csv) defines only the separate 24-hour studio-owner activation link. | Use two isolated studios with identical event names. Confirm the device writes only to its scoped event/function; closed event, another function and revoked device fail closed. Uncertain captures stay local for review; never silently reassign them. |
| **Local intake authority and completion (LIVE-02 / DEV-16 / D20, LP-04, LP-09–10, LP-12, LP-14–16)** | Controller, not Desk or a network request, binds a trusted app-private journal and gets only operator-selected, already-open completed handles. Define who grants/revokes the selected source; recheck scope before enqueue, retry and display, including after a scope switch or reboot. Producer must identify completed writes and stable source/version IDs across restart/card rollover; neither filename, camera time, checksum nor a quiet delay is that identity. | Use numbered fictional files and a known card manifest; interrupt a batch, restart with low space, reuse a basename on two authorized sources and compare exact outcomes. Real output: per source expected, queued, rejected or unresolved with reason; keep originals. No arbitrary input paths, filesystem scan or automatic watcher in this first test. |
| **Original custody is separate (LIVE-03 / DEV-20 / D20 and D10, LP-17–19, LP-22–25)** | Stay local until an approved private staging and immutable original path can verify scope, object version, bytes/checksum and safe format before linking to the gallery. No long-lived provider key on a camera, no public bucket and no released proof counted as an original. | The [current handoff test](2026-12-22-capture-gallery-proof.md) exercises a private review PNG only; it cannot satisfy original retrieval or print readiness. Do not call a local journal record or gateway acknowledgement “uploaded.” |
| **Readout and stop (LIVE-13 / DEV-26 / D23, LP-56, LP-58)** | Record the responsible operator, test ref, setup IDs, expected manifest, current counts and next action per exception. Record local disk requirements from the test owner, not a made-up default. | Stop intake and retain originals if authority, producer completion or disk state cannot be verified. If the manifest is incomplete, report total unknown; no completeness percentage or named pilot pass without reconciliation and independent approval. |

Use the [role matrix](../contracts/role-policy.csv), [device rules](../10-photography.md),
[local journal](../../../studio-source/capture/README.md), and
[controller handoff](../../../studio-source/capture/opt-in-retry-operator-view.md)
for implementation. The [Desk](../../../studio-source/service/README.md) serves
proofs; it is not the local controller. Do not widen its permission to reach
files. The local disk/retry helpers check only the scoped journal and authorized
handles; no device has been qualified.

Use the [first-photo rehearsal](2026-12-22-capture-first-proof-rehearsal.md) for the numbered disposable operator drill, command list and exception readout.

For this laptop test, cloud gateway, payment/spend, guest release, and biometrics are independent
gates and stay off. All cited field scenarios remain **Not run**.
