CREATE TABLE vault_funnel (
  source TEXT NOT NULL,
  traffic TEXT NOT NULL,
  visitor TEXT NOT NULL,
  mode TEXT NOT NULL,
  run TEXT NOT NULL,
  step TEXT NOT NULL,
  received INTEGER NOT NULL,
  PRIMARY KEY (source, traffic, visitor, mode, run, step)
) WITHOUT ROWID;
--> statement-breakpoint
CREATE INDEX vault_funnel_runs ON vault_funnel (traffic, source, mode, run, step);
