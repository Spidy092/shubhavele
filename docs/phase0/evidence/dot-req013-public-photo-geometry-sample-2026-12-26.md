# REQ-013 — isolated fictional photo geometry interaction (2026-12-26)

This is a reusable, unmounted sample, not a production photo editor, upload, real invitation, or deployed route. Parent: `a5cb42d7939d1546a5637c5348306ce8dafc0ddd`. Reuses the #263 photo-presentation model unchanged. The synthetic source is an abstract 1600×1200 rectangle with explicitly declared square and free-aspect options; it is not a claim about any actual design or photo slot.

## Behavior

- Labelled crop edges, focal point, separate text caption and alternative description. Preview stages valid settings; invalid edits retain the last valid visible preview and disable Apply. Errors focus the relevant input. Apply commits only local state; Cancel restores exactly the most recent applied state. Initial no-JS content stays hidden.
- CSS uses abstract geometry, never image/object URLs or media. No file input, storage, network, real data, or route changes.
- Before: #263 supplied pure metadata operations, without this sample control surface. After: standalone sample wiring of the same model, with native form controls and CSS geometry.

## Evidence

Three source/direct groups with 30 assertions passed in the controller's source-equivalent V8 fixture (not a native Node/Chromium run); true browser and native build remain pending. Proposed independent commands: `node --test tests/dot-public-photo-geometry-sample.test.mjs`, `node --test tests/dot-public-photo-geometry-sample.browser.mjs`, ordinary type check/build. Browser fixture checks five widths, enlarged text, stage/apply/cancel, invalid preservation, no media/network, and hidden no-JS. Agent 3 must report exact results. Actual versioned design/slot support, owner editor integration, asset/render persistence, and formal acceptance remain separate.
