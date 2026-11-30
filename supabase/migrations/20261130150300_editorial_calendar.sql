CREATE FUNCTION challenge_admin.logical_date() RETURNS date
LANGUAGE sql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
  SELECT (clock_timestamp() AT TIME ZONE 'America/Sao_Paulo')::date;
$$;

CREATE FUNCTION challenge_admin.has_conflicting_use(
  root text, challenge uuid, scheduled_date date, include_drafts boolean, today date
) RETURNS boolean LANGUAGE sql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (
    SELECT 1 FROM question_catalog.questions q
    JOIN challenge_admin.daily_challenge_items i ON i.question_id = q.id
    JOIN challenge_admin.daily_challenges d ON d.id = i.challenge_id
    WHERE (q.id = root OR q.canonical_question_id = root) AND d.id <> challenge
      AND d.challenge_date BETWEEN scheduled_date - 99 AND scheduled_date + 99
      AND (d.status = 'published' OR (include_drafts AND d.status = 'draft')
        OR (d.published_at IS NOT NULL AND d.challenge_date <= today))
  );
$$;

CREATE FUNCTION challenge_admin.validate_item(
  item challenge_admin.daily_challenge_items, scheduled_date date
) RETURNS void LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  version question_catalog.question_versions%ROWTYPE;
BEGIN
  SELECT * INTO version FROM question_catalog.question_versions WHERE id = item.version_id;
  IF NOT FOUND OR version.status <> 'approved' THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'schedule_requires_approved_version';
  END IF;
  IF question_editorial.canonical_id(item.question_id) IS DISTINCT FROM item.question_id THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'schedule_requires_canonical_root';
  END IF;
  PERFORM question_editorial.validate_version(version);
  IF challenge_admin.has_conflicting_use(
    item.question_id, item.challenge_id, scheduled_date, true, challenge_admin.logical_date()
  ) THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'schedule_repeats_canonical_question';
  END IF;
END;
$$;

CREATE FUNCTION challenge_admin.guard_item() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  previous_challenge uuid;
  next_challenge uuid;
BEGIN
  IF TG_OP <> 'INSERT' THEN previous_challenge := OLD.challenge_id; END IF;
  IF TG_OP <> 'DELETE' THEN next_challenge := NEW.challenge_id; END IF;

  IF EXISTS (SELECT 1 FROM challenge_admin.daily_challenges
    WHERE id IN (previous_challenge, next_challenge) AND status <> 'draft') THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'challenge_items_frozen';
  END IF;
  IF TG_OP <> 'DELETE' THEN
    PERFORM challenge_admin.validate_item(NEW, d.challenge_date)
    FROM challenge_admin.daily_challenges d WHERE d.id = next_challenge;
  END IF;
  RETURN NULL;
END;
$$;

CREATE FUNCTION challenge_admin.guard_challenge() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  item challenge_admin.daily_challenge_items%ROWTYPE;
  item_count integer;
  canonical_count integer;
