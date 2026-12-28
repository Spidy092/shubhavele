-- OPTIONAL review-only local APPLICATION D1 migration after 0002_private_draft_terms.sql.
-- No deployed application, public display, price/default seed or entitlement.
-- Existing revisions immutable. Null is unset; inclusive metadata is not a tax rate.
ALTER TABLE operator_native_price_versions ADD COLUMN reference_amount_paisa INTEGER CHECK(reference_amount_paisa BETWEEN 1 AND 9007199254740991);
ALTER TABLE operator_native_price_versions ADD COLUMN advertised_total_tax_inclusive INTEGER CHECK(advertised_total_tax_inclusive=1);
ALTER TABLE operator_native_price_versions ADD COLUMN draft_advertised_price_version INTEGER CHECK(draft_advertised_price_version=1);
CREATE TRIGGER operator_native_advertised_price_fence BEFORE INSERT ON operator_native_price_versions
WHEN (NEW.draft_advertised_price_version IS NULL AND (
 NEW.reference_amount_paisa IS NOT NULL OR NEW.advertised_total_tax_inclusive IS NOT NULL
 OR EXISTS (SELECT 1 FROM operator_native_price_versions v WHERE v.offer_id=NEW.offer_id AND v.revision=NEW.revision-1 AND v.draft_advertised_price_version=1)))
 OR (NEW.draft_advertised_price_version=1 AND (
 NEW.draft_terms_version IS NOT 1 OR NEW.family<>'invitation'
 OR (NEW.reference_amount_paisa IS NOT NULL AND (NEW.family<>'invitation' OR NEW.reference_amount_paisa<NEW.amount_paisa))
 OR (NEW.advertised_total_tax_inclusive IS NOT NULL AND (NEW.billing_basis='trial' OR NEW.amount_paisa<=0 OR NEW.tax_treatment IN ('exclusive','not-applicable')))))
BEGIN SELECT RAISE(ABORT,'Invalid private advertised price draft'); END;
