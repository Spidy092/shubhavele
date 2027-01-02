-- Disposable local association fixture only; never apply remotely.
-- One explicit exact failure reference per fixed existing support receipt in this fixture.
-- This is NOT a product multiplicity/retention policy, operator case, or access grant.
CREATE TABLE local_publication_support_links (
 request_id TEXT PRIMARY KEY REFERENCES support_intake_requests(id),
 requester_id TEXT NOT NULL,
 invitation_id TEXT NOT NULL,
 order_id TEXT NOT NULL,
 revision_id TEXT NOT NULL,
 generation INTEGER NOT NULL CHECK(generation=1),
 attempt INTEGER NOT NULL CHECK(attempt BETWEEN 1 AND 9007199254740991),
 receipt_recorded_at INTEGER NOT NULL CHECK(receipt_recorded_at>0),
 associated_at INTEGER NOT NULL CHECK(associated_at>=receipt_recorded_at),
 FOREIGN KEY(invitation_id,generation,attempt)
   REFERENCES local_publication_failure_receipts(invitation_id,generation,attempt)
) STRICT;
CREATE TRIGGER local_publication_support_link_no_replace BEFORE INSERT ON local_publication_support_links
WHEN EXISTS(SELECT 1 FROM local_publication_support_links l WHERE l.request_id=NEW.request_id)
BEGIN SELECT RAISE(ABORT,'Immutable local publication support link'); END;
CREATE TRIGGER local_publication_support_link_no_update BEFORE UPDATE ON local_publication_support_links
BEGIN SELECT RAISE(ABORT,'Immutable local publication support link'); END;
CREATE TRIGGER local_publication_support_link_no_delete BEFORE DELETE ON local_publication_support_links
BEGIN SELECT RAISE(ABORT,'Immutable local publication support link'); END;
