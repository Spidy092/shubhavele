# Final-host public editor entry and old-origin draft continuity

Base main: `37e68e18e8921365d8e9c492d7439b6bdcef554f`, applied after private preview focus patch. This addresses one existing architecture seam: one Pages artifact may serve both the apex and the final customer domain while only the latter is the eventual account origin.

- Final build uses literal absolute `https://live.shubhavele.life/app/?template=naadu` on public home and Naadu demo Customize links. The two readiness-page entry links similarly use the final studio origin. The ordinary local/review build retains its original relative links.
- Already-open apex guest editor, existing browser draft, account/owner invitation links, OAuth return, password reset, and payment recovery are left on their current origin, with no new redirect or query transmission. No attempt is made to read/copy old local storage on the new origin. In the final-build locked plain studio entry, the original same-origin editor link stays available, and a separate deliberate live link is offered on a different origin only. It explains that saved edits are not automatically transferred. No sign-in, checkout, publishing or marketing feature is enabled.
- Exact two-origin Chromium interception uses logical apex and final HTTPS hostnames and fulfills every request using the actual local build and a locked local Workerd. No external network requests occur. The test verifies independent same-browser storage, a new final-origin draft staying intact when the public apex CTA is clicked, existing apex draft retained byte-for-byte, current-origin private return paths, and no API mutations. No Google OAuth traffic, account or credential is used.

Actual default local/apex build: 42 pages and 3/3 native tests. Actual explicit final build: 41 pages and 4/4 tests (including preview focus five-width and locked-entry regression). Run after a build:

```sh
node --test --test-concurrency=1 tests/public-studio-entry-host.browser.mjs tests/locked-customer-entry.browser.mjs tests/guest-merged-responsive.browser.mjs
```

Only the final-build browser fixture exercises the two distinct origins, and neither is contacted externally. Hosted routing and real Google sign-in still need authorization and independent verification.
