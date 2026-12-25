# D06 and D07 production preflight

Owner scope is approved for development. Production entitlement, routing, migration, pricing and retention activation require implementation evidence. Existing invitations keep their stable platform links and default-off RSVP behavior.

## D06 custom domains

The [domain claim rehearsal](domain-claim-preflight.md) uses reserved synthetic hosts and a fixed provider link. Its SQLite tests cover competing tenants, stale proofs, exact replay, detach and fallback. The current Delivery Worker reads published HTML by opaque public ID. There is no custom-hostname resolver in the application or delivery entry point.

- Check the existing Cloudflare account's custom-hostname entitlement and pricing before provisioning. Start with an exact, normalized customer hostname and prove control using a provider-issued challenge. Reserve one mapping per hostname under a database uniqueness constraint. Verify plan eligibility and current site ownership at attach, refresh and detach. Reject platform hosts and refuse unsupported hostnames.
- Compare trusted provider readback against the stored hostname, tenant and mapping. Activate only when hostname ownership, certificate status and DNS targeting all pass. Test HTTPS from the approved hostname and prove a foreign tenant, draft or unpublished revision cannot be reached. [Cloudflare SaaS setup](https://developers.cloudflare.com/cloudflare-for-platforms/cloudflare-for-saas/start/getting-started/) · [Hostname validation](https://developers.cloudflare.com/cloudflare-for-platforms/cloudflare-for-saas/domain-support/hostname-validation/)
- Keep customer and operator identity on the existing apex. Route an attached custom hostname to its exact active public invitation generation only. Preserve the platform URL during attachment, expiry, entitlement loss, failed TLS, detach and rollback. Withdraw the mapping before provider cleanup, prevent stale reactivation, and verify cache and route invalidation. Keep transfer and reuse disabled until their ownership and retention rules are confirmed.

## D07 RSVP

The [source handler](../../workers/application/rsvp.mjs) is separate from the production parent router. It requires an explicit feature flag, the app origin, verified owner sessions, and a distinct guest-site authority adapter. It pins access to the current owner, publication generation and revision. The [optional migration](../../workers/application/optional-migrations/rsvp/0001.sql) is outside the numbered application migration directory. The [Workerd fixture](../../tests/customer-rsvp.workerd.test.mjs) injects synthetic guest-site authority and needs no live mail, payments or real guest data.

- Review forward D1 compatibility and rehearse against a private restored application copy. Keep guest records in private application storage. Wire the parent dispatcher and the guest-site authority adapter with the feature off by default. Existing invitations must stay usable with no RSVP routes, controls or disclosure.
- Verify owner and guest isolation, generation changes, disable and revocation, deadlines, household and concurrent capacity limits, duplicate and stale responses, and reviewed question changes. Authorize any export against the current owner and scope, prevent cross-tenant data and formula injection, and keep responses and exports out of public HTML, R2 assets and logs.
- Reconcile the current immutable response history with D10 consent withdrawal, configurable retention and deletion. Provide a tested, narrowly authorized deletion mechanism and ensure restoration cannot resurrect withdrawn or deleted data. Keep live activation blocked until that mechanism and the owner controls, dashboard and export pass review.

No live DNS, TLS, D1 or routing change was made for either feature.
