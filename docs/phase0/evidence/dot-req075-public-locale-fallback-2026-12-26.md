# REQ-075 public locale registry fallback coverage (2026-12-26)

Pinned base 22962381bffbbf372f08476bbd4a22127e4ee9f1. Existing pure locale helper unchanged from eec35a157. Existing #135 draft application localization scope remains untouched.

This test-only addition covers three ordinary public guest label keys: skip, open invitation, event details. Strict approved-resource lookup returns the exact existing approved English label for EN directly and for KN/HI/configured optional TA with true fallback flag. Draft lookup checks pending Kannada and Hindi approval/locale flags only; no draft string rendered or new translation introduced. Missing ordinary key returns null.

Independent exact source-equivalent V8 run passed both groups, 31 equivalent assertions across 19 matrix cases (12 strict, six draft, one missing), no skips/failures. Native Node and normal combined build remain separate gates. No route mounting, actual language selection, storage/settings/account, media, browser, font or full REQ-075 acceptance; reviewed translated copy and actual editor/guest/email parity remain open.
