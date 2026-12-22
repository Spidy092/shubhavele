# Two frozen Woodland content revisions in the existing private study

Review pin: [`bd3bf9070886e07ae79636543cafc6e7415e041d`](https://github.com/Spidy092/shubhavele/commit/bd3bf9070886e07ae79636543cafc6e7415e041d). Application Worker blob `a41c20a2b661d5cf301322275b74fbf76a554659`; private snapshot helper `83e1f9bc9758c0ce1ccdf96bfe758c7a562c2797`.

A fictional owner authenticated through actual Better Auth with captured verification mail. They saved two different supported Woodland drafts and explicitly froze each through the existing loopback-only owner route. Each immutable R2 object is bound to the owner, invitation, saved draft version and study pins. The two routes produced their own byte-for-byte prior preview after a third edit. Repeating the current freeze returned the same receipt and left both objects unchanged.

A not-yet-frozen version would not render from the live draft. With the second object temporarily missing only in the disposable test bucket, its GET/HEAD returned 404/no-store; the first route and current draft remained intact. Resubmitting the older draft version was 409 and did not recreate or overwrite a version. Restoring the original fixture bytes restored only the exact second snapshot. Zero shared revisions, grants, orders, publication jobs or outbound requests were observed.

`TMPDIR="$PWD/tmp" node --test --test-concurrency=1 --test-timeout=120000 tests/woodland-frozen-revisions.workerd.test.mjs`: **1 passed, 0 skipped** (10.88 s total). Uses Node 24.24.0, Miniflare 5.20261210.0 and four actual migrations.

These are two content revisions at one local **1/2/2** study pin, not two template renderer versions. The application registry still resolves Woodland **1/1/1** only; the older shipped share-grant format and private study format remain distinct. Snapshot JSON is rerendered from the current installed study code, so this does not prove bytes across future renderer releases, a general publish/checkout migration, asset rights or REQ-005 acceptance. No product code, flags, permissions or policies changed.
