# Razorpay local TEST TLS correction (29 December 2026)

Scope: existing merged #550 local-only mount. No provider network, actual merchant, actual key, charge, Cloudflare binding, live payment or deployment. The owner Linux preflight generated a 48-hour self-signed loopback leaf and private key in a separate protected directory (0700, files0600; SAN IP127.0.0.1). No browser/system trust change or TLS bypass.

## Causal failure
Actual HTTPS socket client, requiring the exact supplied leaf with normal TLS verification, failed on the earlier mount with DEPTH_ZERO_SELF_SIGNED_CERT. Installed pinned Miniflare 5.20261210's conversion output retained https=true but dropped old httpsKeyPath/httpsCertPath. The pinned package's InstanceOptionsSchema and conversion code support httpsKey and httpsCert PEM strings (not the old path options). The previous native test used direct dispatch only, so it did not detect the listener presenting a different certificate.

## Correction
Only the isolated runner reads the explicitly provided TLS files privately into supported in-memory options for listen=true. No key text output, no environment/global trust changes, no network certificate bypass. Actual provider adapter, existing worker, credential gate, local-only storage and route restrictions unchanged.

## Actual author evidence
On isolated owner Linux Node24.18.0 and exact locked dependencies, corrected actual HTTPS listener with supplied leaf specifically trusted only by Node HTTPS request returned 200 and byte-exact current compiled app; payment_orders=0. No real provider call. Added native regression uses a new generated short-lived fictional leaf via openssl, asserts untrusted default client fails and a client with only the explicit test leaf succeeds; asserts no payment orders. Existing synthetic native boundary/auth/order/capture tests preserved. Actual three-test run: 3 passed, 0 fail/skip/cancel, 2375.372044ms process. Independent corrected exact-head rerun required.

Browser trust remains owner-specific: the self-signed generated leaf isn't automatically trusted by Chrome. Do not bypass certificate errors, install global trust automatically or weaken browser settings. An owner-provided trusted loopback certificate or approved local browser trust for this exact leaf is a separate prerequisite. This correction confirms the intended leaf is actually served; it does not establish actual provider or user checkout. The prior 42/42 offline current browser/native and source build remained separate, no real TEST merchant transaction implied.
