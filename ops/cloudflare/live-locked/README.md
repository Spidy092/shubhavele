# Live Workers: locked deployment baseline

These **manual** configuration files reproduce the locked live Workers only. They are not an invitation to deploy, a DNS/Pages configuration, a credential store, or an authentication rollout. They are deliberately not named `wrangler.json` and are not attached to any push/PR/CI deployment. Keep them out of preview environments. The account, zone, D1 IDs and R2 names are resource identifiers, not credentials. Do not add tokens, secrets, unreviewed aliases or wildcard routes.

Sources use paths relative to the config directory. From a trusted repository checkout, install from the reviewed lockfile, then rehearse offline using the repo's pinned Wrangler; no global installation, login, Access token or remote command is needed:

```sh
node node_modules/wrangler/bin/wrangler.js deploy --dry-run --config ops/cloudflare/live-locked/wrangler.app.json --outdir /tmp/shubhavele-dry-app
node node_modules/wrangler/bin/wrangler.js deploy --dry-run --config ops/cloudflare/live-locked/wrangler.delivery.json --outdir /tmp/shubhavele-dry-delivery
```

Use new empty output directories; do not add bundles or maps to Git. The original deployment-preparation bundle SHA-256s are recorded in [the locked deployment receipt](../../../docs/operations/2026-12-23-locked-live-workers.md). Wrangler includes source paths in its emitted module labels: builds from these relative configs may differ byte-for-byte solely due to source path labels. The initial portable rehearsal separately passed the same local native smoke and matched the original bundles after normalizing those source path prefixes. A new checkout/version must still be revalidated, not assumed equivalent. See [the release preflight](../../../docs/phase0/live-release-preflight.md) for clean revision, receipt, account/zone and resource-collision checks. That general renderer is for absolute temporary workspaces; these checked-in relative configs pin the precise initial locked state. Neither grants authority to release a change.

On a fresh database all four pinned migrations must be applied and read back **before** any app route is exposed. Preserve the distinct delivery Worker, which has only its publication bucket. The app has no new customer access by default: email/password and OAuth disabled, payments disabled, no cron, no public asset origin configured. Keep the platform owner's Pages custom domain; do not replace it with a Worker Custom Domain. A later Google, merchant, preview, asset hosting or automated deployment decision needs separate configuration, independent verification and owner approval.

Do not use these Worker files for a Pages release. That separately requires reviewed static inputs, the final catalogue build selector `SHUBHAVELE_PAGES_SITE_TARGET=live`, final-domain canonical/share/sitemap/robots tests, consent/privacy checks, and normal-browser confirmation.
