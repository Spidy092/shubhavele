# Little Moon public demo language scope

## Scope

- Source parent: `7fab850412e9ed37ebb9150f0a55715c1fa19ba0`.
- Public template: `src/templates/little-moon/Invitation.astro`.
- Existing public demo: https://shubhavele.life/invitations/little-moon/
- Coordination: issue #111, comment 8071350586; no shared localization, Mallige Morning, application localization, template art, or server changes.

## Existing hosted observation (before this patch)

Read-only ordinary browser interaction, desktop (1348 × 926). The “Go to event details” shortcut reached the section. Selecting Kannada changed five visible or accessibility-tree heading labels: invitation, schedule, venue, wishes, and blessing. The greeting, description, date banner, timezone, schedule entries, and utility actions remained English. Switching back to English restored the headings. The source has a sixth paired label on the opening card; its translated state was not checked in the browser. The deployed Git revision is unknown. This was not a browser test of the proposed patch.

## Change

Label the language control “Language for selected demo labels”. A nearby visible note, connected via `aria-describedby`, states that selected headings and an opening label change while other invitation text stays English. Existing six paired labels, English/Kannada controls, default pressed states, template content, translations, behavior, and styling are unchanged. The copy is a scope clarification rather than a claim of full translation.

## Evidence

Three source-only Node tests were executed using the exact test assertions with the fetched baseline or candidate source embedded through standard input (the isolated filesystem is read-only, so the repository file-reading line was substituted with the pinned source string for this run).

- Baseline: 2 passed, 1 failed (expected: the generic language label did not declare the limited scope).
- Candidate: 3 passed, 0 failed.
- Assertions cover the labelled group and its unique visible description, preservation of the two controls/default states, and all six original bilingual label pairs.

No new browser, staging, deployed, no-script, mobile, or assistive-technology verification was performed. No protected workflow, external communication, upload, payment, publication, or production change. Independent peer review and CI remain separate gates.
