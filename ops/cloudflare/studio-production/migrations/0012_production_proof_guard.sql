-- Production only. Existing proofs remain readable; only new writes require an allowance.
-- 0011 already validates the reserved bytes, version, expiration, and available capacity.
CREATE TRIGGER photo_production_proof_requires_allowance BEFORE INSERT ON photo_proofs
WHEN NOT EXISTS (SELECT 1 FROM photo_proof_allowances WHERE studio_id = NEW.studio_id)
BEGIN
  SELECT RAISE(ABORT, 'Production proof storage allowance unavailable');
END;
