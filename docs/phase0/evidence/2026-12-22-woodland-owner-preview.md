# Woodland: owner-only storybook preview in the local Worker

This is an isolated implementation step after the [private renderer study](2026-12-22-woodland-storybook-entry.md). The real application Worker can now read an existing Woodland draft owned by a verified signed-in account and show it through the authored storybook at `/preview/<draft-id>/woodland-storybook/`. It freezes the current saved input for each response; it does not create a shared preview, a revision, or a published invitation.

All three local bindings must be set: `APP_ENV=development`, `AUTH_LOCAL_DEV=true` and `WOODLAND_STORYBOOK_STUDY=true`. The request must use the exact configured loopback `APP_ORIGIN`, such as `http://127.0.0.1:8788`. The route is not linked from the catalogue or dashboard. It returns 404 when disabled, outside the configured local origin, for other designs, for unverified accounts, or for a different draft owner. Share and paid publication cannot choose the proposed study version. Unsupported study fields are explicitly rejected without changing the normal owner preview.

Verification command:

```sh
PLAYWRIGHT_CHROMIUM_EXECUTABLE=/path/to/chromium node --test tests/woodland-owner-study.workerd.mjs
```

The test uses real local Workerd/D1, two actual signup and verification sessions with captured mail, and Chromium at 390×844 with scripting off. It compares the Worker HTML byte-for-byte against the proposed frozen renderer and tests navigation, disabled sections, a durable edit and reload, and no external asset requests. The old standard private preview remains v1, a previously frozen v1 shared grant is byte-identical after a later edit, and no checkout starts.

Still intentionally blocked: guest-first Woodland claim and studio entry, optional media and section editing parity, registering the proposed version with existing snapshots kept on v1, and the actual checkout-to-published flow for the proposed design. Nothing was enabled on a hosted or production environment.
