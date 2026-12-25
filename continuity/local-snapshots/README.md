# Historical local Shubhavele source snapshots

These artifacts preserve unpushed work for review. They are intentionally outside application source, public assets and deployment inputs. Never merge this archive branch into main or apply the patches to production. Use a disposable checkout at the recorded baseline and inspect the patch before porting individual changes.

- **Wedding guest design**: source baseline and local HEAD `063030d7e79d6ef0a1264ba96c1f8e77ad61cb7a`. The patch contains tracked modifications; untracked source files are separate under `untracked-source/`. The original checkout remains untouched.
- **Private Naadu review**: imported local baseline `24dcf03` and local HEAD `96971fca6c2dc0fe287645717e6267deeb71d6f4` plus six uncommitted edits. The patch includes historical Phase 0 and product work from this local line. Reconcile against the current remote requirements and guards before reuse; these historical files have no authority over main.

Excluded manifests preserve filenames and digests only. Binary review/media and generated evidence were withheld pending privacy, provenance and rights review. One historical OpenAPI JSON file contained a credential-shaped example and was withheld. No credentials, cookies, database backups or local service state belong in this archive. The excluded data was not published.

The final recovery audit also preserves screened design source and text evidence, provenance-registered fictional demo artwork, and licensed fonts under the wedding snapshot. These archive copies have no commercial release approval. Remaining excluded paths include recordings, review images without individual provenance confirmation, generated logs, and other held files.
