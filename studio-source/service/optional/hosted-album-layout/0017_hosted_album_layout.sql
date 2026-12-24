-- Optional normal Studio DB after album schema 0009 and shared storage 0013.
-- If evaluation is enabled, execute after 0015/0016; no direct physical membership FK or view is introduced.
CREATE TABLE photo_hosted_album_layouts (
 studio_id TEXT NOT NULL, project_id TEXT NOT NULL,gallery_id TEXT NOT NULL,source_version INTEGER NOT NULL,
 revision INTEGER NOT NULL CHECK(typeof(revision)='integer' AND revision BETWEEN 1 AND 200),
 approval_id TEXT NOT NULL,approved_at TEXT NOT NULL,
 selection_sha256 TEXT NOT NULL CHECK(length(selection_sha256)=64 AND selection_sha256 NOT GLOB '*[^0-9a-f]*'),
 layout_sha256 TEXT NOT NULL CHECK(length(layout_sha256)=64 AND layout_sha256 NOT GLOB '*[^0-9a-f]*'),
 layout_json TEXT NOT NULL CHECK(json_valid(layout_json) AND json_type(layout_json)='object' AND length(CAST(layout_json AS BLOB))<=131072),
 saved_by TEXT NOT NULL,saved_at INTEGER NOT NULL DEFAULT(unixepoch()),
 PRIMARY KEY(studio_id,gallery_id,source_version,revision),
 UNIQUE(studio_id,gallery_id,source_version,revision,layout_sha256),
 FOREIGN KEY(studio_id,project_id) REFERENCES photo_projects(studio_id,id),
 FOREIGN KEY(studio_id,gallery_id,source_version) REFERENCES photo_couple_final(studio_id,gallery_id,version),
 FOREIGN KEY(studio_id,gallery_id,source_version,approval_id) REFERENCES photo_review_grants(studio_id,gallery_id,version,id)
);
CREATE TRIGGER photo_hosted_layout_immutable BEFORE UPDATE ON photo_hosted_album_layouts
BEGIN SELECT RAISE(ABORT,'Hosted layout is immutable'); END;
CREATE TRIGGER photo_hosted_layout_keep BEFORE DELETE ON photo_hosted_album_layouts
BEGIN SELECT RAISE(ABORT,'Hosted layout is immutable'); END;
CREATE TABLE photo_hosted_album_offer_links (
 offer_id TEXT PRIMARY KEY REFERENCES photo_album_offers(id),
 studio_id TEXT NOT NULL,gallery_id TEXT NOT NULL,source_version INTEGER NOT NULL,revision INTEGER NOT NULL,layout_sha256 TEXT NOT NULL,
 pdf_sha256 TEXT NOT NULL CHECK(length(pdf_sha256)=64 AND pdf_sha256 NOT GLOB '*[^0-9a-f]*'),
 FOREIGN KEY(studio_id,gallery_id,source_version,revision,layout_sha256)
  REFERENCES photo_hosted_album_layouts(studio_id,gallery_id,source_version,revision,layout_sha256)
);
CREATE TRIGGER photo_hosted_album_link_fresh BEFORE INSERT ON photo_hosted_album_offer_links
WHEN NOT EXISTS(SELECT 1 FROM photo_album_current o JOIN photo_hosted_album_layouts l
 ON l.studio_id=o.studio_id AND l.gallery_id=o.gallery_id AND l.source_version=o.version
 WHERE o.id=NEW.offer_id AND o.studio_id=NEW.studio_id AND o.gallery_id=NEW.gallery_id AND o.version=NEW.source_version
 AND o.digest=NEW.pdf_sha256 AND l.revision=NEW.revision AND l.layout_sha256=NEW.layout_sha256
 AND l.revision=(SELECT MAX(q.revision) FROM photo_hosted_album_layouts q WHERE q.studio_id=l.studio_id AND q.gallery_id=l.gallery_id AND q.source_version=l.source_version))
