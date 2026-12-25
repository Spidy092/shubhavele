# Shubhavele product UI review

Use with [UX-01](professional-ui-ux-v1.md), [DESIGN.md](../../../DESIGN.md) and the [project skill](../../../.agents/skills/shubhavele-design/SKILL.md). This is a review guide for the existing product. It grants no visual approval and changes no screen, dependency or release gate. For requests limited to review, stop after findings and evidence. For a new direction follow the project approval workflow before implementation.

## Review a task, not a theme

Use a real route with authorized fictional fixtures. Record the exact commit, viewport, user role and relevant approved reference before drawing conclusions. Keep the approved House Lights homepage, supplied logo and occasion-specific designs intact. Do not apply a dashboard theme to guest invitations.

| Experience | Representative journey | What the reviewer must be able to tell |
|---|---|---|
| Customer | Resume a private draft, edit a section, preview and return | Which invitation is open, whether changes are saved, who can see them and which action makes them public |
| Studio | Find a booking, change dates, resolve a collision, return to the same client | Active workspace, event date and time zone, conflict, preserved filters and next available action |
| Studio gallery | Retry an interrupted photo upload and request client approval | Counts for queued, failed and delivered files, retry scope, current album version and approver |
| Super Admin | Verify identity, locate a Studio, inspect access and review a proposed change | Operator scope, affected tenant, consequences, cancellation and audit receipt. Never perform a live mutation for screenshot evidence |
| Client | Review an album and request a correction | Current revision, visible recipients and whether another approval is needed |

Keep navigation and names consistent within each role. Make the active workspace and primary task easy to identify. Use descriptive actions such as “Save draft” and “Publish changes”. Show real totals with units and date ranges. Distinguish zero, loading, unavailable and restricted. Keep actionable errors beside their fields and retain safe input on retry. Avoid invented analytics, dead controls and decorative panels that push the working area down.

On narrow screens preserve row identity and actions. Wrap long names, show essential fields first, and expose secondary details accessibly. Keep genuinely two-dimensional scrolling within a labelled region. Check keyboard focus, back navigation, dialog dismissal, unsaved changes and session expiry. Never communicate status by color alone.

## Typography review

At source baseline `3834cd7403`, [package.json](../../../package.json) declares DM Sans variable and Noto Sans Kannada. [Studio CSS](../../../studio-source/web/app.css) and [operator MFA CSS](../../../public/app/operator-mfa.css) include system sans stacks. These observations do not prove which fonts a deployed browser renders. Inspect each actual app bundle separately.

| Text | Comparison candidate, not a mandatory replacement |
|---|---|
| Navigation, forms, primary actions and body | Compare existing system sans against local DM Sans at 400, 500 and 600. Start body and form tests at 16px with 1.5 line height. |
| Headings | Start at 24–32px for page titles and 18–22px for sections. Prefer weight and spacing over extra typefaces. Preserve approved display styles on their own surfaces. |
| Tables and metadata | Try 14–16px, align comparable numbers and test tabular numerals. Keep amounts, units, dates and identity visible. |
| Kannada and Hindi | Evaluate local Noto Sans Kannada and Noto Sans Devanagari respectively with system fallbacks. Devanagari is a candidate, not a verified installed dependency. Allow script-specific vertical space. |

Test English, ಕನ್ನಡ and हिन्दी plus mixed-script names, long email addresses, ₹1,23,456.78 and date/time strings. Set the correct language on localized content. Inspect actual rendered fonts, conjuncts, vowel marks, focus outlines, baseline alignment and clipping in inputs, tables, badges and PDFs where supported. Avoid forced uppercase and tracking across Indian scripts. Have fluent reviewers approve copy. Compare cold load, cached load and blocked font requests. Record font requests, transferred bytes and layout shifts before proposing changes. Retain licensing and provenance for every shipped font. Do not add a remote font dependency or preload every script by default.

## Existing tools and evidence

Use one design playbook per pass. Start with the [project workflow](../../../.agents/skills/shubhavele-design/SKILL.md), then the [pinned auditor setup](../../../research/skills/design-auditor-setup.md) for source and rendered checks. Keep hooks off. Use [webapp testing](../../../.agents/skills/webapp-testing/SKILL.md) in a separate verification pass. Use the repository lockfile. No competing design kit or framework migration is required.

1. Capture the same task and fixture at 320, 360, 390, 768 and 1440 CSS pixels. Inspect actual narrow and wide captures, including 200% text scaling, keyboard-only use, visible focus, reduced motion and long translations.
2. Check loading, empty, normal, dense, offline, denied, expired and retry states where applicable. Verify persistence on refresh and role isolation. Record blocked workflows honestly.
3. Run applicable Playwright journeys and axe checks. Manually verify labels, error announcements, reading order, zoom, touch and contrast. Check WCAG 2.2 AA including regular text 4.5:1, large text 3:1, necessary non-text indicators 3:1 and target size 24 CSS pixels or applicable exceptions. Prefer 44px where feasible. Automated checks alone cannot establish conformance.
4. For implementation work follow AGENTS.md and UX-01 checks. Require independent review of actual captures before extending a new direction. Keep product approval, local checks, deployment and live acceptance separate.

### Copyable review record

- Route, revision, role, locale, fixture and task
- Approved reference and screenshot links by viewport
- Actual rendered families, weights, fallback behavior and font load evidence
- Issue, user impact, reproducible steps and proposed correction
- Keyboard, touch, accessibility, motion and workflow results
- Unverified conditions, reviewer, decision, date and retest evidence

### Upstream references checked 25 December 2026

- [Impeccable](https://github.com/pbakaus/impeccable) for design critique and audit vocabulary.
- [Fontsource](https://github.com/fontsource/fontsource) for font packaging and [Noto Sans Devanagari](https://fontsource.org/fonts/noto-sans-devanagari) for the Hindi comparison.
- [axe-core](https://github.com/dequelabs/axe-core) for automated accessibility checks and [WCAG 2.2](https://www.w3.org/TR/WCAG22/) for normative criteria and exceptions.
