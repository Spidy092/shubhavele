> Historical record. Use the [Phase 0 engineering map](phase0/README.md) for the v3 scope, current source boundary and pending decisions.

# Architecture

One Astro application renders the collection and invitation routes at build time. Zod validates stable IDs, version, event category, theme configuration, asset references, language coverage, feature flags, schedule and optional venue/gallery. Duplicate IDs fail the build. Each catalogue template groups its demo data, Astro layout, styles, and any dedicated opening code in one folder under `src/templates/`. The route resolves the layout by ID. Templates share guest interaction code. HTML contains the complete logistics and text remains readable without scripts.

```mermaid
flowchart LR
  F[Versioned template fixtures] --> Z[Zod validation]
  Z --> A[Astro route renderer]
  A --> S[Static site and invitation HTML]
  A --> C[Browser controls]
  C --> P[Temporary preview values]
  C --> D[Directions and sharing]
```

| Option | Trade-off |
|---|---|
| Astro static | Selected for static output and small scripts, no per-event origin. [Routing](https://docs.astro.build/en/guides/routing/) |
| Next.js | Viable static export and server evolution. React adds more value with a richer app or staff editor. [Static export](https://nextjs.org/docs/app/guides/static-exports) |
| Vite and React SPA | Flexible for an admin studio. Public routes would require a separate prerender decision. [Vite](https://vite.dev/guide/) |
| Express and PostgreSQL from day one | Useful for shared publishing and guest state, introduces unnecessary operating overhead in a local prototype. |
| Object storage and CDN | Candidate for published snapshots. Compare S3/CloudFront and an R2/CDN alternative after observing usage. |

Marketing and catalogue can remain static. Future authoring, authentication, admin, order management, payments, publishing, RSVP, analytics and asset/generation services are separate modules within a shared service. A future PostgreSQL store can hold drafts, tenant roles and immutable revisions. Media should use versioned and validated uploads. Queue publication behind an idempotent snapshot job and promote the revision atomically.

Current routes are fictional demos with durable fixture URLs and noindex metadata. Preview edits are temporary. A future persisted preview requires authenticated access. A published customer snapshot should pin its content and template version and attach explicit access policy. Noindex is only an indexing hint.

Architecture references checked 2026-11-30.
