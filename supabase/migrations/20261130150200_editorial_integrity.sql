-- The statement trigger acquires this lock before any row trigger runs.
CREATE FUNCTION question_editorial.lock_writes() RETURNS void
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF current_setting('transaction_isolation') <> 'read committed' THEN
    RAISE EXCEPTION USING ERRCODE = '0A000', MESSAGE = 'editorial_requires_read_committed';
  END IF;
  PERFORM pg_advisory_xact_lock(194831772, 43);
END;
$$;

CREATE FUNCTION question_editorial.guard_write() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF TG_OP = 'TRUNCATE' THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'editorial_truncate_forbidden';
  END IF;
  PERFORM question_editorial.lock_writes();
  RETURN NULL;
END;
$$;

CREATE FUNCTION question_editorial.verified_permission(
  permission text, evidence text, reviewer text, reviewed_at timestamptz
) RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce(permission = 'permitted' AND evidence ~ '[^[:space:]]'
    AND reviewer ~ '[^[:space:]]' AND reviewed_at IS NOT NULL, false);
$$;

CREATE FUNCTION question_editorial.canonical_id(question text) RETURNS text
LANGUAGE sql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce(canonical_question_id, id) FROM question_catalog.questions WHERE id = question;
$$;

CREATE FUNCTION question_editorial.has_pending_duplicate(root text) RETURNS boolean
LANGUAGE sql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (
    SELECT 1 FROM question_editorial.question_duplicate_candidates
    WHERE status = 'pending' AND root IN (
      question_editorial.canonical_id(question_low_id), question_editorial.canonical_id(question_high_id)
    )
  );
$$;

CREATE FUNCTION question_editorial.validate_content(body jsonb, in_solution boolean) RETURNS void
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  block jsonb;
  asset uuid;
BEGIN
  IF jsonb_typeof(body) IS DISTINCT FROM 'array' OR body = '[]' THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'content_blocks_invalid';
  END IF;

  FOR block IN SELECT value FROM jsonb_array_elements(body) LOOP
    IF (CASE block ->> 'kind'
      WHEN 'text' THEN jsonb_typeof(block -> 'text') = 'string' AND block ->> 'text' ~ '[^[:space:]]'
      WHEN 'math' THEN jsonb_typeof(block -> 'latex') = 'string' AND block ->> 'latex' ~ '[^[:space:]]'
      WHEN 'table' THEN jsonb_typeof(block -> 'headers') = 'array' AND jsonb_typeof(block -> 'rows') = 'array'
      WHEN 'image' THEN jsonb_typeof(block -> 'alt') = 'string'
        AND (NOT block ? 'caption' OR jsonb_typeof(block -> 'caption') = 'string')
      ELSE false
    END) IS NOT TRUE OR (block ? 'assetId' AND block ->> 'kind' <> 'image') THEN
      RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'content_block_invalid';
    END IF;

    IF block ->> 'kind' = 'image' THEN
      IF (jsonb_typeof(block -> 'assetId') = 'string'
        AND block ->> 'assetId' ~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
        AND NOT block ? 'src') IS NOT TRUE THEN
        RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'content_asset_reference_invalid';
      END IF;
      asset := (block ->> 'assetId')::uuid;
      IF NOT EXISTS (
        SELECT 1 FROM question_editorial.content_assets a
        WHERE a.id = asset AND a.withdrawn_at IS NULL AND (in_solution OR a.visibility = 'presentation')
          AND question_editorial.verified_permission(
            a.permission_status, a.permission_evidence, a.provenance_reviewer_ref, a.provenance_reviewed_at)
      ) THEN
        RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'content_asset_ineligible';
      END IF;
    END IF;
  END LOOP;
END;
$$;

CREATE FUNCTION question_editorial.validate_version(version question_catalog.question_versions) RETURNS void
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  alternative record;
  alternative_count integer;
  last_position integer;
  solution jsonb;
  support jsonb;
