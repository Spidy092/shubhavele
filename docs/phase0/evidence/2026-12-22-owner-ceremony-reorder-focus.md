# Owner ceremony reorder focus — 22 December 2026

Scoped local evidence for REQ-009, REQ-016, REQ-062 / AT-F05, not formal release acceptance. On the signed-in Naadu editor, a keyboard move used to rebuild the rows and focus the ceremony name, so a second Enter no longer moved the same ceremony. Reordering now focuses the same move control or the available opposite action at the boundary, and announces the new position. It does not change the movement or persistence contract.

The 320 px synthetic Chromium fixture tests repeated Enter, move boundary, emulated touch, stable ceremony IDs, saved order, and hidden content remaining outside guest markup. A separate baseline/final regression verifies that Delete and Undo restore only a hidden duplicate's own identity and media without overwriting an independent source edit; no Undo logic changed. No live/physical-device or screen-reader sign-off was attempted.