BEGIN
  IF TG_OP <> 'DELETE' AND NOT isfinite(NEW.challenge_date) THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'challenge_date_must_be_finite';
  END IF;
  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'draft' THEN
      RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'challenge_starts_as_draft';
    END IF;
  ELSIF TG_OP = 'DELETE' THEN
    IF OLD.status <> 'draft' THEN
      RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'challenge_frozen';
    END IF;
    RETURN NULL;
  ELSE
    IF ROW(OLD.id, OLD.created_at) IS DISTINCT FROM ROW(NEW.id, NEW.created_at) THEN
      RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'challenge_identity_frozen';
    END IF;
    IF OLD.status <> 'draft' OR NEW.status = 'withdrawn' THEN
      IF OLD.status = 'withdrawn' OR NEW.status <> 'withdrawn'
        OR (to_jsonb(OLD) - ARRAY['status', 'withdrawn_at', 'withdrawal_reason'])
          IS DISTINCT FROM (to_jsonb(NEW) - ARRAY['status', 'withdrawn_at', 'withdrawal_reason']) THEN
        RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'challenge_frozen';
      END IF;
    ELSE
      IF NEW.status = 'published' THEN
        SELECT count(*), count(DISTINCT question_editorial.canonical_id(question_id))
          INTO item_count, canonical_count FROM challenge_admin.daily_challenge_items WHERE challenge_id = NEW.id;
        IF item_count <> 3 THEN
          RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'publication_item_count';
        END IF;
        IF canonical_count <> 3 THEN
          RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'publication_duplicate_identity';
        END IF;
      END IF;
      IF NEW.status = 'published' OR NEW.challenge_date <> OLD.challenge_date THEN
        FOR item IN SELECT * FROM challenge_admin.daily_challenge_items WHERE challenge_id = NEW.id LOOP
          PERFORM challenge_admin.validate_item(item, NEW.challenge_date);
        END LOOP;
      END IF;
    END IF;
  END IF;

  IF (NEW.status = 'draft' AND NEW.published_at IS NOT NULL)
    OR (NEW.status <> 'withdrawn' AND (NEW.withdrawn_at IS NOT NULL OR NEW.withdrawal_reason IS NOT NULL)) THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'challenge_state_metadata';
  END IF;
  RETURN NULL;
END;
$$;

CREATE FUNCTION challenge_admin.publish_challenge(target uuid) RETURNS void
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  PERFORM question_editorial.lock_writes();
  UPDATE challenge_admin.daily_challenges SET status = 'published', published_at = clock_timestamp()
    WHERE id = target AND status = 'draft';
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'publication_requires_draft';
  END IF;
END;
$$;

CREATE FUNCTION challenge_admin.withdraw_challenge(target uuid, reason text) RETURNS void
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  PERFORM question_editorial.lock_writes();
  UPDATE challenge_admin.daily_challenges SET status = 'withdrawn',
    withdrawn_at = clock_timestamp(), withdrawal_reason = reason WHERE id = target AND status <> 'withdrawn';
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'challenge_not_withdrawable';
  END IF;
END;
$$;

CREATE FUNCTION challenge_admin.withdraw_version_challenges(target uuid, at_time timestamptz, reason text)
RETURNS void LANGUAGE sql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
  UPDATE challenge_admin.daily_challenges d SET status = 'withdrawn',
    withdrawn_at = at_time, withdrawal_reason = reason
    WHERE d.status = 'published' AND EXISTS (
      SELECT 1 FROM challenge_admin.daily_challenge_items i WHERE i.challenge_id = d.id AND i.version_id = target
    );
$$;

CREATE FUNCTION question_editorial.guard_duplicate_candidate() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'duplicate_candidate_preserved';
  END IF;
  IF TG_OP = 'UPDATE' AND (
    OLD.status <> 'pending' OR ROW(OLD.question_low_id, OLD.question_high_id, OLD.created_at)
      IS DISTINCT FROM ROW(NEW.question_low_id, NEW.question_high_id, NEW.created_at)
  ) THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'duplicate_candidate_frozen';
  END IF;
  RETURN NULL;
END;
$$;

CREATE FUNCTION question_editorial.check_duplicate_confirmation() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF question_editorial.canonical_id(NEW.question_low_id)
    IS DISTINCT FROM question_editorial.canonical_id(NEW.question_high_id) THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'duplicate_confirmation_requires_merge';
  END IF;
  RETURN NULL;
END;
$$;

CREATE FUNCTION question_editorial.guard_question_identity() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF TG_OP = 'INSERT' AND NEW.canonical_question_id IS NOT NULL THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'question_starts_as_root';
  ELSIF TG_OP = 'UPDATE' AND OLD.id IS DISTINCT FROM NEW.id THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'question_identity_frozen';
  ELSIF TG_OP = 'DELETE' AND OLD.canonical_question_id IS NOT NULL THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'canonical_member_preserved';
  END IF;
  RETURN NULL;
END;
$$;

