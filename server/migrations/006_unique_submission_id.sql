-- Enforce uniqueness for non-null submission IDs so duplicate form submits/retries
-- cannot create duplicate leads across concurrent API instances.
CREATE UNIQUE INDEX IF NOT EXISTS idx_leads_submission_id
  ON leads(submission_id)
  WHERE submission_id IS NOT NULL;
