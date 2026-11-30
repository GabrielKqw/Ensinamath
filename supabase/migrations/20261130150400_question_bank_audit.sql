-- Audit corrections keep the four approved migrations and existing data model.
ALTER TABLE question_catalog.questions ADD CONSTRAINT questions_created_at_finite
  CHECK (isfinite(created_at));
ALTER TABLE question_catalog.question_versions ADD CONSTRAINT question_versions_timestamps_finite
  CHECK (isfinite(created_at) AND (math_reviewed_at IS NULL OR isfinite(math_reviewed_at))
    AND (withdrawn_at IS NULL OR isfinite(withdrawn_at)));
ALTER TABLE question_editorial.question_sources ADD CONSTRAINT question_sources_reviewed_at_finite
  CHECK (isfinite(provenance_reviewed_at));
ALTER TABLE question_editorial.supporting_texts ADD CONSTRAINT supporting_texts_timestamps_finite
  CHECK ((provenance_reviewed_at IS NULL OR isfinite(provenance_reviewed_at))
    AND (withdrawn_at IS NULL OR isfinite(withdrawn_at)));
ALTER TABLE question_editorial.content_assets ADD CONSTRAINT content_assets_timestamps_finite
  CHECK ((provenance_reviewed_at IS NULL OR isfinite(provenance_reviewed_at))
    AND (withdrawn_at IS NULL OR isfinite(withdrawn_at)));
ALTER TABLE question_editorial.question_duplicate_candidates ADD CONSTRAINT duplicate_candidates_timestamps_finite
  CHECK (isfinite(created_at) AND (reviewed_at IS NULL OR isfinite(reviewed_at)));
ALTER TABLE challenge_admin.daily_challenges ADD CONSTRAINT daily_challenges_dates_finite
  CHECK (isfinite(challenge_date) AND isfinite(created_at)
    AND (published_at IS NULL OR isfinite(published_at))
    AND (withdrawn_at IS NULL OR isfinite(withdrawn_at)));

CREATE FUNCTION question_editorial.guard_asset_storage_identity() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'asset_storage_identity_frozen';
END;
$$;

-- Run after the existing freeze guard to preserve its diagnostic for verified assets.
CREATE TRIGGER zz_storage_identity_guard AFTER UPDATE ON question_editorial.content_assets
FOR EACH ROW WHEN (ROW(OLD.storage_kind, OLD.object_key) IS DISTINCT FROM ROW(NEW.storage_kind, NEW.object_key))
EXECUTE FUNCTION question_editorial.guard_asset_storage_identity();

CREATE FUNCTION question_editorial.guard_distinct_candidates() RETURNS trigger
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF TG_RELID = 'question_editorial.question_duplicate_candidates'::regclass THEN
    IF question_editorial.canonical_id(NEW.question_low_id) <> question_editorial.canonical_id(NEW.question_high_id) THEN
      RETURN NULL;
    END IF;
  ELSE
    IF NOT EXISTS (
      SELECT 1 FROM next_distinct_questions next
      JOIN previous_distinct_questions previous USING (id)
      JOIN question_editorial.question_duplicate_candidates c
        ON next.id IN (c.question_low_id, c.question_high_id)
      WHERE next.canonical_question_id IS DISTINCT FROM previous.canonical_question_id AND c.status = 'distinct'
        AND question_editorial.canonical_id(c.question_low_id) = question_editorial.canonical_id(c.question_high_id)
    ) THEN
      RETURN NULL;
    END IF;
  END IF;
  RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'duplicate_distinct_conflicts_with_group';
END;
$$;

CREATE TRIGGER zz_distinct_candidate_guard AFTER INSERT OR UPDATE ON question_editorial.question_duplicate_candidates
FOR EACH ROW WHEN (NEW.status = 'distinct')
EXECUTE FUNCTION question_editorial.guard_distinct_candidates();

CREATE TRIGGER zz_distinct_merge_guard AFTER UPDATE ON question_catalog.questions
REFERENCING OLD TABLE AS previous_distinct_questions NEW TABLE AS next_distinct_questions
FOR EACH STATEMENT EXECUTE FUNCTION question_editorial.guard_distinct_candidates();

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM question_editorial.question_duplicate_candidates
    WHERE status = 'distinct'
      AND question_editorial.canonical_id(question_low_id) = question_editorial.canonical_id(question_high_id)) THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'duplicate_distinct_conflicts_with_group';
  END IF;
END;
$$;

CREATE FUNCTION challenge_admin.logical_date_at(at_time timestamptz) RETURNS date
LANGUAGE sql IMMUTABLE STRICT SET search_path = pg_catalog, pg_temp AS $$
  SELECT (at_time AT TIME ZONE 'America/Sao_Paulo')::date;
$$;

CREATE OR REPLACE FUNCTION challenge_admin.logical_date() RETURNS date
LANGUAGE sql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
  SELECT challenge_admin.logical_date_at(clock_timestamp());
$$;

CREATE OR REPLACE FUNCTION challenge_admin.has_conflicting_use(
  root text, challenge uuid, scheduled_date date, include_drafts boolean, today date
) RETURNS boolean LANGUAGE sql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (
    SELECT 1 FROM question_catalog.questions q
    JOIN challenge_admin.daily_challenge_items i ON i.question_id = q.id
    JOIN challenge_admin.daily_challenges d ON d.id = i.challenge_id
    WHERE (q.id = root OR q.canonical_question_id = root) AND d.id <> challenge
      -- Subtract individually from the PostgreSQL date epoch before widening.
      AND abs((d.challenge_date - DATE '2000-01-01')::bigint - (scheduled_date - DATE '2000-01-01')::bigint) < 100
      AND (d.status = 'published' OR (include_drafts AND d.status = 'draft')
        OR (d.published_at IS NOT NULL AND d.challenge_date <= today))
  );
$$;

CREATE OR REPLACE FUNCTION challenge_admin.withdraw_version_challenges(target uuid, at_time timestamptz, reason text)
RETURNS void LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  PERFORM question_editorial.lock_writes();
  UPDATE challenge_admin.daily_challenges d SET status = 'withdrawn',
    withdrawn_at = at_time, withdrawal_reason = reason
    WHERE d.status = 'published' AND EXISTS (
      SELECT 1 FROM challenge_admin.daily_challenge_items i WHERE i.challenge_id = d.id AND i.version_id = target
    );
END;
$$;

REVOKE ALL ON ALL FUNCTIONS IN SCHEMA challenge_admin, question_editorial FROM PUBLIC, anon, authenticated, service_role;