CREATE FUNCTION question_editorial.guard_canonical_merge() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  moved text[];
  source_root text;
  target_root text;
  source_count integer;
  target_count integer;
  affected uuid[];
  today date;
BEGIN
  SELECT array_agg(previous.id), min(coalesce(previous.canonical_question_id, previous.id)),
    min(next.canonical_question_id), count(DISTINCT coalesce(previous.canonical_question_id, previous.id)),
    count(DISTINCT next.canonical_question_id)
    INTO moved, source_root, target_root, source_count, target_count
  FROM previous_questions previous JOIN next_questions next USING (id)
  WHERE previous.canonical_question_id IS DISTINCT FROM next.canonical_question_id;
  IF moved IS NULL THEN RETURN NULL; END IF;

  IF source_count <> 1 OR target_count <> 1 OR NOT source_root = ANY(moved)
    OR source_root = target_root
    OR EXISTS (SELECT 1 FROM question_catalog.questions WHERE id = ANY(moved)
      AND canonical_question_id IS DISTINCT FROM target_root)
    OR EXISTS (SELECT 1 FROM question_catalog.questions WHERE canonical_question_id = source_root)
    OR NOT EXISTS (SELECT 1 FROM question_catalog.questions WHERE id = target_root AND canonical_question_id IS NULL)
  THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'canonical_merge_requires_whole_groups';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM question_editorial.question_duplicate_candidates c WHERE c.status = 'same' AND (
      (c.question_low_id = ANY(moved) AND NOT c.question_high_id = ANY(moved)
        AND question_editorial.canonical_id(c.question_high_id) = target_root)
      OR (c.question_high_id = ANY(moved) AND NOT c.question_low_id = ANY(moved)
        AND question_editorial.canonical_id(c.question_low_id) = target_root)
    )
  ) THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'canonical_merge_requires_review';
  END IF;

  IF EXISTS (SELECT 1 FROM question_catalog.question_versions WHERE question_id = ANY(moved) AND status = 'approved')
    AND NOT EXISTS (SELECT 1 FROM question_catalog.question_versions WHERE question_id = target_root AND status = 'approved')
  THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'canonical_root_requires_approved_version';
  END IF;

  today := challenge_admin.logical_date();
  SELECT array_agg(d.id) INTO affected
  FROM challenge_admin.daily_challenges d
  WHERE d.status = 'published' AND d.challenge_date >= today AND EXISTS (
    SELECT 1 FROM challenge_admin.daily_challenge_items i
    WHERE i.challenge_id = d.id AND question_editorial.canonical_id(i.question_id) = target_root
      AND (i.question_id <> target_root OR question_editorial.has_pending_duplicate(target_root)
        OR challenge_admin.has_conflicting_use(target_root, d.id, d.challenge_date, false, today))
  );
  UPDATE challenge_admin.daily_challenges SET status = 'withdrawn',
    withdrawn_at = clock_timestamp(), withdrawal_reason = 'Consolidação canônica'
    WHERE id = ANY(affected);
  RETURN NULL;
END;
$$;

CREATE FUNCTION question_editorial.consolidate_questions(
  low_id text, high_id text, chosen_root text, reviewer text
) RETURNS void LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  low_root text;
  high_root text;
  other_root text;
BEGIN
  PERFORM question_editorial.lock_writes();
  low_root := question_editorial.canonical_id(low_id);
  high_root := question_editorial.canonical_id(high_id);
  IF low_root IS NULL OR high_root IS NULL OR chosen_root IS NULL OR chosen_root NOT IN (low_root, high_root) THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'consolidation_invalid_root';
  END IF;

  UPDATE question_editorial.question_duplicate_candidates SET status = 'same',
    reviewer_ref = reviewer, reviewed_at = clock_timestamp()
    WHERE question_low_id = low_id AND question_high_id = high_id AND status = 'pending';
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'consolidation_requires_pending_candidate';
  END IF;
  IF low_root <> high_root THEN
    other_root := CASE WHEN low_root = chosen_root THEN high_root ELSE low_root END;
    UPDATE question_catalog.questions SET canonical_question_id = chosen_root
      WHERE id = other_root OR canonical_question_id = other_root;
  END IF;