BEGIN SELECT RAISE(ABORT,'Hosted album layout changed'); END;
CREATE TRIGGER photo_hosted_album_link_immutable BEFORE UPDATE ON photo_hosted_album_offer_links
BEGIN SELECT RAISE(ABORT,'Hosted album proof link is immutable'); END;
CREATE TRIGGER photo_hosted_album_link_keep BEFORE DELETE ON photo_hosted_album_offer_links
BEGIN SELECT RAISE(ABORT,'Hosted album proof link is immutable'); END;
CREATE TABLE photo_hosted_album_review_events(
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 offer_id TEXT NOT NULL REFERENCES photo_hosted_album_offer_links(offer_id),
 request_id TEXT NOT NULL, actor TEXT NOT NULL, spread_id TEXT NOT NULL,
 side TEXT CHECK(side IS NULL OR side IN ('left','right','panorama')),
 frame_index INTEGER CHECK(frame_index IS NULL OR (typeof(frame_index)='integer' AND frame_index BETWEEN 0 AND 3)),
 asset_id TEXT,
 decision TEXT NOT NULL CHECK(decision IN ('note','approved','changes')),
 note TEXT NOT NULL CHECK(length(note)<=500),
 recorded_at INTEGER NOT NULL DEFAULT(unixepoch()),
 UNIQUE(offer_id,request_id),
 CHECK((side IS NULL AND frame_index IS NULL AND asset_id IS NULL)
 OR (side IS NOT NULL AND frame_index IS NOT NULL AND asset_id IS NOT NULL AND decision='note')),
 CHECK(decision='approved' OR length(trim(note))>0)
);
CREATE INDEX photo_hosted_album_review_events_offer ON photo_hosted_album_review_events(offer_id,id);
CREATE TRIGGER photo_hosted_album_review_immutable BEFORE UPDATE ON photo_hosted_album_review_events
BEGIN SELECT RAISE(ABORT,'Hosted album review is immutable'); END;
CREATE TRIGGER photo_hosted_album_review_keep BEFORE DELETE ON photo_hosted_album_review_events
BEGIN SELECT RAISE(ABORT,'Hosted album review is immutable'); END;
-- Only new layout-linked proof offers require spread-level final approval. Legacy exact PDFs are unchanged.
CREATE TRIGGER photo_hosted_album_final_fresh BEFORE INSERT ON photo_album_answers
WHEN EXISTS(SELECT 1 FROM photo_hosted_album_offer_links WHERE offer_id=NEW.id)
AND NOT EXISTS(
 SELECT 1 FROM photo_hosted_album_offer_links p JOIN photo_hosted_album_layouts l
 ON l.studio_id=p.studio_id AND l.gallery_id=p.gallery_id AND l.source_version=p.source_version AND l.revision=p.revision
 JOIN photo_album_current o ON o.id=p.offer_id
 WHERE p.offer_id=NEW.id AND l.layout_sha256=p.layout_sha256 AND o.digest=p.pdf_sha256
 AND l.revision=(SELECT MAX(q.revision) FROM photo_hosted_album_layouts q WHERE q.studio_id=l.studio_id AND q.gallery_id=l.gallery_id AND q.source_version=l.source_version)
 AND (NEW.decision<>'approved' OR NOT EXISTS(SELECT 1 FROM json_each(l.layout_json,'$.spreads') sp
 WHERE COALESCE((SELECT e.decision FROM photo_hosted_album_review_events e WHERE e.offer_id=p.offer_id
 AND e.spread_id=json_extract(sp.value,'$.id') AND e.decision<>'note' ORDER BY e.id DESC LIMIT 1),'pending')<>'approved'))
)
BEGIN SELECT RAISE(IGNORE); END;
CREATE TRIGGER photo_hosted_album_delivery_fresh BEFORE INSERT ON photo_album_deliveries
WHEN EXISTS(SELECT 1 FROM photo_hosted_album_offer_links WHERE offer_id=NEW.id)
AND NOT EXISTS(SELECT 1 FROM photo_hosted_album_offer_links p JOIN photo_album_current o ON o.id=p.offer_id
 JOIN photo_hosted_album_layouts l ON l.studio_id=p.studio_id AND l.gallery_id=p.gallery_id AND l.source_version=p.source_version AND l.revision=p.revision
 WHERE p.offer_id=NEW.id AND l.layout_sha256=p.layout_sha256 AND o.digest=p.pdf_sha256
 AND l.revision=(SELECT MAX(q.revision) FROM photo_hosted_album_layouts q WHERE q.studio_id=l.studio_id AND q.gallery_id=l.gallery_id AND q.source_version=l.source_version))
BEGIN SELECT RAISE(IGNORE); END;
