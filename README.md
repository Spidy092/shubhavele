# Shubhavele

Shubhavele is a digital celebration studio. This first local release includes the marketing collection and four fictional, editable invitation demos.

## Run locally

Requires Node.js 22.23.4+ and npm 9.6.5+. The build was developed on Node.js 24.

```sh
npm ci
npm run dev
```

Open http://localhost:4321/. Use `npm run check` for types and `npm run build` to produce static files in `dist/`. To test the build, install Playwright's Chromium browser with `npx playwright install chromium`, then run `npm test`. With Firefox and WebKit installed, run `CROSS_BROWSER=1 npm test`.

| Occasion | Prototype |
|---|---|
| Wedding | [Mysuru Royal](http://localhost:4321/invitations/mysuru-royal/) |
| Birthday | [Woodland Birthday](http://localhost:4321/invitations/woodland-birthday/) |
| Housewarming | [Nam Mane](http://localhost:4321/invitations/nam-mane/) |
| Baby shower | [Little Moon](http://localhost:4321/invitations/little-moon/) |

Edit the source fixtures in [templates](templates/) or open an invitation’s temporary personalization panel. Guest controls include an opening and a skip link, venue directions, an optional soundtrack, and a share link for the original fictional demo. Demo edits disappear on reload.

See [project status](docs/PROJECT-STATUS.md), [architecture](docs/ARCHITECTURE.md), [research](research/competitors/competitor-analysis.md), [brand](design/brand/brand-guidelines.md), and [quality results](docs/QA-REPORT.md).
