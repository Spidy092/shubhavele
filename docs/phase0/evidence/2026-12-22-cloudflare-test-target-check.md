# Cloudflare read-only test-target verification

Checked in the signed-in Cloudflare dashboard on 22 December, then loaded the exact hosted preview. No manual deploy, account settings, domain, route, secret, resource, data, payment or email change was made by this check.

| Surface | Observed |
| --- | --- |
| Cloudflare Pages project `shubhavele`, production | `shubhavele.life`, `www.shubhavele.life` and `shubhavele.pages.dev` are listed under Production. Source branch `main`, Git commit `e1bb23b7f11f8e6ebd0803291b37359ab754399b` at check time. |
| Pages review deployment | Environment `Preview`, branch `review/shubhavele-foundation`, Git commit `7ea0f261f2e83e3475043fae3aeea00e9ad6a5a3`, bound to [this exact preview](https://92d49fdf.shubhavele.pages.dev/app/). The page loaded and explicitly reported editing and checkout unavailable because account setup is not connected. This is verified frontend availability, not a backend test. |
| Existing Worker `shubhavele-test-application` | Its only listed custom route is `https://shubhavele.life/api/auth/capabilities`. A Worker name containing “test” is not deployment isolation. Its ordinary `workers.dev` address and version preview addresses were not enabled in the Domains display. |
| Existing Worker `shubhavele-test-delivery` | Account overview showed no active routes. Do not treat it as a reachable guest service or assume its data bindings. |
| `shubhavele-owner-pilot` | Account overview maps it to `studio-pilot.shubhavele.life`; prior scoped evidence confirms invitation owner pilot, not a full Cashfree checkout or dedicated Photo Studio. |

The work can continue on checked-in previews and local fixtures. Do not deploy a combined backend over the existing public route or attach synthetic data to any live storage. For an actual hosted rehearsal, separately approve a test-only HTTPS origin and isolated application/delivery bindings. Studio additionally requires a separate private origin, trusted identity and its own D1 and proof storage. Cashfree test credentials, owner method and callback routing are separate from DNS and should never be pasted in chat.

Reference approaches, not deployment approval: [Workers static assets](https://developers.cloudflare.com/workers/static-assets/), [Cloudflare Pages Functions bindings](https://developers.cloudflare.com/pages/functions/bindings/) and [Preview resource isolation](https://developers.cloudflare.com/workers/previews/resources/). In particular a copied service binding can still call production, even from a preview. No plan, payment mode or resource allocation was changed in the dashboard.
