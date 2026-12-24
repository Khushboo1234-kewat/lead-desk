-- Add indexes to keep lead listing, stats, digest, and note count lookups fast.
CREATE INDEX IF NOT EXISTS idx_leads_created_at ON leads(created_at);
CREATE INDEX IF NOT EXISTS idx_leads_team_owner ON leads(team, owner_id);
CREATE INDEX IF NOT EXISTS idx_notes_lead_id ON notes(lead_id);
