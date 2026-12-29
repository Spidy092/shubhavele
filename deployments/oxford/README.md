# Oxford isolated release CD

Exact generation-2 candidate, not generic guest publication. Original and approved patch blobs from private verification PR #616 head a7840131c578489c5cb14ad49f644255475ff114, without merging it. No customer Pages assets changed.

## One-time environment setup (not performed)
After review and merge, authorized operator configures GitHub environment oxford-production restricted to protected main. Set OXFORD_CD_ENABLED=true, OXFORD_HTML_BUCKET and OXFORD_ASSET_BUCKET to existing verified isolated names; environment secrets CF_OXFORD_ACCOUNT_ID and CF_OXFORD_WORKERS_TOKEN. Restrict credentials to the three existing Oxford Workers; never use a broad global account token. If protections or credential scope cannot be configured on the current plan, stop. Required reviewers if supported; no paid plan or assumed existing reviewers. Main protection and deliberate exact dispatch are mandatory.

## Operation
1. PR CI checks grants, synthetic release and scheduled tests, six-width and mixed-generation browser fixtures; no provider credentials.
2. Dispatch verify on reviewed main with exact generation-2 digest and all three independently observed active Worker version UUIDs. Verifies old public bytes and deployment state read-only.
3. Dispatch publish with same exact digest and unchanged version IDs only after controller authorization. Compatible reader versions uploaded inactive then explicitly deployed. Both origins must still deliver all old bytes. Existing private publisher checks immutable history, assets, expiry and live identity before conditional pointer switch. No DNS/routes/preview changes.
4. Fixed UTC activation about 20 minutes ahead to allow documented trigger propagation; no public publishing route. Cleanup removes only own schedule and restores observed prior publisher version. Cancellation or runner loss may skip cleanup; exact scheduled handler expires and operator must confirm trigger removal and prior publisher restoration. No concurrent operators.
5. Verify both URLs match exact new file hashes. Regression: separately authorized rollback with independently observed current versions and same digest. It requires intact new public bytes; if mixed/corrupt storage or control plane failure, stop for manual verified recovery without bypass. It restores old immutable publication, not a Worker-only rollback. Reader failures prior to pointer switch leave old content; controller may restore only reported original versions after verifying pointer and active states.
6. Actual production browser acceptance and customer regression checks remain independent. Green source CI or hash checks do not imply feature acceptance.

No provider run, credential creation, live deployment or acceptance from this PR.

Primary docs: https://developers.cloudflare.com/workers/wrangler/commands/workers/ ; https://developers.cloudflare.com/workers/configuration/cron-triggers/ ; https://developers.cloudflare.com/api/workers/deployments/methods/list/ ; https://developers.cloudflare.com/api/workers/scripts/schedules/methods/update/ ; https://docs.github.com/en/actions/reference/workflows-and-actions/deployments-and-environments .
