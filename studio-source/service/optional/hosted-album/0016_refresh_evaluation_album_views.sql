-- Evaluation-only; execute AFTER reviewed 0015 membership view migration.
-- SQLite ALTER TABLE RENAME rewrites old dependent view references to the physical table.
-- Restore authorization against the time-aware membership view. Paid DB must not apply this.
CREATE TABLE photo_album_evaluation_view_guard(valid INTEGER NOT NULL CHECK(valid=1));
INSERT INTO photo_album_evaluation_view_guard
SELECT EXISTS(SELECT 1 FROM sqlite_schema WHERE type='view' AND name='photo_studio_memberships')
 AND EXISTS(SELECT 1 FROM sqlite_schema WHERE type='table' AND name='photo_evaluation_grants');
DROP TABLE photo_album_evaluation_view_guard;
DROP VIEW photo_album_current;
DROP VIEW photo_album_history;
CREATE VIEW photo_album_history AS
 SELECT o.*,a.decision,a.feedback,a.recorded AS decided,d.recorded AS delivered
 FROM photo_album_offers o LEFT JOIN photo_album_answers a USING(id)
 LEFT JOIN photo_album_deliveries d USING(id)
 JOIN photo_studios s ON s.id=o.studio_id AND s.owner_subject=o.owner
 JOIN photo_studio_memberships m ON m.studio_id=s.id AND m.subject=o.owner AND m.active=1;
CREATE VIEW photo_album_current AS SELECT o.* FROM photo_album_history o
 WHERE closed=0 AND until>unixepoch()
 AND edition=(SELECT max(edition) FROM photo_album_offers WHERE gallery_id=o.gallery_id AND studio_id=o.studio_id)
 AND version=(SELECT max(version) FROM photo_gallery_revisions WHERE gallery_id=o.gallery_id AND studio_id=o.studio_id);
