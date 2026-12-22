# AT-F02: customer invitation time zone, midnight, missing time and past date

**Result:** All registered input conditions were exercised for one supported local Naadu customer invitation. Stored and visible ceremony wall times were consistent. Calendar/countdown behavior was not verifiable because the actual customer preview and published invitation do not offer those surfaces. A blank time did not invent a time, but produced no explicit TBA wording; no past-event indicator appeared. This is a measured acceptance gap, not an AT-F02 pass.

The [registered scenario](../registers/scenarios.csv) asks for an event time zone different from the viewer's, crossing a date boundary, an omitted time and passing the event date. It expects on-page times, countdowns and calendar downloads to use the defined event-time model consistently and label any conversion, and useful TBA/past behavior without false dates, negative countdowns, or double conversion.

## Exact test boundary

- Review source [`5a9241f4bfb361a38a42428cb7a724ce2f1eb3e9`](https://github.com/Spidy092/shubhavele/commit/5a9241f4bfb361a38a42428cb7a724ce2f1eb3e9). Compared all 503 runtime and fixture paths in the test's static/app/delivery/shared closure to the exact GitHub revision. Served compiled app HTML `381dec5ba0b25187775a02087f9e5d5855f76275`, studio JS `2c3ce20c18de9c327b232955ef56ffa43fe3b5eb`, customer HTML renderer `7b24457736d16d0c061dca7f83e11649f1c5fe3b`, payment test fixture `7b69269d5a8483c91c90e3d9507b7ef9ab1da3c7`.
- In the ordinary catalogue→customer editor path, a verified synthetic owner saved a Bengaluru main date with no main time and three enabled ceremonies. The D1 draft held the exact entered calendar fields and still did so after the owner reloaded. The signed-in private preview was exercised through the actual application; the same draft was purchased using only the loopback sandbox-shaped fixture and published by the real local scheduler to a separate delivery Workerd, using disposable D1/R2.
- In signed-out 390×844 Chromium contexts, six normal GETs returned 200, using browser time zones `America/Los_Angeles` and `Pacific/Auckland` and three fixed client clocks. At 2028-02-14 18:15 and 18:35 UTC, the event-zone local times straddled midnight (23:45 on February 14 and 00:05 on February 15), while the two viewers were also on different calendar days. At 2028-02-16 05:00 UTC, the event date was past. This emulates viewer clocks only; it does not test server hosting expiry.

## Confirmed vs missing

| Input | Owner preview and all six paid guest reads |
| --- | --- |
| Bengaluru welcome, February 14, 23:50 `Asia/Kolkata` | Monday, 14 February 2028 · 11:50 PM, with `Asia/Kolkata` label. Machine date/time stays the entered wall time `2028-02-14T23:50`. |
| Following ceremony, February 15, 00:10 `Asia/Kolkata` | Tuesday, 15 February 2028 · 12:10 AM, with `Asia/Kolkata` label. Machine date/time stays `2028-02-15T00:10`. No shifts occurred with either browser zone. |
| Family brunch, February 15, no time | Tuesday, 15 February 2028 plus the entered venue. No invented hour or AM/PM; no TBA explanation was rendered. |
| After the event date | The entered dates and venues still read cleanly at 390px; no explicit past-event indicator. Neither a countdown nor a customer calendar link was present before or after the date. |

Both viewers retained the same ceremony order and labels as the private preview. No horizontal overflow, signed-out cookies or observed owner page errors. Exactly one synthetic order/entitlement and one fixture create, confirmation, status read and capture read. The customer renderer and its [declared section schema](../../../workers/shared/invitations.mjs) do not provide a calendar or countdown here. An existing public demo calendar would contain demo details, not these saved customer dates; it was intentionally not used as a substitute.

**Acceptance recommendation:** Do not mark AT-F02 Passed. The cross-midnight display and truthful omission of a blank time are local evidence; calendar/download parity and countdown transitions have no runnable customer surface on this fixture. Record the observed omissions separately from any decision about whether to offer those features. No renderer change, policy choice, physical browser, mobile OS calendar-app interoperability, real payment, hosted request or release claim is covered.

## Requirement and policy boundary

- [REQ-009](../tickets/REQ-009.md) requires distinct function dates, times and venues and no shifted intended local time. This run supports that narrow wall-time behavior. It did not demonstrate timezone conversion: guest markup supplies local datetime and a named zone separately, and there was no calendar to verify.
- [REQ-083](../tickets/REQ-083.md) expects a download matching the published function, behind the same access restrictions where applicable. The missing customer download is an unimplemented capability in this fixture, not proof of an incorrect conversion. D02 confirms the personal-occasion scope; D03 launch-language decisions remain open.
- [REQ-084](../tickets/REQ-084.md) asks for scheduled, TBA, postponed, canceled and completed event states separate from hosting/payment. It requires deliberate guest wording, countdown and calendar changes while preserving site URL and purchased term. This owner could omit a time, not set the lifecycle state; static omission is not an implemented TBA state. The absence of a countdown means no past/negative countdown or status transition was proven. D05 is still Open in the [decisions register](../registers/decisions.csv); no hosting duration, renewal, grace, removal or cancellation behavior is inferred here.

One bounded next implementation candidate under the existing calendar requirement: derive a download for an already published, visible timed ceremony from its immutable saved date, time and named timezone, using the same current guest access boundary. Retest this exact Bengaluru midnight pair against its expected UTC instants (`18:20Z` and `18:40Z` on February 14, 2028) and preview/guest snapshot consistency without changing guest routes, entitlement rules, publishing policy, countdown or event lifecycle. Leave missing-time semantics and expiry behavior unresolved rather than inventing defaults.

## Reproduction and evidence identity

The opt-in diagnostic extends the committed [catalogue-owner browser fixture](../../../tests/catalogue-owner-browser.test.mjs) and changes only the local Chromium launch to use available shared memory. It intentionally asserts the current absent surfaces after collecting the successful owner and guest evidence, so a green diagnostic does not signify release acceptance.

```sh
d="$PWD/../tmp/time-zone"
mkdir -m 700 -p "$d/cache" "$d/runtime"
TMP="$d" TEMP="$d" TMPDIR="$d" XDG_CACHE_HOME="$d/cache" XDG_RUNTIME_DIR="$d/runtime" \
  PLAYWRIGHT_CHROMIUM_EXECUTABLE=/tmp/chromium \
  node --test --test-concurrency=1 --test-timeout=175000 \
  --test-name-pattern='AT-F02 exact native' tests/at-f02-native-time-zone-parity.probe.mjs
```

- Diagnostic: 1/1, zero skips, 12.84s case (15.96s command). Probe Git blob `1d8738fa2c9b7406a546031c93923939cebac01c`.
- Native log SHA-256 `5291a00c67d4e420c08ee1cb706821ff0e52cb921d2e1d091ababecbe96f5d64`; inspected past-date guest screenshot SHA-256 `f3b0a2f287770b958e7e4f36d105f92cf81cef8dc1e66084ec5634419931060a`.
