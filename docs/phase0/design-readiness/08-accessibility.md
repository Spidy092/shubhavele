# Accessibility acceptance checklist

Apply to every row of [03](03-screens.csv) at the widths in [07](07-responsive.md). Use [UX-01](../requirements/professional-ui-ux-v1.md) and [SaaS guidance](../requirements/saas-ui-review.md). These checks are unexecuted until evidence is attached.

- [ ] Identify route, role, synthetic fixture, locale, OS, browser, assistive technology, build and reviewer. Verify document language, localized fragments, title, skip link, landmarks and heading hierarchy.
- [ ] Traverse every enabled control using keyboard alone. Confirm logical order, visible unobscured focus, no traps, Escape where applicable and restored focus on close. Recheck menus, date picker and uploads.
- [ ] Verify accessible names match visible labels, errors identify the field and remedy, and failure summaries move focus predictably. Announce save and upload changes without repeating every progress event.
- [ ] Check regular text at 4.5:1, large text and essential control indicators at 3:1, target sizing at 24 CSS pixels or documented exceptions, and forced colors. Never rely on color alone.
- [ ] Test 320px reflow, 200% text, spacing overrides and browser zoom. Confirm keyboard and touch alternatives to dragging. Check Kannada and Hindi clipping with fluent reviewers.
- [ ] CU-02, CU-08, CU-32: skip animation, mute, reduced motion, text alternatives, readable no-script event details, location consent and calendar accuracy.
- [ ] CU-09, SA-01, ST-01: allow password manager and paste, provide accessible recovery, avoid exposed MFA secrets and preserve legitimate return context.
- [ ] CU-20 and ST-18: operate reorder and undo without a pointer. Announce the final position. ST-16 and ST-19: identify selections and version without relying on thumbnails.
- [ ] SA-04, SA-15 and ST-03: verify row headers, sort state, pagination, selection scope and no hidden private values in the accessibility tree.
- [ ] Run Playwright and axe on populated, empty, dialog and failure states. Perform a screen reader pass on desktop and mobile. Record unavailable combinations as blocked.
- [ ] Record pass, fail, blocked or justified N/A per check. Attach sanitized screenshot, accessibility tree or transcript, fix SHA, retest and independent reviewer. Never infer approval from automated results alone.
