-- Isolated REQ-049/050 rehearsal schema. NOT an application migration.
CREATE TABLE IF NOT EXISTS rehearsal_alias_policy (
  namespace TEXT PRIMARY KEY NOT NULL,
  policy_json TEXT NOT NULL CHECK(json_valid(policy_json))
) STRICT;

-- Each non-null slug is permanently claimed within this rehearsal namespace;
-- site identity is immutable. Retiring a site adds a row; no row is deleted.
CREATE TABLE IF NOT EXISTS rehearsal_alias_event (
  namespace TEXT NOT NULL REFERENCES rehearsal_alias_policy(namespace),
  site_id TEXT NOT NULL,
  revision INTEGER NOT NULL CHECK(revision > 0),
  request_id TEXT NOT NULL,
  verb TEXT NOT NULL CHECK(verb IN ('claim','rename','retire')),
  slug TEXT,
  CHECK((verb='retire' AND slug IS NULL) OR (verb<>'retire' AND slug IS NOT NULL)),
  CHECK((verb='claim')=(revision=1)),
  PRIMARY KEY(namespace,site_id,revision),
  UNIQUE(namespace,slug),
  UNIQUE(namespace,request_id)
) STRICT;
