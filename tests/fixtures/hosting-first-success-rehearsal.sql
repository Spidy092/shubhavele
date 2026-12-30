-- NONSHIPPING local-only C07 receipt rehearsal. Not an application migration.
CREATE TABLE hosting_first_success_rehearsal (
  invitation_id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL UNIQUE,
  public_id TEXT NOT NULL UNIQUE,
  sold_term_json TEXT NOT NULL,
  first_target_json TEXT NOT NULL,
  activation_json TEXT,
  r2_receipt_json TEXT,
  withdrawal_intent_json TEXT,
  withdrawal_receipt_json TEXT,
  CHECK ((activation_json IS NULL AND r2_receipt_json IS NULL) OR
         (activation_json IS NOT NULL AND r2_receipt_json IS NOT NULL)),
  CHECK (withdrawal_receipt_json IS NULL OR withdrawal_intent_json IS NOT NULL)
);
-- statement
CREATE TRIGGER hosting_first_success_rehearsal_immutable
BEFORE UPDATE ON hosting_first_success_rehearsal
WHEN OLD.invitation_id IS NOT NEW.invitation_id OR
     OLD.order_id IS NOT NEW.order_id OR
     OLD.public_id IS NOT NEW.public_id OR
     OLD.sold_term_json IS NOT NEW.sold_term_json OR
     OLD.first_target_json IS NOT NEW.first_target_json OR
     (OLD.withdrawal_intent_json IS NOT NULL AND OLD.withdrawal_intent_json IS NOT NEW.withdrawal_intent_json) OR
     (OLD.withdrawal_receipt_json IS NOT NULL AND OLD.withdrawal_receipt_json IS NOT NEW.withdrawal_receipt_json) OR
     (OLD.withdrawal_receipt_json IS NOT NULL AND OLD.activation_json IS NOT NEW.activation_json) OR
     (OLD.activation_json IS NOT NULL AND
       (OLD.activation_json IS NOT NEW.activation_json OR OLD.r2_receipt_json IS NOT NEW.r2_receipt_json))
BEGIN
  SELECT RAISE(ABORT,'immutable first-success rehearsal record');
END;
