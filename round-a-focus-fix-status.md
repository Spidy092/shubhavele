# Round A focus fix

In `src/lib/invitation-client.ts`, `wireInvitation` → `openScene` (line 1157), guest-initiated openings now set `tabindex="-1"` on `#invite-title` and focus it immediately after `setSceneOpen(true)`. This moves focus into the hero when the open control becomes hidden. Automatic openings do not move focus. The hidden open control and template layouts are unchanged.

- `npm run check`: passed; 0 errors, 0 warnings, 95 hints.
- `npm run build`: passed; 22 pages built.
- `git diff --check`: passed.
- Browser and Playwright verification were not run as requested; the coordinator will verify focus and visibility for click/tap and keyboard openings.
