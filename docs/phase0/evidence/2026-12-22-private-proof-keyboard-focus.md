# Private proof-room keyboard focus

**Evidence scope:** existing private family/couple review only. Runtime and
fixture dependencies verified against review `0f034614aafda052e10087da74cac590fd94cf3f`.
This is a narrow accessibility correction, not an event guest portal, hosted
accessibility acceptance or device pairing.

The baseline local Chromium test activated a proof using Space, waited for the
successful save, and found focus had left the proof. Temporarily busy controls
now expose their busy/disabled state without removing keyboard focus; existing
write guards still prevent repeated operations. A normal edition conflict
loads the current selection and returns focus to the same actionable proof.
Finalization and a completed preview retry put focus on the updated count when
the former action is no longer available. A selected proof has a separate
visible keyboard focus outline.

```sh
CHROME_BINARY=/tmp/chromium node studio-source/review/worker-browser.cjs
```

Local Playwright Chromium exercised the actual localhost Workerd private
recipient and Desk with isolated D1/R2 and synthetic PNGs. Verified the saved
tile, continued keyboard order, focus after another browser's saved selection,
retry, final approval, and regression through exact-file JSON export. The
existing Desk fixture now waits for its async gallery selection to finish
before activating the next control; no Desk runtime was changed.

No real photographs, biometric processing, device or provider activity,
native screen reader, physical phone, external email or hosted operation was
used. Authentication, private preview/release rules and original availability
are unchanged. Phase 6/7 field cases and comprehensive accessibility
acceptance remain open.
