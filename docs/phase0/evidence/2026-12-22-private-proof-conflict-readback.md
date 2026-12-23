# Private proof conflict readback · local review

At review base `14ce3fdbcabfcc048144495e48996e1b0839fc8d`, the Desk treated every proof PUT 409 as success. With an existing reference but an unavailable synthetic R2 object, the normal owner received a real 409 and saw “1 proofs ready” even though the file was unreadable.

The Desk now reads the candidate's **existing private proof** at the same scoped URL before counting a 409. It must be an authorized, readable PNG. If readback fails, it leaves the original selection intact and says the proof was not confirmed. When a readable older proof exists, it says it was kept, not replaced. PUT conflict semantics, object identity, authorization and service schema are unchanged. Earlier passes are described as invalidated only if this import changed the gallery revision.

The local browser test removes and restores only its own disposable proof bytes. It verifies the missing file is not called ready, the same reference cannot replace the accepted bytes, and an ordinary replay acknowledges the retained proof. The local Workerd capture bridge also verifies that both journal references can be `ready-local` with an empty proof bucket; approval still waits for proof upload. The existing app cannot promote a local fingerprint or review preview to a verified original.

Checks: `CHROME_BINARY=<installed Chromium binary> node studio-source/service/tests/staff-browser.cjs`, and `node --test tests/capture-gallery-proof.workerd.test.mjs studio-source/service/tests/private-review.test.mjs`. Both suites use synthetic identities and local D1/R2 only; no actual Studio access, deployment, or successful production upload is claimed.
