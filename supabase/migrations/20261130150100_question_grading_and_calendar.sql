CREATE SCHEMA question_grading;
CREATE SCHEMA challenge_admin;

REVOKE ALL ON SCHEMA question_grading, challenge_admin FROM PUBLIC, anon, authenticated, service_role;

CREATE TABLE question_grading.question_answers (
  version_id uuid PRIMARY KEY,
  correct_alternative_id text NOT NULL,
  solution jsonb NOT NULL,
  CONSTRAINT question_answers_version_id_fkey FOREIGN KEY (version_id)
    REFERENCES question_catalog.question_versions (id) ON DELETE RESTRICT,
  CONSTRAINT question_answers_alternative_fkey FOREIGN KEY (version_id, correct_alternative_id)
    REFERENCES question_catalog.question_alternatives (version_id, id) ON DELETE RESTRICT,
  CONSTRAINT question_answers_solution_check CHECK (
    CASE WHEN jsonb_typeof(solution) = 'array' THEN jsonb_array_length(solution) > 0 ELSE false END
  )
);

CREATE TABLE challenge_admin.daily_challenges (
  id uuid PRIMARY KEY,
  challenge_date date NOT NULL,
  status text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  published_at timestamptz,
  withdrawn_at timestamptz,
  withdrawal_reason text,
  CONSTRAINT daily_challenges_challenge_date_key UNIQUE (challenge_date),
  CONSTRAINT daily_challenges_status_check CHECK (status IN ('draft', 'published', 'withdrawn')),
  CONSTRAINT daily_challenges_publication_check CHECK (status <> 'published' OR published_at IS NOT NULL),
  CONSTRAINT daily_challenges_withdrawal_check CHECK (
    status <> 'withdrawn' OR
    (withdrawn_at IS NOT NULL AND withdrawal_reason IS NOT NULL AND withdrawal_reason ~ '[^[:space:]]')
  )
);

CREATE TABLE challenge_admin.daily_challenge_items (
  id uuid PRIMARY KEY,
  challenge_id uuid NOT NULL,
  version_id uuid NOT NULL,
  question_id text NOT NULL,
  difficulty text NOT NULL,
  CONSTRAINT daily_challenge_items_challenge_id_fkey FOREIGN KEY (challenge_id)
    REFERENCES challenge_admin.daily_challenges (id) ON DELETE RESTRICT,
  CONSTRAINT daily_challenge_items_version_identity_fkey FOREIGN KEY (version_id, question_id, difficulty)
    REFERENCES question_catalog.question_versions (id, question_id, difficulty) ON DELETE RESTRICT,
  CONSTRAINT daily_challenge_items_difficulty_key UNIQUE (challenge_id, difficulty),
  CONSTRAINT daily_challenge_items_question_key UNIQUE (challenge_id, question_id)
);

CREATE INDEX daily_challenge_items_version_id_idx ON challenge_admin.daily_challenge_items (version_id);
CREATE INDEX daily_challenge_items_question_challenge_idx ON challenge_admin.daily_challenge_items (question_id, challenge_id);

REVOKE ALL ON ALL TABLES IN SCHEMA question_grading, challenge_admin FROM PUBLIC, anon, authenticated, service_role;
