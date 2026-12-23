-- Customer TEST only: read-only, AFTER the four numbered migrations.
-- Checks app table presence and the reviewed definitions of every named index.
-- No customer, payment, or identity records are read. Pair with the runbook's
-- separate target, ledger, unexpected table, quick_check and foreign_key checks.
WITH
  app_tables(name) AS (VALUES
    ('account'),
    ('auth_email_outbox'),
    ('auth_rate_windows'),
    ('entitlements'),
    ('invitations'),
    ('media'),
    ('payment_captures'),
    ('payment_orders'),
    ('preview_grants'),
    ('publication_jobs'),
    ('publication_live'),
    ('reconciliation_cooldowns'),
    ('revisions'),
    ('session'),
    ('user'),
    ('verification')
  ),
  expected_index(name, tbl, ddl) AS (VALUES
    ('account_provider_account_idx', 'account', 'CREATE UNIQUE INDEX "account_provider_account_idx" ON "account"("providerId", "accountId")'),
    ('account_userId_idx', 'account', 'CREATE INDEX "account_userId_idx" ON "account"("userId")'),
    ('auth_email_outbox_expirations', 'auth_email_outbox', 'CREATE INDEX auth_email_outbox_expirations ON auth_email_outbox(expires_at)'),
    ('auth_email_outbox_ready', 'auth_email_outbox', 'CREATE INDEX auth_email_outbox_ready ON auth_email_outbox(state, next_attempt_at)'),
    ('auth_rate_expirations', 'auth_rate_windows', 'CREATE INDEX auth_rate_expirations ON auth_rate_windows(expires_at)'),
    ('capture_by_order', 'payment_captures', 'CREATE INDEX capture_by_order ON payment_captures(order_id)'),
    ('invitations_owner', 'invitations', 'CREATE INDEX invitations_owner ON invitations(owner_id, updated_at DESC)'),
    ('media_invitation', 'media', 'CREATE INDEX media_invitation ON media(invitation_id)'),
    ('one_open_payment_order', 'payment_orders', 'CREATE UNIQUE INDEX one_open_payment_order ON payment_orders(invitation_id)
  WHERE state IN (''creating'',''active'',''paid_pending'')'),
    ('payment_order_by_invitation', 'payment_orders', 'CREATE INDEX payment_order_by_invitation ON payment_orders(invitation_id,created_at)'),
    ('payment_reconciliation', 'payment_orders', 'CREATE INDEX payment_reconciliation ON payment_orders(state,last_checked_at,created_at)'),
    ('preview_invitation', 'preview_grants', 'CREATE INDEX preview_invitation ON preview_grants(invitation_id,owner_id)'),
    ('publication_jobs_due', 'publication_jobs', 'CREATE INDEX publication_jobs_due ON publication_jobs(work_state, next_attempt_at, lease_until)'),
    ('session_userId_idx', 'session', 'CREATE INDEX "session_userId_idx" ON "session"("userId")'),
    ('verification_identifier_idx', 'verification', 'CREATE INDEX "verification_identifier_idx" ON "verification"("identifier")')
  ),
  actual_index(name, tbl, ddl) AS (
    SELECT name, tbl_name, replace(sql, char(13) || char(10), char(10))
    FROM sqlite_schema
    WHERE type = 'index' AND sql IS NOT NULL
      AND tbl_name IN (SELECT name FROM app_tables)
  ),
  counts AS (
    SELECT
      (SELECT count(*) FROM app_tables t WHERE NOT EXISTS
        (SELECT 1 FROM sqlite_schema s WHERE s.type = 'table' AND s.name = t.name)) AS missing_app_tables,
      (SELECT count(*) FROM expected_index e WHERE NOT EXISTS
        (SELECT 1 FROM actual_index a WHERE a.name = e.name)) AS missing_named_indexes,
      (SELECT count(*) FROM expected_index e JOIN actual_index a ON a.name = e.name
        WHERE e.tbl <> a.tbl OR e.ddl <> a.ddl) AS changed_named_indexes,
      (SELECT count(*) FROM actual_index a WHERE NOT EXISTS
        (SELECT 1 FROM expected_index e WHERE e.name = a.name)) AS extra_named_indexes
  )
SELECT CASE WHEN missing_app_tables + missing_named_indexes + changed_named_indexes + extra_named_indexes = 0
       THEN 'MATCH' ELSE 'STOP' END AS schema_receipt,
       missing_app_tables, missing_named_indexes, changed_named_indexes, extra_named_indexes
FROM counts;
