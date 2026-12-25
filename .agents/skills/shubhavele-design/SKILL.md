---
name: shubhavele-design
description: Audit, art-direct, redesign or accept Shubhavele visual work using screenshot evidence, approved mockups and an independent review. Use for SaaS UX audits, design reference selection and visual work on Customer, Studio, Super Admin, client portals, invitations and public pages.
---

# Shubhavele design workflow

For product work, [select a skill and workflow reference](saas-references.md) first. Then use the [SaaS task and typography review](../../../docs/phase0/requirements/saas-ui-review.md) with UX-01. Keep review-only requests free of visual or runtime changes.

1. Read [DESIGN.md](../../../DESIGN.md) and the applicable approved comp. For existing work, capture actual desktop and narrow screenshots before making visual claims. Attach file links and specify the section and viewport for each finding.
2. For a new direction, study real reference sites and describe the technique visible in each. Create distinct visual comps outside application code. Give desktop and mobile independent composition decisions. Wait for the owner to choose a direction and a representative page. For a bounded fix within an approved comp, use the existing direction.
3. Implement the representative page first. Preserve wired interactions, routes and data. Pull original art through the approved asset brief. Keep product controls distinct from guest-facing art.
4. Compare equal-viewport browser images with the approved comp. Inspect composition, rhythm, hierarchy, artwork crops, focus and action spacing. Run Playwright workflows and the Impeccable detector against both source and a browser-rendered page. Keep findings visible and record operational failures separately.
5. Ask an independent reviewer to inspect the actual captures and intended direction. Fix material deviations and retest before extending the design.

[Impeccable](../../../research/skills/design-auditor-setup.md) is the primary automated auditor. Choose at most one external design playbook for any one pass. Use the other packages as scoped references. Never let an automated rule substitute for a demonstrated visual decision. Capture at 1440px, 768px, 390px and 360px when checking a responsive Shubhavele page. Keep relevant live references and screenshot evidence in the design reference library, outside public assets. Check the approved raster brand lockup and native icon files before reporting readiness.