BEGIN
  PERFORM question_editorial.validate_content(version.statement, false);
  SELECT count(*), max(position) INTO alternative_count, last_position
    FROM question_catalog.question_alternatives WHERE version_id = version.id;
  IF alternative_count NOT BETWEEN 2 AND 5 THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'approval_alternative_count';
  END IF;
  IF last_position <> alternative_count THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'approval_alternative_positions';
  END IF;
  FOR alternative IN SELECT content FROM question_catalog.question_alternatives WHERE version_id = version.id LOOP
    PERFORM question_editorial.validate_content(alternative.content, false);
  END LOOP;

  SELECT a.solution INTO solution FROM question_grading.question_answers a
  WHERE a.version_id = version.id;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'approval_answer_missing';
  END IF;
  PERFORM question_editorial.validate_content(solution, true);

  IF NOT EXISTS (
    SELECT 1 FROM question_editorial.question_sources s WHERE s.version_id = version.id
      AND question_editorial.verified_permission(
        s.permission_status, s.permission_evidence, s.provenance_reviewer_ref, s.provenance_reviewed_at)
  ) THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'approval_source_unverified';
  END IF;

  IF version.supporting_text_id IS NOT NULL THEN
    SELECT s.content INTO support FROM question_editorial.supporting_texts s
      WHERE s.id = version.supporting_text_id AND s.withdrawn_at IS NULL
        AND question_editorial.verified_permission(
          s.permission_status, s.permission_evidence, s.provenance_reviewer_ref, s.provenance_reviewed_at);
    IF NOT FOUND THEN
      RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'approval_support_ineligible';
    END IF;
    PERFORM question_editorial.validate_content(support, false);
  END IF;

  IF question_editorial.has_pending_duplicate(question_editorial.canonical_id(version.question_id)) THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'editorial_duplicate_pending';
  END IF;
END;
$$;

CREATE FUNCTION question_editorial.guard_version() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'draft' THEN
      RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'version_starts_as_draft';
    END IF;
  ELSIF TG_OP = 'DELETE' THEN
    IF OLD.status <> 'draft' THEN
      RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'version_frozen';
    END IF;
    RETURN NULL;
  ELSE
    IF ROW(OLD.id, OLD.question_id, OLD.version_no, OLD.created_at)
      IS DISTINCT FROM ROW(NEW.id, NEW.question_id, NEW.version_no, NEW.created_at) THEN
      RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'version_identity_frozen';
    END IF;
    IF OLD.status <> 'draft' OR NEW.status = 'withdrawn' THEN
      IF OLD.status = 'withdrawn' OR NEW.status <> 'withdrawn'
        OR (to_jsonb(OLD) - ARRAY['status', 'withdrawn_at', 'withdrawal_reason'])
          IS DISTINCT FROM (to_jsonb(NEW) - ARRAY['status', 'withdrawn_at', 'withdrawal_reason']) THEN
        RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'version_frozen';
      END IF;
      PERFORM challenge_admin.withdraw_version_challenges(NEW.id, NEW.withdrawn_at, NEW.withdrawal_reason);
    ELSIF NEW.status = 'approved' THEN
      PERFORM question_editorial.validate_version(NEW);
    END IF;
  END IF;

  IF NEW.status <> 'withdrawn' AND (NEW.withdrawn_at IS NOT NULL OR NEW.withdrawal_reason IS NOT NULL) THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'version_withdrawal_metadata';
  END IF;
  RETURN NULL;
END;
$$;

CREATE FUNCTION question_editorial.guard_version_child() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  previous_version uuid;
  next_version uuid;
BEGIN
  IF TG_OP <> 'INSERT' THEN previous_version := OLD.version_id; END IF;
  IF TG_OP <> 'DELETE' THEN next_version := NEW.version_id; END IF;

  IF TG_RELID = 'question_editorial.question_sources'::regclass AND TG_OP = 'UPDATE' THEN
    IF OLD.permission_status = 'permitted' AND NEW.permission_status = 'denied' THEN
      IF (to_jsonb(OLD) - 'permission_status') IS DISTINCT FROM (to_jsonb(NEW) - 'permission_status')
        OR NOT EXISTS (SELECT 1 FROM question_catalog.question_versions
          WHERE id = previous_version AND status = 'withdrawn') THEN
        RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'source_revocation_requires_withdrawal';
      END IF;
      RETURN NULL;
    END IF;
  END IF;
  IF EXISTS (
    SELECT 1 FROM question_catalog.question_versions
    WHERE id IN (previous_version, next_version) AND status <> 'draft'
  ) THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'version_child_frozen';
  END IF;
  RETURN NULL;
END;
$$;

CREATE FUNCTION question_editorial.body_references_asset(body jsonb, asset uuid) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (SELECT 1 FROM jsonb_array_elements(body) AS block
    WHERE block ->> 'kind' = 'image' AND lower(block ->> 'assetId') = asset::text);
$$;

