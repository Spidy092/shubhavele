# Customer runtime test lane: active v1 template evidence

`npm run test:customer` runs the existing customer tests plus the active
template-version and Woodland Birthday v1 parity tests. Use the pinned
repository Node and dependencies. The additions are headless Node tests:
no browser, Astro build, live payment, or provider setup is needed.

- Template versions: legacy drafts without stored pins retain their v1
  output, supported explicit pins match, unknown or incompatible pins
  cannot select a different stored record, and other current templates
  retain their existing compatibility.
- Woodland v1: demo data stays separate from customer defaults. The same
  synthetic customer draft renders the same markup and CSS in preview and guest
  render modes. This is not demo opening, animation, physical-device,
  hosted publishing, or unapproved Woodland storybook parity.

The capture/gallery integration fixture, studio project-read fixture,
delivery-portability dry run, historical manifest proposal, and private
Woodland study remain standalone. This change does not widen release or
template availability.

The amended command passed all 56 tests with zero skips on isolated review
source `b80057d384368212ad412ae01e2611f744bd5241`. Existing provider and
recovery exercises use local fixtures; no hosted service was checked.
