-- Private disposable mirror only. No route, live migration, ownership change or transfer.
-- Only surrogate positive integers, category codes and timestamps enter the schema.
CREATE TABLE cp_project (
  project INTEGER PRIMARY KEY CHECK(project>0), source INTEGER NOT NULL CHECK(source>0),
  revision INTEGER NOT NULL CHECK(revision>0), domain_mode TEXT NOT NULL CHECK(domain_mode IN ('unreviewed','provider','custom')),
  inventory_complete INTEGER NOT NULL CHECK(inventory_complete IN (0,1))
) STRICT;
CREATE TABLE cp_context (
  project INTEGER NOT NULL REFERENCES cp_project, destination INTEGER NOT NULL CHECK(destination>0),
  subject INTEGER NOT NULL CHECK(subject>0), start INTEGER NOT NULL, end INTEGER NOT NULL CHECK(end>start),
  revoked INTEGER NOT NULL DEFAULT 0 CHECK(revoked IN (0,1)), PRIMARY KEY(project,destination,subject)
) STRICT;
CREATE TABLE cp_inventory (
  project INTEGER NOT NULL REFERENCES cp_project, slot INTEGER NOT NULL CHECK(slot>0),
  version INTEGER NOT NULL CHECK(version>0), category TEXT NOT NULL,
  required INTEGER NOT NULL CHECK(required IN (0,1)), PRIMARY KEY(project,slot)
) STRICT;
CREATE TABLE cp_right (
  project INTEGER NOT NULL, slot INTEGER NOT NULL, asset_version INTEGER NOT NULL CHECK(asset_version>0),
  destination INTEGER NOT NULL CHECK(destination>0), use_code TEXT NOT NULL, start INTEGER NOT NULL,
  end INTEGER NOT NULL CHECK(end>start), revoked INTEGER NOT NULL CHECK(revoked IN (0,1)),
  PRIMARY KEY(project, slot, asset_version, destination, use_code),
  FOREIGN KEY(project,slot) REFERENCES cp_inventory
) STRICT;
-- Controlled upstream evidence policy, supplied explicitly. No default certifier.
CREATE TABLE cp_attestor (
  project INTEGER NOT NULL REFERENCES cp_project, destination INTEGER NOT NULL CHECK(destination>0),
  gate TEXT NOT NULL, attestor INTEGER NOT NULL CHECK(attestor>0), start INTEGER NOT NULL,
  end INTEGER NOT NULL CHECK(end>start), revoked INTEGER NOT NULL CHECK(revoked IN (0,1)),
  PRIMARY KEY(project,destination,gate,attestor)
) STRICT;
CREATE TABLE cp_review (
  project INTEGER NOT NULL REFERENCES cp_project, destination INTEGER NOT NULL CHECK(destination>0),
  revision INTEGER NOT NULL CHECK(revision>0), gate TEXT NOT NULL, attesting_workspace INTEGER NOT NULL CHECK(attesting_workspace>0), start INTEGER NOT NULL, end INTEGER NOT NULL CHECK(end>start),
  revoked INTEGER NOT NULL CHECK(revoked IN (0,1)), PRIMARY KEY(project,destination,revision,gate,attesting_workspace)
) STRICT;
-- Every change to inventory/rights invalidates both parties' older acknowledgements.
CREATE TRIGGER cp_item_add AFTER INSERT ON cp_inventory BEGIN UPDATE cp_project SET revision=revision+1 WHERE project=NEW.project; END;
CREATE TRIGGER cp_item_remove AFTER DELETE ON cp_inventory BEGIN UPDATE cp_project SET revision=revision+1 WHERE project=OLD.project; END;
CREATE TRIGGER cp_item_edit AFTER UPDATE ON cp_inventory BEGIN UPDATE cp_project SET revision=revision+1 WHERE project IN (NEW.project,OLD.project); END;
CREATE TRIGGER cp_right_add AFTER INSERT ON cp_right BEGIN UPDATE cp_project SET revision=revision+1 WHERE project=NEW.project; END;
CREATE TRIGGER cp_right_remove AFTER DELETE ON cp_right BEGIN UPDATE cp_project SET revision=revision+1 WHERE project=OLD.project; END;
CREATE TRIGGER cp_right_edit AFTER UPDATE ON cp_right BEGIN UPDATE cp_project SET revision=revision+1 WHERE project IN (NEW.project,OLD.project); END;
CREATE TRIGGER cp_config_change AFTER UPDATE OF domain_mode,inventory_complete ON cp_project
WHEN NEW.domain_mode<>OLD.domain_mode OR NEW.inventory_complete<>OLD.inventory_complete
BEGIN UPDATE cp_project SET revision=revision+1 WHERE project=NEW.project; END;
CREATE TRIGGER cp_no_owner_update BEFORE UPDATE OF project,source ON cp_project
WHEN NEW.project<>OLD.project OR NEW.source<>OLD.source BEGIN SELECT RAISE(ABORT,'Preflight does not change custody'); END;
CREATE TRIGGER cp_monotonic BEFORE UPDATE OF revision ON cp_project
WHEN NEW.revision<>OLD.revision+1 BEGIN SELECT RAISE(ABORT,'Version must advance one step'); END;
