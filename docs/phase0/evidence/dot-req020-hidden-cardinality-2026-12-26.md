# REQ-020/014 common hidden-section cardinality coverage (2026-12-26)

Pinned base eec35a157119652edff96ad2711b5bb829525be6. The existing common normalizer checks all instances for the established cap of 32, distinct valid IDs and known common types regardless of visibility, retains disabled textual values, and does not mutate the supplied fictional input. Existing tests cover mixed visible/hidden instances. This new test-only slice covers 32 all-hidden instances and the visibility-independent negative cases.

The two test bodies passed 2/2 in an isolated V8 source-equivalent execution using the exact fetched normalization and theme registry source; no render functions, routes, persistence, media or network calls executed. Native Node, combined check/build and actual requirements acceptance remain separate verification gates. No changes to the normalizer, per-design section policy, section chooser, API, owner record or publication preflight are claimed.
