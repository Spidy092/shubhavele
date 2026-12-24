-- Append-only via the local application. No operator grants or active terms seeded.
CREATE TABLE commerce_events (
 seq INTEGER PRIMARY KEY,
 action TEXT NOT NULL CHECK(action IN ('draft','submit','approve','activate','retire','subscribe','cancel','suspend','restore','renew')),
 actor TEXT NOT NULL,
 reason TEXT NOT NULL,
 target TEXT NOT NULL,
 reference TEXT UNIQUE,
 terms TEXT NOT NULL CHECK(json_valid(terms)),
 created_at INTEGER NOT NULL
);
CREATE INDEX commerce_target ON commerce_events(target,seq DESC);
CREATE INDEX commerce_action ON commerce_events(action,seq DESC);
