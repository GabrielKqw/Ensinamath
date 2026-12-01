-- Applied by the restricted migrator inside the CLI migration transaction.
-- challenge_access.eligible_items runs on every read and grading request and
-- filters triage pairs by status = 'pending', as does has_pending_duplicate in
-- approval and scheduling. Final decisions accumulate, so a partial index keeps
-- the pending lookup proportional to the open triage instead of the whole history.
SET LOCAL ROLE ensinamath_owner;

CREATE INDEX question_duplicate_candidates_pending_idx
  ON question_editorial.question_duplicate_candidates (question_low_id, question_high_id)
  WHERE status = 'pending';

RESET ROLE;
