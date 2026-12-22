# Woodland Birthday: private storybook renderer gate

## Verified boundary

- The public Astro demo tells a birthday story through an illustrated book opening. Its demo fields, pictures, music, countdown and guest copy are not customer data.
- The existing owner backend allows a Woodland draft and stores compatible schema/template/renderer pins **1/1/1**. That renderer uses the generic storybook composition, not the public demo's opening or artwork. The direct local-claim route still accepts only Naadu; Woodland has no Customize action. Do not widen the claim allowlist yet.
- The artwork register labels the generated cake, child and party art fictional demo only. It identifies the procedural fox and woodland artwork as project-originated, but still labels those assets for the demo. The study authors a new inline fox/path illustration from SVG. It loads no demo photos, external fonts, stock music, brands or client data.

## Narrow implementation

`src/studio/woodland-storybook-study.mjs` compiles a proposed **1/2/2** snapshot. It is an unregistered private renderer study, not a production asset or a public application route. It has its own woodland chapter, show-and-hide leaf clue, and chapter navigation with all party information reachable without JavaScript. The template preserves editable title, names, date, time at venue, venue/address, directions and ordered optional text chapters. Unsupported images or section types fail explicitly rather than being lost.

Run the private loopback fixture:
`PLAYWRIGHT_CHROMIUM_EXECUTABLE=/path/to/chromium node --test tests/woodland-storybook-study-browser.test.mjs`

## Before offering Customize

1. Register proposed pins only behind a review capability. Prefer the same renderer for browser preview, private owner preview and the checkout-pinned snapshot. Add an explicit version resolver while retaining the previous v1 bytes for existing invitations.
2. Add template-aware, account-scoped local-draft claim, rejecting other templates and unsupported media before persisting rather than relying on front-end attributes. Test that editing, switching accounts, expiry and lost responses cannot mutate the wrong invitation.
3. Verify the actual production-shaped worker fixture uses the right frozen revision in isolated R2, can republish without rewriting prior snapshots, and leaves the existing Naadu path and v1 Woodland invitations unchanged. Confirm artwork and branding approval and run real-device design/UX tests before any customer-facing rollout.

## Local evidence

- Review ref `84ba5600effc5e7d0443e53c21f086bf1994b618`: exact current Workerd journey passed unchanged. A second local fixture with an extra authenticated Woodland guest-claim request got HTTP 400 `invalid_template`, then still created a signed-in Woodland draft and verified its frozen **1/1/1** storybook. Both used captured mail and mock payments, not a live provider.
- The study regression passed both cases. The loopback Chromium case checked **320×568**, **390×844**, and **1440×900**, with JavaScript disabled, motion preference variations, no external requests, visible keyboard focus after native chapter jumps, and no horizontal overflow. The generated preview and frozen HTML differed only by the preview notice. Existing v1 renderer output is not changed.

No hosted publishing, payment provider, physical device, or commercial asset approval is claimed by this prototype.
