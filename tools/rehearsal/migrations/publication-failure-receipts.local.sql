-- Disposable local support recovery rehearsal only; never apply remotely.
-- Internal immutable receipt for one claimed initial-paid publication attempt.
-- No customer details, raw errors, payment/provider data, lease or case grants.
CREATE TABLE local_publication_failure_receipts (
 invitation_id TEXT NOT NULL,
 generation INTEGER NOT NULL CHECK(generation=1),
 attempt INTEGER NOT NULL CHECK(attempt BETWEEN 1 AND 9007199254740991),
 failure_category TEXT NOT NULL CHECK(failure_category IN ('infrastructure','media-unavailable','history-unverified','other')),
 recorded_at INTEGER NOT NULL CHECK(recorded_at>0),
 PRIMARY KEY(invitation_id,generation,attempt)
) STRICT;
CREATE TRIGGER local_publication_failure_receipt_no_replace BEFORE INSERT ON local_publication_failure_receipts
WHEN EXISTS(SELECT 1 FROM local_publication_failure_receipts f
 WHERE f.invitation_id=NEW.invitation_id AND f.generation=NEW.generation AND f.attempt=NEW.attempt)
BEGIN SELECT RAISE(ABORT,'Immutable local publication failure receipt'); END;
CREATE TRIGGER local_publication_failure_receipt_no_update BEFORE UPDATE ON local_publication_failure_receipts
BEGIN SELECT RAISE(ABORT,'Immutable local publication failure receipt'); END;
CREATE TRIGGER local_publication_failure_receipt_no_delete BEFORE DELETE ON local_publication_failure_receipts
BEGIN SELECT RAISE(ABORT,'Immutable local publication failure receipt'); END;
