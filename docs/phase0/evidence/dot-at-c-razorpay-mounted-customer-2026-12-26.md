# Customer Razorpay TEST Standard Checkout — actual mounted local UI, 26 December 2026 IST

Exact root local-only shared hunk reservation [#111 8091823641](https://github.com/Spidy092/shubhavele/issues/111#issuecomment-8091823641). Current main `6f8d1b8eb08aaf8ad6eb28601f76804e07bfa9f0`, `public/app/studio.js` `ffe30df688e9a9c5bd03312eb07a01e77c6cd193`; 74 open PR filename sets checked. Existing #121 create-intent hunks 805/816/837 and #139 dashboard/create/save/conflict/delegation hunks 563/670/727/862/955/1158/2319 are disjoint. Exact approved source patch only `checkout()` at two hunk headers 1991 and 2052. No shared source publication pending controller release. Existing standalone client #304 head `32d222f3b5734169ab3bd41c87de34a0a2df6b22` exact module `004d7798abc967ad7ff2e6b8fd3ba5700bff8cb7` (author 10/10 synthetic lifecycle, I/L source peers and offline CI green); copied read-only exact for isolated mount, not a new change in this source patch. Actual server mount remains separate G/J/L/Agent1 work.

## Exact scope and contract

Existing normal /app/ Customer checkout submission keeps legacy Cashfree sandbox launch, form, existing order retry/recovery, and existing quote checks. Captures existing verified owner ID, account scope epoch and invitation selection before asynchronous checkout; current scope checked around RZ continuation, no new authorization. Only actual proposed server-expressed active Razorpay TEST order is accepted, exact app order ID, invitation/revision/status/entitlement linkage, positive frozen price equal reviewed INR price and explicit provider/mode, null legacy session, canonical expiry; module validates nested exact TEST-only checkout DTO. Unknown/mixed providers, cross-provider or changed-ID resume, live key, mismatched quote invalid; no SDK/fallback. Readback remains explicit. Set current order pending before any SDK launch/check, hide repeat checkout while unknown. Dynamic same-origin import exact #304 singleton only from eligible explicit checkout action. Inject `POST /api/orders/{appOrderId}/verify-razorpay` exact untrusted three-field callback (no client price/provider selection/key/secret), and existing `POST /api/orders/{appOrderId}` empty status reconciliation. These are proposed server contract calls to a synthetic fixture, not new server APIs or actual settlement. Only exact current scoped server receipt can update UI; callback alone is not paid. A failed, denied, dismissed, wrong or ambiguous callback keeps explicit Check payment status; only a verified current same-order response can refresh publication UI. Actual pay/entitlement/publication never exercised. Legacy sandbox SDK code left byte-for-byte unchanged (explicit unknown provider stopped before it). No changes to renderPublication/markup/CSP/auth/other shared routes, provider SDK/config/keys, Studio, real accounts, grant, actual provider or payments.

## Actual local browser receipts (scope only)

Actual existing Astro /app/ compiled source, one route only; Node24.24.0, Playwright1.65.1, Chromium158.0.8127.0, reduced motion and mute audio, CSS viewport390×844. Local source closure from the prior exact ordinary Customer fixture (no other product routes/hosted acceptance): app shell `7e7d197ffde4ac076c1d19c73e0d7646018167e7`, app CSS `c5c0e193c7e3a3e6b7200ebe039d0e86c70ae7d5`, package-lock `7d0ea766868447205925898ca2dcd6b8c37f4f70`, shared invitations `1cacc9024f2a23310874b96131db51d0af474658`, themes `9d7db1a86366d849b96f08abd22a74b9cab65664`. Candidate Astro build 1 page, 6.75s after final source correction. Browser interception for every HTTP request before network, local static assets only, all off-origin/media blocked except intercepted known SDK URLs fulfilled with small synthetic constructor scripts (actual provider code never fetched or executed). Fictional current verified session DTO and order/receipt responses (no real identity/backend authority); no production configuration, secrets or actual API/provider calls. No externally sent notification, no actual charge, grant, preview fetch or publish action; only visible existing Publish control after fictional authoritative receipt. No physical device/media visual acceptance claim.

Baseline existing compiled `dist-off` actual ordinary /app/ + proposed fixture: dedicated positive **0/1**; 35.888s test/44.600s process, reached checkout click then timed out 10s waiting for Razorpay modal. First candidate fixture setup run timed out navigating with full page load requirement before checkout assertion (25.377s test/51.883s process, not product diagnosis). Changed test setup to DOMContentLoaded with bounded 30s navigation and ordinary UI locator hydration, retained 10s product-level modal condition and assertions. Candidate positive **1/1** 16.244s test/26.007s process. Full initial exact source scoped test **12/12** 109.855s; zero failures/skips/cancellations; sequential contexts one browser. Then only three meaningful targeted additions executed against unchanged product source, new final test exact **3/3** 33.696s. Combined 15 scoped distinct case receipts across the two test runs; initial 12 test logic/assertions unchanged, only additional fixture mode/account and tests appended, no repeated unchanged full runner. No full production test/host claim.

| Actual scenario | Test time |
| --- | ---: |
| One actual duplicate-submit order and one intercepted Standard Checkout; exact reviewed options; no publish before proof; exact synthetic verify response confirms | 12.935s |
| Verify 403 -> pending, explicit same-order check enables resume | 10.035s |
| Verify 503 ambiguity -> pending, explicit same-order check enables resume | 8.534s |
| Dismiss -> one same-order reconciliation, pending until explicit check | 15.286s |
| Failed + dismiss -> one same-order reconciliation, pending until explicit check | 6.277s |
| Wrong provider-order proof -> no verify; one same-order reconciliation then explicit manual check | 8.713s |
| User changes selected invitation, old callback makes no request | 8.195s |
| Mixed legacy/Razorpay session rejected, no SDK | 3.262s |
| Live key rejected, no SDK | 7.448s |
| Changed amount rejected, no SDK | 3.918s |
| Unknown provider rejected, no SDK | 5.103s |
| Existing legacy Cashfree sandbox launches exact session/redirect, no Razorpay SDK | 7.236s |
| Explicit dismiss/check/resume uses same app order and fresh server response, one SDK load, two modal launches, no new order shape | 7.304s |
| Same-order resume response changes provider: rejected, original modal count remains 1, no Cashfree fallback | 4.938s |
| Actual existing focus-triggered verified account recheck receives different fictional actor, old editor concealed, old callback no verify or status request | 2.196s |

Initial reviewed product `087d0113e6b3d62af1ddbf4a6868218b7ae3cd5b`, initial browser test `7c69bd60ffec4835f6e8bb6109918c62bb402f4a` (superseded by exact peer corrections below). Source-only candidate + synthetic rendered integration, not actual server verification, provider capture, webhook, backend D1, hosted product, real credential/SDK, actual payment, or full acceptance. Current shared hunk reserved locally, no PR/main/push. Independent two peers and controller/SYS final review, actual G/J/L backend + exact contract mount remain required before release. 


## Two independent peer findings, causal correction and final exact receipt

Both I/J reviewers held the initial local mount on concrete provider/immutability issues. Root approved corrections only in the same existing checkout() hunk; no renderer/status-route/API/storage or other shared source. I: a prior mixed provider/mode could pass the OR marker on resume, and only matching app order ID did not establish unchanged known revision/expiry/provider order. J: nullish nested/outer metadata selection could hide contradictory provider/mode, snake legacy payment session alias could slip through a Razorpay response, and active/unentitled legacy paid/paymentVerified aliases could show confirmed. Actual old-source expanded test group **2/11 pass, 9 fail** in 122.734s. Existing changed quote and nested Razorpay/outer Cashfree contradiction correctly refused; the other nine failed expected rejection status. In both paid-alias cases actual old DOM snapshot displayed "Payment confirmed" and Publish control. Other failing cases reached the mismatched response, but rejection status was absent; do not infer actual provider payment or capture. No real operation.

Final correction independently inspects outer and nested provider/mode markers and rejects mixed/unknown instead of falling back. New Razorpay response exact canonical fields and checkout shape validated before assigning/rendering, snake session and legacy paid/paymentVerified aliases rejected even if outer wrapper, only canonical status/entitled can display paid. Known prior Razorpay provider+TEST pair strict (no mixed OR acceptance); same app order, invitation, revision, expiry, integer quote and known nested provider order pin must match on resume. The exact mounted invitation object retains a frozen nonpersistent known owner/order/revision/expiry/quote/provider order ID while mounted; it is not in draft data, browser storage, request payload or new identity authority. This retains a previously known provider ID across status readback that intentionally omits checkout metadata. After true reload or new selection where local provider order ID is not known, no invented pin or identity is allowed: exact existing server canonical prior order/invitation/revision/expiry/quote and newly authorized current server provider order required, server remains authoritative. No new checkout can be opened on conflict; explicit existing payment status recovery remains. Shared `refreshOrder()` and renderPublication unchanged and rely on actual server canonical status DTO (no legacy aliases for Razorpay); module callback/reconcile projection separately rejects contradictory receipt. No actual backend verification, SDK request or payment. Generic verification 401 replay is treated as unconfirmed and requires existing explicit same-order status recovery, not failed payment or automatic new checkout.

Peer-corrected predecessor product source **`edeb6b032825661a33d79bd361f7343ddcde17ba`**, exact predecessor browser test **`cdde6492e42fa0ae622a46bc4d445808f8b8cb7f`** (superseded by the narrow bodyless correction below). Exact base ffe30df6 only same two checkout() hunks (1991 and 2052); #304 client module 004d7798 unchanged. Actual one-route Astro build 2.63s; exact final fixture same Node/Playwright/Chromium and intercept boundaries. Final selected 18/18 (58.433s) plus complementary 10/10 (28.699s) **all 28/28 distinct exact predecessor-source test cases** once across two disjoint name-pattern invocations (no repeated final case or full-suite runner; zero fail/skip/cancel). The original 15 cases all rerun against corrected source; exact final scoped receipt:

| Case | Final time |
| --- | ---: |
| Actual TEST success, duplicate suppressed, exact fictional proof only | 3.426s |
| Verify 401 replay -> pending/explicit Check | 2.150s |
| Existing Cashfree sandbox | 2.091s |
| Explicit same-order resume | 1.692s |
| Explicit cross-provider resume rejects | 1.371s |
| Verified fictional account changes, old callback no request | 1.642s |
| Changed prior revision rejected | 1.214s |
| Changed prior expiry rejected | 2.257s |
| Changed remembered provider order rejected despite redacted readback | 5.693s |
| Changed amount rejected | 6.005s |
| Mixed prior provider/mode rejected | 6.114s |
| Outer RZ/nested Cashfree conflict rejected | 3.215s |
| Outer Cashfree/nested RZ conflict rejected | 4.673s |
| Nested snake session alias rejected | 4.497s |
| Outer snake session alias rejected | 2.999s |
| Legacy paid alias cannot show paid | 3.125s |
| Legacy paymentVerified alias cannot show paid | 2.393s |
| Fresh explicit resume from server summary after reload (no known local provider ID) accepted | 1.317s |
| Verify 403 pending/explicit Check | 3.229s |
| Verify 503 ambiguity pending/explicit Check | 2.779s |
| Dismiss pending/explicit Check | 3.025s |
| Failure pending/explicit Check | 2.341s |
| Wrong proof status-only/pending/explicit Check | 2.390s |
| Changed selected invitation old callback no request | 2.672s |
| Mixed session rejected | 1.757s |
| Live key rejected | 2.315s |
| Wrong price rejected | 2.296s |
| Unknown provider rejected | 2.978s |

Peer corrections exact fresh I/J reviews pending. Source-only local mounted fixture, no shared GitHub push, real SDK, credentials, payment, provider, current authority, actual mounted backend or hosted acceptance.


## Final narrow I peer bodyless acknowledgement correction

Independent J fresh exact GO on the preceding 28-case source. I confirmed prior fixes but identified concrete malformed server response path: existing api() intentionally maps a successful 204 with no body to null, a known Razorpay resume then dereferences order before setting pending state, generic error leaves Resume available. Root explicitly approved early malformed/non-null/order-id guard in same checkout() hunk only, no broad rerun or shared push. Actual predecessor `edeb6b032825661a33d79bd361f7343ddcde17ba` new focused **0/1**, 12.372s test/15.503s process. The actual local browser reached second resume POST with synthetic 204; expected Check-only message absent, actual accessibility snapshot still showed Resume existing checkout alongside Check payment status. No real provider operation. Narrow new early guard rejects bodyless/non-object/missing order id before any provider handling; on current known resume retain exact previously selected order and require explicit Check, on unknown create receipt require explicit invitation recorded checkout read. No SDK/retry/fallback, no new authority; actual status read remains existing. No change to otherwise valid response paths, #304 client, other source, or prior exact immutable pin/alias correction. Exact two hunk headers still 1991 and 2052 only.

**Final source `14ce48823c609dcca57538e3968ec9b95d8efd35`, final browser test `4dc760c5656514c5583845531eee080011b34e02`.** Build actual one route 6.35s; final exact focused two **2/2 pass**, zero failures/skips/cancellations, 11.169s process: valid prior same-order resume 3.691s; newly added bodyless 204 resume 2.464s (same order Check only, no second Razorpay modal/fallback, exact existing Check reopens valid Resume without another checkout POST). Prior 28/28 receipt belongs to exact predecessor; final two cover the changed malformed branch and valid adjacent path, not an unexecuted claim of all 29 cases on final source. No broader runtime rerun according to owner. Fresh final I review required. All tests remain actual compiled local browser with fictional fully intercepted DTOs/SDK; no actual identity, provider, network, credentials, payment, backend settlement, publishing, source publication or production.
