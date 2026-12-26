# REQ-020 ordinary public ceremony field feedback slice (2026-12-26)

Pinned source base: `eec35a157119652edff96ad2711b5bb829525be6`.

Both fictional sample personalizers previously rejected minute-equivalent time strings such as `17:45:00`, placed the combined validation error on the date input, and cleared only the edited input's custom validity. This was reproduced with inert source adapters; not a live browser reproduction. Native controls may canonicalize the time value themselves.

The new isolated pure helper retains the original date/time roundtrip and fixed IST offset; it accepts minute-equivalent zero seconds/fractions only, preserves canonical HH:mm, rejects nonzero subminute values, associates date/time errors independently, and never returns a synthetic noon fallback. Same-event paired field clearing prevents stale validity without clearing unrelated controls. Existing invalid-submit return before render, sample baseline, countdown, directions/share behavior and all other content remain unchanged. No owner state, real records, network, actual media, publication or persistence is involved.

Independent synthetic review: 115,200 old-minute versus minute-equivalent comparisons, zero mismatches; root ran six source-equivalent test groups (102 assertions), all passed, including original historical roundtrip. The committed native test imports the helper directly, without evaluation or DOM execution, and checks source wiring. Native Node, Astro check/build, actual browser behavior and canonical saved section chooser/compatibility/cardinality/preflight acceptance still require separate independent verification. No requirement closure or deployment claim.
