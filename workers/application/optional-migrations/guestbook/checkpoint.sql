-- Independent maintenance D1 only, outside the application restore set.
CREATE TABLE gb_suppressions (
 seq INTEGER PRIMARY KEY AUTOINCREMENT,
 message TEXT UNIQUE NOT NULL,
 recorded_at INTEGER NOT NULL
);
