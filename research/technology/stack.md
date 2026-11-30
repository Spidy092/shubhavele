# Stack evidence

Checked 2026-11-30. Architecture selection and service boundaries are recorded in [architecture](../../docs/ARCHITECTURE.md). Deployed databases, payment calls and cloud credentials were unnecessary for local validation.

| Area | Decision and source |
|---|---|
| Rendering | Astro generates static HTML by default. [Astro](https://docs.astro.build/en/basics/astro-components/) |
| Schema | Zod validates editable data and separates input shape from views. [Zod](https://zod.dev/) |
| Asset sizing | Sharp exported six WebP plates from one generated contact sheet. [Sharp](https://sharp.pixelplumbing.com/) |
| Browser checks | Playwright desktop engines and emulation for smoke, reduced motion and seven viewports. [Playwright](https://playwright.dev/docs/test-configuration) |
| Future persistence | Node/Express or server-capable Astro and PostgreSQL are candidate shared services. Select upon paid evidence. |
| Future publishing | Compare CDN/object storage, build snapshots and explicit guest access. [S3](https://aws.amazon.com/s3/pricing/) · [CloudFront](https://aws.amazon.com/cloudfront/pricing/) |
| Future checkout | Razorpay as a candidate. Keep callback validation and fulfillment on the server. [Razorpay](https://razorpay.com/pricing/) |

MIT-licensed Astro and package lock pinning support reproducible builds. Font assets use OFL 1.1. Evaluate third-party services and their legal terms directly before onboarding.
