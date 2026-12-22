# Portable Album: static viewing when the review script is unavailable

Local DEV-14 / REQ-062 fallback verified through review commit `2da7b4fdb74dc891b406da50442d6c5b288b7688`. In a 320px offline Chromium context with JavaScript disabled, the old generated file showed the frozen pages but offered a misleading active “Download my review” button. The local response script could not run.

The downloaded HTML now renders the same spreads and a view-only explanation without JavaScript. It shows the review fields and download action only after attaching the local handler. With JavaScript available and the network disabled, a recipient can still return exact per-spread decisions for the same proof ID. Nothing is sent automatically; this does not make a downloaded file revocable or authenticate the reviewer.

`CHROMIUM=/tmp/chromium node --test studio-source/album/portable-static.browser.cjs` passed both static and enabled-offline branches in one test. `CHROMIUM=/tmp/chromium node --test studio-source/album/offline-review.browser.cjs` passed 5/5 on current Album (including keyboard crop, 90-spread response bound and failure recovery), and the full worktable journey passed through five stages. Synthetic content only, no external requests, no hosted route or checkout change, no physical-device or broad accessibility sign-off.
