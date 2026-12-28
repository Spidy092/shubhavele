-- OPTIONAL review-only local APPLICATION D1 migration after native-pricing/0001.sql.
-- Never apply to deployed D1 from this candidate. No seed/default price or terms.
-- Existing revisions stay immutable; NULL means unset, not zero.
ALTER TABLE operator_native_price_versions ADD COLUMN tax_treatment TEXT CHECK(tax_treatment IN ('inclusive','exclusive','not-applicable'));
ALTER TABLE operator_native_price_versions ADD COLUMN tax_rate_basis_points INTEGER CHECK(tax_rate_basis_points BETWEEN 0 AND 9007199254740991);
ALTER TABLE operator_native_price_versions ADD COLUMN initial_hosting_months INTEGER CHECK(initial_hosting_months=12);
ALTER TABLE operator_native_price_versions ADD COLUMN renewal_amount_paisa INTEGER CHECK(renewal_amount_paisa BETWEEN 0 AND 9007199254740991);
ALTER TABLE operator_native_price_versions ADD COLUMN renewal_months INTEGER CHECK(renewal_months BETWEEN 1 AND 9007199254740991);
ALTER TABLE operator_native_price_versions ADD COLUMN draft_terms_version INTEGER CHECK(draft_terms_version=1);
CREATE TRIGGER operator_native_draft_terms_fence BEFORE INSERT ON operator_native_price_versions
WHEN (NEW.draft_terms_version IS NULL AND (
 NEW.tax_treatment IS NOT NULL OR NEW.tax_rate_basis_points IS NOT NULL OR NEW.initial_hosting_months IS NOT NULL OR NEW.renewal_amount_paisa IS NOT NULL OR NEW.renewal_months IS NOT NULL
 OR EXISTS (SELECT 1 FROM operator_native_price_versions v WHERE v.offer_id=NEW.offer_id AND v.revision=NEW.revision-1 AND v.draft_terms_version=1)))
 OR (NEW.draft_terms_version=1 AND (
 ((NEW.tax_treatment IS NULL OR NEW.tax_treatment='not-applicable')<>(NEW.tax_rate_basis_points IS NULL))
 OR ((NEW.renewal_amount_paisa IS NULL)<>(NEW.renewal_months IS NULL))
 OR (NEW.renewal_months IS NOT NULL AND NEW.initial_hosting_months IS NULL)
 OR ((NEW.initial_hosting_months IS NOT NULL OR NEW.renewal_months IS NOT NULL) AND
     (NEW.offer_id NOT IN ('standard-invitation','premium-invitation','signature-invitation') OR NEW.family<>'invitation' OR NEW.billing_basis<>'one-time'))
 OR (NEW.billing_basis='trial' AND (NEW.tax_treatment IS NOT NULL OR NEW.tax_rate_basis_points IS NOT NULL OR NEW.initial_hosting_months IS NOT NULL OR NEW.renewal_amount_paisa IS NOT NULL OR NEW.renewal_months IS NOT NULL))))
BEGIN SELECT RAISE(ABORT,'Invalid private draft terms'); END;
