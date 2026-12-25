# SYS-C Wave 3 — public Save-the-Date motion interruption regression

25 December 2026 UTC. CU-04 (REQ-003/024/086/116, DEV-03), UX-01 keyboard, reduced-motion and fallback boundary. Baseline `80eb1b7a116bb6a3dd2552401226844d3734bc31`, actual public motion source blob `075df62b49e1f1e22049e769ed3ae14117d92239`. Source unchanged. Seven public scenes share `src/lib/save-date-client.ts` (not the private frozen renderer). Existing `tests/save-date.spec.ts` tests normal motion, replay, skip and reduced-motion at entry. This additional deterministic source-level regression tests interruptions; no UI direction, art, editor or route change.

Run `node --test tests/save-date-motion-interruption.test.mjs` (Node 24.24.0; built-in stripTypeScriptTypes emits an experimental warning). Test reads and executes actual TypeScript source using controlled DOM-element stubs and frame/timer queues. 6/6 developer pass, no skip:

1. Play and skip in same task: queued frame canceled, stable revealed status and date focus requested.
2. Skip between two animation frames: second callback canceled.
3. Replay during opening: previous settlement timer removed; fresh timer settles with no forced focus.
4. Reduced motion enabled during queued frame: final still, no automatic replay when turned off.
5. Reduced motion enabled during active opening: timer canceled, explicit replay available.
6. Reduced motion initially enabled: still only after explicit action.

No reproducible source-level defect, so no runtime patch. This is deterministic source-level behavior, **not** proof of actual browser focus/scroll geometry, CSS animation, accessibility, visual comparison, live route, deployment, device or fluent review. Attempted isolated headless Chromium failed (missing executable `/usr/lib/chromium/chromium`); coordinated standard browser installation reported HTTP 403; no repeated download. Real route interruption/keyboard/reflow tests remain pending when a supported browser and full build are available. Prior screenshot evidence and template approval state are unchanged.

Coordination: issue #111, exact revised reservation comment 8062380745; 29 open PR changed-file lists inspected immediately before detached candidate creation, zero overlaps for new test and evidence. No shared register, route, renderer or runtime changes. Rollback: omit/revert this two-file test/evidence candidate. No main merge or provider operation. Independent rerun requested before draft publication.
