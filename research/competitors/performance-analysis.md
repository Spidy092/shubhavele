# Competitor lab performance

Public routes checked 2026-11-30. [Raw results and screenshots](screenshots/measurements.json). The script used Chromium and cold contexts. Mobile ran at 390×844, 150 ms simulated latency, 1.6 Mbps down, 0.75 Mbps up and 4× CPU slowdown. Desktop ran at 1440×900 without throttling. All visits requested reduced motion. One capture per viewport and parallel execution mean these measurements can vary substantially. No field data or INP was collected.

| Public route | Mobile LCP / CLS | Desktop LCP / CLS |
|---|---:|---:|
| [Invitara live demo](https://invitara.co.in/demo/chandan-baag/) | 4.51 s / 0.000 | 2.00 s / 0.000 |
| [Dil Se Invite live demo](https://dilseinvite.in/demo/arjun-meera/) | 3.29 s / 0.139 | 1.50 s / 0.001 |
| [Utsavelle invitation route](https://www.utsavelle.com/i/ever-after/common) | 5.52 s / 0.000 | 3.26 s / 0.049 |
| [Azhaippu homepage](https://www.azhaippu.com/) | 4.91 s / 0.069 | 1.34 s / 0.028 |
| [Invity homepage](https://invity.com/) | 1.72 s / 0.099 | 0.77 s / 0.131 |
| [WedSites homepage](https://wedsites.com/) | 2.90 s / 0.001 | 3.99 s / 0.000 |

Captured pages returned HTTP 2xx and did not overflow at those viewports. Utsavelle's document title matched the vendor homepage and the route’s guest interaction was not verified independently. The independent session exercised Invitara and Dil Se Invite and recorded a separate sample. Public Internet pages and an unloaded loopback app cannot support a performance superiority claim even with similar throttling.