END;
$$;

CREATE TRIGGER zz_version_guard AFTER INSERT OR UPDATE OR DELETE ON question_catalog.question_versions
FOR EACH ROW EXECUTE FUNCTION question_editorial.guard_version();

CREATE TRIGGER zz_alternative_guard AFTER INSERT OR UPDATE OR DELETE ON question_catalog.question_alternatives
FOR EACH ROW EXECUTE FUNCTION question_editorial.guard_version_child();
CREATE TRIGGER zz_answer_guard AFTER INSERT OR UPDATE OR DELETE ON question_grading.question_answers
FOR EACH ROW EXECUTE FUNCTION question_editorial.guard_version_child();
CREATE TRIGGER zz_source_guard AFTER INSERT OR UPDATE OR DELETE ON question_editorial.question_sources
FOR EACH ROW EXECUTE FUNCTION question_editorial.guard_version_child();

CREATE TRIGGER zz_support_guard AFTER INSERT OR UPDATE OR DELETE ON question_editorial.supporting_texts
FOR EACH ROW EXECUTE FUNCTION question_editorial.guard_shared_content();
CREATE TRIGGER zz_asset_guard AFTER INSERT OR UPDATE OR DELETE ON question_editorial.content_assets
FOR EACH ROW EXECUTE FUNCTION question_editorial.guard_shared_content();

CREATE TRIGGER zz_question_identity_guard AFTER INSERT OR UPDATE OR DELETE ON question_catalog.questions
FOR EACH ROW EXECUTE FUNCTION question_editorial.guard_question_identity();
CREATE TRIGGER zz_canonical_merge_guard AFTER UPDATE ON question_catalog.questions
REFERENCING OLD TABLE AS previous_questions NEW TABLE AS next_questions
FOR EACH STATEMENT EXECUTE FUNCTION question_editorial.guard_canonical_merge();
CREATE TRIGGER zz_candidate_guard AFTER INSERT OR UPDATE OR DELETE ON question_editorial.question_duplicate_candidates
FOR EACH ROW EXECUTE FUNCTION question_editorial.guard_duplicate_candidate();
CREATE CONSTRAINT TRIGGER duplicate_confirmation AFTER INSERT OR UPDATE ON question_editorial.question_duplicate_candidates
DEFERRABLE INITIALLY DEFERRED FOR EACH ROW WHEN (NEW.status = 'same')
EXECUTE FUNCTION question_editorial.check_duplicate_confirmation();

CREATE TRIGGER zz_challenge_guard AFTER INSERT OR UPDATE OR DELETE ON challenge_admin.daily_challenges
FOR EACH ROW EXECUTE FUNCTION challenge_admin.guard_challenge();
CREATE TRIGGER zz_item_guard AFTER INSERT OR UPDATE OR DELETE ON challenge_admin.daily_challenge_items
FOR EACH ROW EXECUTE FUNCTION challenge_admin.guard_item();

DO $$
DECLARE
  relation regclass;
BEGIN
  FOREACH relation IN ARRAY ARRAY[
    'question_catalog.questions', 'question_catalog.question_versions', 'question_catalog.question_alternatives',
    'question_grading.question_answers', 'question_editorial.question_sources', 'question_editorial.supporting_texts',
    'question_editorial.content_assets', 'question_editorial.question_duplicate_candidates',
    'challenge_admin.daily_challenges', 'challenge_admin.daily_challenge_items'
  ]::regclass[] LOOP
    EXECUTE format('CREATE TRIGGER editorial_write_gate BEFORE INSERT OR UPDATE OR DELETE OR TRUNCATE ON %s
      FOR EACH STATEMENT EXECUTE FUNCTION question_editorial.guard_write()', relation);
  END LOOP;
END;
$$;

REVOKE ALL ON ALL FUNCTIONS IN SCHEMA challenge_admin, question_editorial FROM PUBLIC, anon, authenticated, service_role;