CREATE FUNCTION question_editorial.guard_shared_content() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.withdrawn_at IS NOT NULL THEN
      RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'shared_content_starts_available';
    END IF;
  ELSE
    IF OLD.withdrawn_at IS NOT NULL OR question_editorial.verified_permission(
      OLD.permission_status, OLD.permission_evidence, OLD.provenance_reviewer_ref, OLD.provenance_reviewed_at
    ) THEN
      IF TG_OP = 'DELETE' OR OLD.withdrawn_at IS NOT NULL OR NEW.withdrawn_at IS NULL
        OR (to_jsonb(OLD) - ARRAY['withdrawn_at', 'withdrawal_reason'])
          IS DISTINCT FROM (to_jsonb(NEW) - ARRAY['withdrawn_at', 'withdrawal_reason']) THEN
        RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'shared_content_frozen';
      END IF;
    END IF;

    IF TG_OP = 'UPDATE' AND NEW.withdrawn_at IS NOT NULL THEN
      IF (to_jsonb(OLD) - ARRAY['withdrawn_at', 'withdrawal_reason'])
        IS DISTINCT FROM (to_jsonb(NEW) - ARRAY['withdrawn_at', 'withdrawal_reason']) THEN
        RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'shared_content_frozen';
      END IF;
      IF TG_RELID = 'question_editorial.supporting_texts'::regclass THEN
        UPDATE question_catalog.question_versions SET status = 'withdrawn',
          withdrawn_at = NEW.withdrawn_at, withdrawal_reason = NEW.withdrawal_reason
        WHERE supporting_text_id = NEW.id AND status <> 'withdrawn';
      ELSE
        UPDATE question_catalog.question_versions v SET status = 'withdrawn',
          withdrawn_at = NEW.withdrawn_at, withdrawal_reason = NEW.withdrawal_reason
        WHERE v.status <> 'withdrawn' AND (
          question_editorial.body_references_asset(v.statement, NEW.id)
          OR EXISTS (SELECT 1 FROM question_catalog.question_alternatives a WHERE a.version_id = v.id
            AND question_editorial.body_references_asset(a.content, NEW.id))
          OR EXISTS (SELECT 1 FROM question_grading.question_answers a WHERE a.version_id = v.id
            AND question_editorial.body_references_asset(a.solution, NEW.id))
          OR EXISTS (SELECT 1 FROM question_editorial.supporting_texts s WHERE s.id = v.supporting_text_id
            AND question_editorial.body_references_asset(s.content, NEW.id))
        );
      END IF;
    END IF;
  END IF;
  RETURN NULL;
END;
$$;

CREATE FUNCTION question_editorial.approve_version(target uuid) RETURNS void
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  PERFORM question_editorial.lock_writes();
  UPDATE question_catalog.question_versions SET status = 'approved' WHERE id = target AND status = 'draft';
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'approval_requires_draft';
  END IF;
END;
$$;

CREATE FUNCTION question_editorial.withdraw_version(target uuid, reason text) RETURNS void
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  PERFORM question_editorial.lock_writes();
  UPDATE question_catalog.question_versions SET status = 'withdrawn',
    withdrawn_at = clock_timestamp(), withdrawal_reason = reason WHERE id = target AND status <> 'withdrawn';
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'version_not_withdrawable';
  END IF;
END;
$$;

CREATE FUNCTION question_editorial.revoke_source(target_version uuid, reason text) RETURNS void
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  PERFORM question_editorial.lock_writes();
  IF (reason ~ '[^[:space:]]') IS NOT TRUE THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'source_revocation_requires_reason';
  END IF;
  IF EXISTS (SELECT 1 FROM question_catalog.question_versions WHERE id = target_version AND status <> 'withdrawn') THEN
    PERFORM question_editorial.withdraw_version(target_version, reason);
  END IF;
  UPDATE question_editorial.question_sources SET permission_status = 'denied'
    WHERE version_id = target_version AND permission_status = 'permitted';
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'source_not_revocable';
  END IF;
END;
$$;

CREATE FUNCTION question_editorial.withdraw_support(target uuid, reason text) RETURNS void
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  PERFORM question_editorial.lock_writes();
  UPDATE question_editorial.supporting_texts SET withdrawn_at = clock_timestamp(), withdrawal_reason = reason
    WHERE id = target AND withdrawn_at IS NULL;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'support_not_withdrawable';
  END IF;
END;
$$;

CREATE FUNCTION question_editorial.withdraw_asset(target uuid, reason text) RETURNS void
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  PERFORM question_editorial.lock_writes();
  UPDATE question_editorial.content_assets SET withdrawn_at = clock_timestamp(), withdrawal_reason = reason
    WHERE id = target AND withdrawn_at IS NULL;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'asset_not_withdrawable';
  END IF;
END;
$$;

REVOKE ALL ON ALL FUNCTIONS IN SCHEMA question_editorial FROM PUBLIC, anon, authenticated, service_role;
