# Guest preview without browser storage — 22 December 2026

Scoped local evidence for REQ-028/030 and AT-B01 in the Naadu guest editor. The pre-existing fallback offers an in-tab preview when browser storage is blocked or the browser cannot lock guest draft updates. Edits in that mode are not recoverable on reload and cannot be sent through the account-claim flow. The new note explains those existing limits before and after an edit.

The synthetic Chromium fixture covers a storage denial, missing Web Locks, and a normal browser. Preview in unsupported modes remains usable; local-only Kannada title text is not sent to any API and disappears after reload. With normal storage support, the last confirmed local text survives reload without a server write. This does not add alternate storage, account claiming, physical-device, cross-device, provider or hosted acceptance.
