# Withdrawing one shared preview leaves its sibling and owner draft intact

Review pin: [`019e3faa3e9162ae7301e310dc9fbce6e36972c8`](https://github.com/Spidy092/shubhavele/commit/019e3faa3e9162ae7301e310dc9fbce6e36972c8), application Worker blob `0bfb0892f922900b80092e4f4756cfc13e166f7f`. This is local REQ-023 / DEV-02 evidence for the current policy, not hosted acceptance.

A synthetic owner and named recipient verified email using actual Better Auth with captured local mail. The owner issued two outstanding frozen previews of separate saved versions of the same invitation, each referencing its own RGB PNG. Both authorized accounts opened both frozen pages and exact image bytes. The owner then withdrew only the first grant through the existing endpoint.

The withdrawn link returned 404/no-store for authenticated HTML and media GET/HEAD. The intact sibling's HTML, PNG and stored expiry remained unchanged for both legitimate users. The repeat revoke left both grant records unchanged. Anonymous HTML still showed only the generic sign-in prompt; anonymous media stayed 404. The owner's newer draft, private preview and both uploaded owner-only images were unchanged. The shared media endpoints serve the snapshot's private referenced bytes, not public paid derivatives or copies already downloaded.

`TMPDIR="$PWD/tmp" node --test --test-concurrency=1 --test-timeout=120000 tests/preview-sibling-revocation.workerd.test.mjs`: **1 passed, 0 skipped** (19.07 s total) on actual local Workerd, D1/R2 and the four pinned application migrations, Node 24.24.0 and Miniflare 5.20261210.0. No money, provider, outbound, new policy, upload deletion, production or hosted CDN checks. D17 and formal acceptance remain open.
