# Journey and navigation maps

Numbers reference [screen IDs](03-screens.csv). Arrows express target task order, not proof of a wired link. Return to the initiating context after cancel. Revalidate permissions after each change. Use only disposable data for write tests.

| Journey | Path | Recovery and observable result |
| --- | --- | --- |
| Browse and create | CU-01 → CU-02 → CU-05 → CU-08 → CU-09 → CU-11 → CU-13 | Cancel authentication and return with local work. Retry claim exactly once. |
| Onboard and return | CU-45 → CU-14 → CU-17 → CU-13 → CU-47 | Skip guide, resume recent draft, request help and revoke another session. Favorites CU-46 stay private. |
| Edit and save | CU-17 → CU-18 → CU-19 → CU-20 → CU-23 | Simulate failure CU-21 and conflict CU-22. Verify chosen revision after reload. |
| Share and publish | CU-23 → CU-24 → CU-25 → CU-26 → CU-30 → CU-32 | CU-27 resolves uncertain payment. CU-31 corrects without changing URL. No live payment test. |
| Special formats | CU-03 → CU-04 → CU-15 or CU-16 | Keep Save the Date drafts and printable assets private. Verify export rights separately. |
| Manage site | CU-13 → CU-29 → CU-36 → CU-38 → CU-39 | Test grace day 15, detach fallback, default-off RSVP and guest privacy. |
| Studio admission | SA-06 → ST-X2 → ST-X3 → ST-01 → ST-02 | Team approval and purchase checks precede owner activation. Expiry or reissue rejects old access. Verify actual alternative entry paths before linking. |
| Book and assign | ST-03 → ST-04 → ST-05 → ST-06 → ST-26 → ST-07 | Recheck simultaneous bookings. Preserve client history and assignment after reschedule. |
| Client approval | ST-08 → ST-09 → ST-10 → ST-11 → ST-13 → ST-30 | Show pending approvals and named reviewer. Route changes to ST-29. New revision invalidates old approval. |
| Album | ST-14 → ST-15 → ST-16 → ST-17 → ST-18 → ST-19 → ST-20 | Retain selection and revision history. Record delivery receipt. Do not confuse favorites with approval. |
| Event | ST-32 → ST-21 → ST-22 → ST-23 → ST-24 → ST-25 → ST-31 | Preflight storage, battery, connectivity and fallback. Recover failed uploads, verify manual delivery, record completion and archive. |
| Operator | SA-01 → SA-02 → SA-03 → SA-04 → SA-05 | Search within scope, inspect account history and return. Deny customer-only sessions. |
| Studio controls | SA-06 → SA-07 → SA-10 → SA-21 → SA-20 | Check staff rights, usage and audit revocation. Reject self-grant. |
| Plans and operations | SA-08 → SA-09 → SA-17 → SA-22 → SA-20 | Track effective plan, feature flags, provider health and failed jobs. Preserve existing grants. |
| Support | CU-42 or ST-29 → SA-13 → SA-14 → SA-18 | Route to authorized assignee only when escalation applies. Confirm visible outcome without exposing private notes. |

