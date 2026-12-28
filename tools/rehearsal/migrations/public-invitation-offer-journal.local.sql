-- Rehearsal-only disposable local D1. Not in any product migration bundle.
-- No actual offers, grants, price defaults, provider or publisher authorization.
CREATE TABLE local_public_offer_journal (
 offer_id TEXT NOT NULL CHECK(length(offer_id) BETWEEN 1 AND 47 AND offer_id GLOB '[a-z0-9]*' AND offer_id NOT GLOB '*[^a-z0-9-]*'),
 version INTEGER NOT NULL CHECK(version BETWEEN 1 AND 9007199254740991),
 state TEXT NOT NULL CHECK(state IN ('published','withdrawn')),
 operation_id TEXT NOT NULL CHECK(length(operation_id)=36 AND substr(operation_id,9,1)='-' AND substr(operation_id,14,1)='-'
  AND substr(operation_id,19,1)='-' AND substr(operation_id,24,1)='-' AND substr(operation_id,15,1)='4'
  AND substr(operation_id,20,1) IN ('8','9','a','b') AND length(replace(operation_id,'-',''))=32
  AND replace(operation_id,'-','') NOT GLOB '*[^0-9a-f]*'),
 fingerprint TEXT NOT NULL CHECK(json_valid(fingerprint) AND json_type(fingerprint)='array'),
 currency TEXT,
 selling_amount_paisa INTEGER,
 reference_amount_paisa INTEGER,
 hosting_calendar_months INTEGER,
 hosting_start_basis TEXT,
 advertised_total_tax_inclusive INTEGER,
 PRIMARY KEY(offer_id,version),
 UNIQUE(offer_id,operation_id),
 CHECK(json_type(fingerprint,'$[1]') IS 'integer' AND json_extract(fingerprint,'$[1]') IS version-1
  AND ((state='published' AND json_array_length(fingerprint)=8 AND json_extract(fingerprint,'$[0]') IS 'publish'
    AND json_extract(fingerprint,'$[2]') IS currency AND json_type(fingerprint,'$[3]') IS 'integer'
    AND json_extract(fingerprint,'$[3]') IS selling_amount_paisa
    AND ((json_type(fingerprint,'$[4]') IS 'null' AND reference_amount_paisa IS NULL)
      OR (json_type(fingerprint,'$[4]') IS 'integer' AND ((json_extract(fingerprint,'$[4]') IS selling_amount_paisa AND reference_amount_paisa IS NULL)
       OR json_extract(fingerprint,'$[4]') IS reference_amount_paisa)))
    AND json_type(fingerprint,'$[5]') IS 'integer' AND json_extract(fingerprint,'$[5]') IS hosting_calendar_months
    AND json_extract(fingerprint,'$[6]') IS hosting_start_basis AND json_type(fingerprint,'$[7]') IS 'true')
   OR (state='withdrawn' AND json_array_length(fingerprint)=2 AND json_extract(fingerprint,'$[0]') IS 'withdraw'))),
 CHECK((state='published' AND currency IS 'INR' AND selling_amount_paisa IS NOT NULL
   AND selling_amount_paisa BETWEEN 1 AND 9007199254740991
   AND (reference_amount_paisa IS NULL OR (reference_amount_paisa BETWEEN 1 AND 9007199254740991 AND reference_amount_paisa>selling_amount_paisa))
   AND hosting_calendar_months IS 12 AND hosting_start_basis IS 'first-successful-publication' AND advertised_total_tax_inclusive IS 1)
  OR (state='withdrawn' AND currency IS NULL AND selling_amount_paisa IS NULL AND reference_amount_paisa IS NULL
   AND hosting_calendar_months IS NULL AND hosting_start_basis IS NULL AND advertised_total_tax_inclusive IS NULL))
) STRICT;
CREATE TRIGGER local_public_offer_sequence BEFORE INSERT ON local_public_offer_journal
WHEN NEW.version<>1+COALESCE((SELECT MAX(version) FROM local_public_offer_journal WHERE offer_id=NEW.offer_id),0)
 OR EXISTS(SELECT 1 FROM local_public_offer_journal WHERE offer_id=NEW.offer_id AND operation_id=NEW.operation_id)
 OR (NEW.state='withdrawn' AND NOT EXISTS(SELECT 1 FROM local_public_offer_journal WHERE offer_id=NEW.offer_id AND version=NEW.version-1 AND state='published'))
BEGIN SELECT RAISE(ABORT,'Invalid local public offer successor'); END;
CREATE TRIGGER local_public_offer_no_update BEFORE UPDATE ON local_public_offer_journal
BEGIN SELECT RAISE(ABORT,'Immutable local public offer journal'); END;
CREATE TRIGGER local_public_offer_no_delete BEFORE DELETE ON local_public_offer_journal
BEGIN SELECT RAISE(ABORT,'Immutable local public offer journal'); END;
