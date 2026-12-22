# Local Photo Desk · Refresh access without switching the selected project

**Scope:** A native local Studio prerequisite for AT-G02 and AT-G17. This does not run either full scenario, link customer invitations to Studio, or grant any role.

At [ff4f7dc](https://github.com/Spidy092/shubhavele/commit/ff4f7dc865460f974832a8ca0438278d7b971296), Desk script blob `c0df9ddffcffd9f947bdbb4dda2e1d676747cc19`, pressing **Refresh studio access** on a 320px photographer view retained the same studio but silently reopened the first returned client, project and gallery. The existing native browser flow reproduced this using two real synthetic client hierarchies in disposable Workerd/D1/R2.

After fresh session and list reads, the Desk retains the prior IDs only for the same verified subject and only if the returned client, project and gallery still form the selected hierarchy. A missing option does not silently substitute another one. Import stays disabled until the operator chooses a current gallery and its details load. Active membership loss still clears the workspace. Old visible raw links, cached approval and form inputs are still cleared during refresh; no pass, grant, role, identity rule or durable storage changed.

## Rehearsal

```sh
CHROME_BINARY=/path/to/chromium node studio-source/service/tests/staff-browser.cjs
node --test --test-concurrency=1 studio-source/service/tests/private-review.test.mjs studio-source/service/tests/desk-export.test.mjs
git diff --check
```

The native fixture deliberately selects a non-default client/project/gallery, refreshes with the keyboard and confirms all IDs stayed fixed. It removes an empty synthetic gallery only in the disposable database and verifies a visible explicit choice, no detail read of the missing or spare gallery, and Import disabled until a different gallery is chosen. It then withdraws the test membership and confirms the workspace hides and no scoped resource is fetched. Earlier private review, exact proof/receipt and recipient revocation checks run in the same fixture.

The scenario still needs D10/D13 plus actual independently assigned Studio/recipient scopes, customer linkage and hosted mobile evidence. No hosted requests, actual project deletions, customer data, provider, or deployments were used.
