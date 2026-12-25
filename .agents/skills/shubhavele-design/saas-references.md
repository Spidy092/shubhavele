# Choosing references for Shubhavele product work

Reviewed 25 December 2026. Selection criteria are fit to the task, compatibility with the current Astro and Worker-rendered interfaces, concrete failure states, multilingual accessibility and reproducible review. This is a project recommendation, not a universal ranking. No screen or visual direction is approved by this list.

## Choose one primary skill per pass

| Job | Preferred resource | Limits |
|---|---|---|
| Existing product dashboard, settings, forms, editor and admin | [Local Impeccable](../impeccable/SKILL.md), Operate mode. Start with a specific task and identify the largest obstacle to completing it. | Primary design auditor. Use the [project setup](../../../research/skills/design-auditor-setup.md) with hooks off. |
| New visual direction or invitation showcase | [Local Frontend Design](../frontend-design/SKILL.md). Compare [Anthropic upstream](https://github.com/anthropics/skills/blob/main/skills/frontend-design/SKILL.md) for typography and composition guidance. | Separate concept pass only when requested. Preserve House Lights, approved artwork and template identities. Do not assume identical local and upstream versions. |
| Repetitive card grids, decorations or weak hierarchy | [Avoid AI Design](../avoid-ai-design/SKILL.md) for a focused critique. [Design Taste](../design-taste-frontend/SKILL.md) is an alternative for a separately approved direction. | Do not combine competing art directions, prescribe a new stack or replace useful data tables. |
| Code review of focus, forms, navigation and loading | [Vercel Web Interface Guidelines](https://vercel.com/design/guidelines). [Agent skill source](https://github.com/vercel-labs/agent-skills/blob/main/skills/web-design-guidelines/SKILL.md) reviewed as an optional reference. | No installation. Its bundled command reference was not independently retrieved. Use the public guidance directly. Report exact file, line, effect and retest. |
| Functional evidence | [Webapp Testing](../webapp-testing/SKILL.md) and [Playwright visual comparisons](https://playwright.dev/docs/test-snapshots). | Prefer existing repo tests. Keep browser, OS, font files and fixtures fixed. Review diffs before updating snapshots. |

## Choose the closest workflow

The sources below are official guidance or product documentation. The acceptance exercises are Shubhavele-specific adaptations. Do not copy layouts, screenshots, code or brand assets. Verify real rendered references separately for any new visual direction.

| Task | Study | Demonstrate with fictional records |
|---|---|---|
| Sign-in, verification and MFA | [GOV.UK error summary](https://design-system.service.gov.uk/components/error-summary/) and [Vercel forms](https://vercel.com/design/guidelines) | Reach the failing field by keyboard and recover from expiry without exposing identity or retaining secrets. |
| Customer editor and album layout | [W3C dragging alternatives](https://www.w3.org/WAI/WCAG22/Understanding/dragging-movements.html) | Move sections without dragging, undo, duplicate hidden, distinguish saved draft from guest version and recover after reconnect. |
| Publish, handover and plan review | [GOV.UK check answers](https://design-system.service.gov.uk/patterns/check-answers/) | Correct a detail and return with input preserved. Identify recipient, version, visibility, price if approved and consequences before confirmation. |
| Studio calendar and reschedule | [W3C date picker example](https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/examples/datepicker-dialog/) | Enter dates without a pointer, see timezone, resolve a conflict and return to the original booking. Prefer a native control where suitable. |
| Event ingestion, gallery and retry | [Carbon file uploader](https://carbondesignsystem.com/components/file-uploader/usage/) | Distinguish an offline queue from one rejected file. Retrying one failure must preserve completed uploads and selections. |
| Client proofing and album approval | [Pixieset favorite lists](https://help.pixieset.com/hc/en-us/articles/115003733131-Using-favorite-lists-for-client-proofing) | Select images across pages, review the saved count and request corrections. Favorites must never imply approval of an album revision. |
| Studio directory, RSVP and Super Admin queues | [Carbon data tables](https://carbondesignsystem.com/components/data-table/usage/) | Search, filter, sort, distinguish page selection from all results, open a row and return without losing context. Keep private guest details out of public views. |
| Workspace and customer lookup | [Stripe Dashboard search](https://docs.stripe.com/dashboard/search) and [W3C combobox](https://www.w3.org/WAI/ARIA/apg/patterns/combobox/) | Disambiguate similar names by permitted fields. Test keyboard selection, no results and denied records. No payment integration implied. |
| Operator actions, domains and access revocation | [W3C modal dialog](https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/) | Name the affected workspace, expose safe cancellation, return focus and verify server denial after revocation. Test locally without changing live DNS or permissions. |

## Brief for an AI agent

Read the existing approval and UX-01, identify the role, route and task, and choose one row above. Inspect current code and actual behavior before recommending changes. Record the reference URL, access date, specific interaction and what to avoid. If the reference cannot be verified, state the gap. Use the [SaaS review checklist](../../../docs/phase0/requirements/saas-ui-review.md) for multilingual typography, responsive widths, states and evidence. For a review request return prioritized findings without editing screens. For authorized implementation preserve the current contract, test the smallest representative change, and attach before/after evidence and independent review before expanding it.
