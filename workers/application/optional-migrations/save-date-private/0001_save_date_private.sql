-- Optional isolated candidate tables. Do not apply to live until approved/validated.
CREATE TABLE save_date_drafts (
 id TEXT PRIMARY KEY,
 owner_id TEXT NOT NULL,
 local_draft_id TEXT NOT NULL,
 template_id TEXT NOT NULL CHECK(template_id IN ('rose-post','first-flame','monsoon-plume','blossom-passage','wingbeat','silver-tide','golden-coordinates')),
 draft_json TEXT NOT NULL CHECK(json_valid(draft_json)),
 schema_version INTEGER NOT NULL CHECK(schema_version=1),
 template_version INTEGER NOT NULL CHECK(template_version=1),
 renderer_version INTEGER NOT NULL CHECK(renderer_version=1),
 source_ref TEXT NOT NULL CHECK(length(source_ref)=40),
 draft_version INTEGER NOT NULL DEFAULT 1 CHECK(draft_version>0),
 created_at INTEGER NOT NULL,
 updated_at INTEGER NOT NULL,
 UNIQUE(owner_id,local_draft_id)
);
CREATE INDEX save_date_owner_index ON save_date_drafts(owner_id,updated_at DESC);
CREATE TABLE save_date_private_revisions (
 id TEXT PRIMARY KEY,
 draft_id TEXT NOT NULL REFERENCES save_date_drafts(id),
 owner_id TEXT NOT NULL,
 draft_version INTEGER NOT NULL CHECK(draft_version>0),
 snapshot TEXT NOT NULL CHECK(json_valid(snapshot)),
 html_text TEXT NOT NULL CHECK(length(html_text)<=380000),
 html_sha256 TEXT NOT NULL CHECK(length(html_sha256)=64),
 manifest TEXT NOT NULL CHECK(json_valid(manifest)),
 created_at INTEGER NOT NULL,
 UNIQUE(draft_id,draft_version)
);
CREATE INDEX save_date_private_revisions_owner ON save_date_private_revisions(owner_id,draft_id,draft_version);
CREATE TRIGGER save_date_drafts_immutable_identity BEFORE UPDATE ON save_date_drafts
 WHEN new.id IS NOT old.id OR new.owner_id IS NOT old.owner_id OR new.local_draft_id IS NOT old.local_draft_id OR new.template_id IS NOT old.template_id OR new.schema_version IS NOT old.schema_version OR new.template_version IS NOT old.template_version OR new.renderer_version IS NOT old.renderer_version OR new.source_ref IS NOT old.source_ref
 BEGIN SELECT RAISE(ABORT,'save_date_identity_immutable'); END;
CREATE TRIGGER save_date_private_revision_immutable BEFORE UPDATE ON save_date_private_revisions
 BEGIN SELECT RAISE(ABORT,'save_date_revision_immutable'); END;

