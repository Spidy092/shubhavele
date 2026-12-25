-- Optional application D1, after invitations and publication_live.
CREATE TABLE gb_books (
 site TEXT PRIMARY KEY REFERENCES invitations(id),
 owner TEXT NOT NULL, generation INTEGER NOT NULL, revision TEXT NOT NULL,
 policy TEXT NOT NULL, enabled INTEGER NOT NULL CHECK(enabled IN (0,1)),
 moderation TEXT NOT NULL DEFAULT 'owner' CHECK(moderation='owner'),
 version INTEGER NOT NULL, created INTEGER NOT NULL, updated INTEGER NOT NULL
);
CREATE TABLE gb_messages (
 seq INTEGER PRIMARY KEY AUTOINCREMENT,
 cursor TEXT NOT NULL UNIQUE DEFAULT (lower(hex(randomblob(16)))),
 id TEXT UNIQUE NOT NULL, site TEXT NOT NULL REFERENCES gb_books(site),
 owner TEXT NOT NULL, generation INTEGER NOT NULL, revision TEXT NOT NULL,
 policy TEXT NOT NULL, request TEXT NOT NULL, body TEXT,
 created INTEGER NOT NULL, expires INTEGER NOT NULL,
 state TEXT NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','approved','removed','rejected','deleted')),
 version INTEGER NOT NULL DEFAULT 1, actor TEXT, action TEXT NOT NULL, updated INTEGER NOT NULL,
 CHECK((state IN ('pending','approved') AND body IS NOT NULL) OR
       (state IN ('removed','rejected','deleted') AND body IS NULL)),
 UNIQUE(site,request)
);
CREATE INDEX gb_queue ON gb_messages(site,state,seq);
CREATE INDEX gb_expiry ON gb_messages(expires) WHERE body IS NOT NULL;
CREATE TABLE gb_events (
 seq INTEGER PRIMARY KEY AUTOINCREMENT, site TEXT NOT NULL, message TEXT NOT NULL,
 actor TEXT, prior TEXT, state TEXT NOT NULL, at INTEGER NOT NULL,
 action TEXT NOT NULL, UNIQUE(site,message,action)
);
CREATE TRIGGER gb_submit AFTER INSERT ON gb_messages BEGIN
 INSERT INTO gb_events(site,message,state,at,action) VALUES(NEW.site,NEW.id,NEW.state,NEW.created,NEW.action);
END;
CREATE TRIGGER gb_change AFTER UPDATE OF state ON gb_messages BEGIN
 INSERT INTO gb_events(site,message,actor,prior,state,at,action)
 VALUES(NEW.site,NEW.id,NEW.actor,OLD.state,NEW.state,NEW.updated,NEW.action);
END;
CREATE TRIGGER gb_event_immutable BEFORE UPDATE ON gb_events BEGIN
 SELECT RAISE(ABORT,'Guestbook events cannot be edited');
END;
