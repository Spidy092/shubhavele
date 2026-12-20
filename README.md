# Shubhavele

Shubhavele is a digital celebration studio. The local site includes a studio catalogue with 29 fictional invitation demos and seven Save the Date designs.

## Run locally

Requires Node.js 22.23.4+ and npm 9.6.5+. The build was developed on Node.js 24.

```sh
npm ci
npm run dev
```

Open http://localhost:4321/. Use `npm run check` for types and `npm run build` to produce static files in `dist/`. To test the build, install Playwright's Chromium browser with `npx playwright install chromium`, then run `npm test`. With Firefox and WebKit installed, run `CROSS_BROWSER=1 npm test`.

| Occasion | Prototype |
|---|---|
| Wedding | [Bengaluru in Bloom](http://localhost:4321/invitations/bengaluru-in-bloom/) |
| Wedding | [Mysuru Royal](http://localhost:4321/invitations/mysuru-royal/) |
| Birthday | [Woodland Birthday](http://localhost:4321/invitations/woodland-birthday/) |
| Housewarming | [Nam Mane](http://localhost:4321/invitations/nam-mane/) |
| New Year | [Midnight Groove](http://localhost:4321/invitations/midnight-groove/) |
| Baby shower | [Little Moon](http://localhost:4321/invitations/little-moon/) |

Edit the source fixtures in [template folders](src/templates/) or open an invitation’s temporary personalization panel. Guest controls include an opening and a skip link, venue directions, an optional soundtrack, and a share link for the original fictional demo. Demo edits disappear on reload.

For Midnight Groove, see the [New Year invitation guide](docs/midnight-groove.md) for the record opening, guest note, artist video, schedule and the separate Studio preview.

For Bengaluru in Bloom, edit [demo.json](src/templates/bengaluru-in-bloom/demo.json) to change the couple, story, programme or photos. The [template guide](docs/per-template-layouts.md#editing-bengaluru-in-bloom) covers the data format and optional guest album.

See [project status](docs/PROJECT-STATUS.md), [architecture](docs/ARCHITECTURE.md), [research](research/competitors/competitor-analysis.md), [brand](design/brand/brand-guidelines.md), and [template structure](docs/per-template-layouts.md).
