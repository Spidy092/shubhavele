-- NONSHIPPING local first-live carrier receipt rehearsal only.
CREATE TABLE calendar_first_live_rehearsal(
 invitation_id TEXT PRIMARY KEY, order_id TEXT NOT NULL UNIQUE, public_id TEXT NOT NULL UNIQUE,
 sold_json TEXT NOT NULL,target_json TEXT NOT NULL,activation_json TEXT,receipt_json TEXT,
 CHECK ((activation_json IS NULL AND receipt_json IS NULL) OR (activation_json IS NOT NULL AND receipt_json IS NOT NULL))
);
-- statement
CREATE TRIGGER calendar_first_live_rehearsal_immutable BEFORE UPDATE ON calendar_first_live_rehearsal
WHEN OLD.invitation_id IS NOT NEW.invitation_id OR OLD.order_id IS NOT NEW.order_id OR OLD.public_id IS NOT NEW.public_id OR
 OLD.sold_json IS NOT NEW.sold_json OR OLD.target_json IS NOT NEW.target_json OR
 (OLD.activation_json IS NOT NULL AND (OLD.activation_json IS NOT NEW.activation_json OR OLD.receipt_json IS NOT NEW.receipt_json))
BEGIN SELECT RAISE(ABORT,'immutable calendar first live receipt'); END;
