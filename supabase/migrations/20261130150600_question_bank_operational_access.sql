-- Applied by the restricted migrator inside the CLI migration transaction.
SET LOCAL ROLE ensinamath_owner;

GRANT USAGE ON SCHEMA question_catalog, question_editorial, question_grading, challenge_admin
  TO ensinamath_editor, ensinamath_editor_exec;
GRANT SELECT ON question_catalog.questions, question_catalog.question_versions, question_catalog.question_alternatives,
  question_editorial.question_sources, question_editorial.supporting_texts, question_editorial.content_assets,
  question_editorial.question_duplicate_candidates, question_grading.question_answers,
  challenge_admin.daily_challenges, challenge_admin.daily_challenge_items TO ensinamath_editor;

-- validate_item reads the whole version row for validate_version.
GRANT SELECT ON question_catalog.question_versions TO ensinamath_editor_exec;
GRANT SELECT (id, canonical_question_id), UPDATE (canonical_question_id)
  ON question_catalog.questions TO ensinamath_editor_exec;
GRANT SELECT (version_id, position, content)
  ON question_catalog.question_alternatives TO ensinamath_editor_exec;
GRANT SELECT (version_id, solution)
  ON question_grading.question_answers TO ensinamath_editor_exec;
GRANT SELECT (version_id, permission_status, permission_evidence, provenance_reviewer_ref, provenance_reviewed_at),
  UPDATE (permission_status) ON question_editorial.question_sources TO ensinamath_editor_exec;
GRANT SELECT (id, content, permission_status, permission_evidence, provenance_reviewer_ref, provenance_reviewed_at, withdrawn_at),
  UPDATE (withdrawn_at, withdrawal_reason) ON question_editorial.supporting_texts TO ensinamath_editor_exec;
GRANT SELECT (id, visibility, permission_status, permission_evidence, provenance_reviewer_ref, provenance_reviewed_at, withdrawn_at),
  UPDATE (withdrawn_at, withdrawal_reason) ON question_editorial.content_assets TO ensinamath_editor_exec;
GRANT SELECT (question_low_id, question_high_id, status), UPDATE (status, reviewer_ref, reviewed_at)
  ON question_editorial.question_duplicate_candidates TO ensinamath_editor_exec;
GRANT SELECT (id, challenge_date, status, published_at), UPDATE (status, published_at, withdrawn_at, withdrawal_reason)
  ON challenge_admin.daily_challenges TO ensinamath_editor_exec;
GRANT SELECT ON challenge_admin.daily_challenge_items TO ensinamath_editor_exec;
GRANT UPDATE (status, withdrawn_at, withdrawal_reason)
  ON question_catalog.question_versions TO ensinamath_editor_exec;

GRANT EXECUTE ON FUNCTION question_editorial.lock_writes(), question_editorial.canonical_id(text),
  question_editorial.has_pending_duplicate(text),
  question_editorial.verified_permission(text, text, text, timestamptz),
  question_editorial.validate_content(jsonb, boolean),
  question_editorial.validate_version(question_catalog.question_versions),
  question_editorial.body_references_asset(jsonb, uuid),
  challenge_admin.validate_item(challenge_admin.daily_challenge_items, date),
  challenge_admin.logical_date(), challenge_admin.logical_date_at(timestamptz),
  challenge_admin.has_conflicting_use(text, uuid, date, boolean, date),
  challenge_admin.withdraw_version_challenges(uuid, timestamptz, text)
  TO ensinamath_editor_exec;

-- This trigger may run at COMMIT under the editor login. It only needs SELECT
-- already granted to the editor, so it can stay SECURITY INVOKER.
CREATE OR REPLACE FUNCTION question_editorial.check_duplicate_confirmation() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF (SELECT coalesce(q.canonical_question_id, q.id) FROM question_catalog.questions q WHERE q.id = NEW.question_low_id)
    IS DISTINCT FROM
     (SELECT coalesce(q.canonical_question_id, q.id) FROM question_catalog.questions q WHERE q.id = NEW.question_high_id)
  THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'duplicate_confirmation_requires_merge';
  END IF;
  RETURN NULL;
END;
$$;

-- The owner role cannot SET ROLE to the executor. Recreate these entry points
-- under the executor directly, with the same signatures and bodies.
DROP FUNCTION
  question_editorial.approve_version(uuid),
  question_editorial.consolidate_questions(text, text, text, text),
  question_editorial.withdraw_version(uuid, text),
  question_editorial.withdraw_support(uuid, text),
  question_editorial.withdraw_asset(uuid, text),
  question_editorial.revoke_source(uuid, text),
  challenge_admin.publish_challenge(uuid),
  challenge_admin.withdraw_challenge(uuid, text);

GRANT CREATE ON SCHEMA question_editorial, challenge_admin TO ensinamath_editor_exec;
SET LOCAL ROLE ensinamath_editor_exec;

CREATE FUNCTION question_editorial.approve_version(target uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  PERFORM question_editorial.lock_writes();
  UPDATE question_catalog.question_versions SET status = 'approved' WHERE id = target AND status = 'draft';
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'approval_requires_draft';
  END IF;
END;
$$;

CREATE FUNCTION question_editorial.consolidate_questions(
  low_id text, high_id text, chosen_root text, reviewer text
) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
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

CREATE FUNCTION question_editorial.withdraw_version(target uuid, reason text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  PERFORM question_editorial.lock_writes();
  UPDATE question_catalog.question_versions SET status = 'withdrawn',
    withdrawn_at = clock_timestamp(), withdrawal_reason = reason WHERE id = target AND status <> 'withdrawn';
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'version_not_withdrawable';
  END IF;
END;
$$;

CREATE FUNCTION question_editorial.withdraw_support(target uuid, reason text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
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
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  PERFORM question_editorial.lock_writes();
  UPDATE question_editorial.content_assets SET withdrawn_at = clock_timestamp(), withdrawal_reason = reason
    WHERE id = target AND withdrawn_at IS NULL;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'asset_not_withdrawable';
  END IF;
END;
$$;

CREATE FUNCTION question_editorial.revoke_source(target_version uuid, reason text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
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

CREATE FUNCTION challenge_admin.publish_challenge(target uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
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
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  PERFORM question_editorial.lock_writes();
  UPDATE challenge_admin.daily_challenges SET status = 'withdrawn',
    withdrawn_at = clock_timestamp(), withdrawal_reason = reason WHERE id = target AND status <> 'withdrawn';
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'challenge_not_withdrawable';
  END IF;
END;
$$;

REVOKE EXECUTE ON FUNCTION
  question_editorial.approve_version(uuid),
  question_editorial.consolidate_questions(text, text, text, text),
  question_editorial.withdraw_version(uuid, text),
  question_editorial.withdraw_support(uuid, text),
  question_editorial.withdraw_asset(uuid, text),
  question_editorial.revoke_source(uuid, text),
  challenge_admin.publish_challenge(uuid),
  challenge_admin.withdraw_challenge(uuid, text)
FROM PUBLIC, anon, authenticated, service_role, ensinamath_migrator, ensinamath_read, ensinamath_grading,
  ensinamath_read_exec, ensinamath_grading_exec;
GRANT EXECUTE ON FUNCTION
  question_editorial.approve_version(uuid),
  question_editorial.consolidate_questions(text, text, text, text),
  question_editorial.withdraw_version(uuid, text),
  question_editorial.withdraw_support(uuid, text),
  question_editorial.withdraw_asset(uuid, text),
  question_editorial.revoke_source(uuid, text),
  challenge_admin.publish_challenge(uuid),
  challenge_admin.withdraw_challenge(uuid, text)
TO ensinamath_editor, ensinamath_owner;

SET LOCAL ROLE ensinamath_owner;
REVOKE CREATE ON SCHEMA question_editorial, challenge_admin FROM ensinamath_editor_exec;

GRANT USAGE ON SCHEMA challenge_access TO ensinamath_read, ensinamath_grading,
  ensinamath_read_exec, ensinamath_grading_exec;
GRANT USAGE ON SCHEMA question_catalog, question_editorial, challenge_admin
  TO ensinamath_read_exec, ensinamath_grading_exec;
GRANT USAGE ON SCHEMA question_grading TO ensinamath_grading_exec;

GRANT SELECT (id, challenge_date, status) ON challenge_admin.daily_challenges
  TO ensinamath_read_exec, ensinamath_grading_exec;
GRANT SELECT (id, challenge_id, version_id, question_id, difficulty) ON challenge_admin.daily_challenge_items
  TO ensinamath_read_exec, ensinamath_grading_exec;
GRANT SELECT (id, canonical_question_id) ON question_catalog.questions
  TO ensinamath_read_exec, ensinamath_grading_exec;
GRANT SELECT (id, status, supporting_text_id) ON question_catalog.question_versions
  TO ensinamath_read_exec, ensinamath_grading_exec;
GRANT SELECT (statement, subject, subtopic) ON question_catalog.question_versions TO ensinamath_read_exec;
GRANT SELECT (version_id, id) ON question_catalog.question_alternatives
  TO ensinamath_read_exec, ensinamath_grading_exec;
GRANT SELECT (position, content) ON question_catalog.question_alternatives TO ensinamath_read_exec;
GRANT SELECT (question_low_id, question_high_id, status) ON question_editorial.question_duplicate_candidates
  TO ensinamath_read_exec, ensinamath_grading_exec;
GRANT SELECT (version_id, permission_status) ON question_editorial.question_sources
  TO ensinamath_read_exec, ensinamath_grading_exec;
GRANT SELECT (kind, author, source_name, institution, exam_name, exam_year, phase, original_reference, official_url)
  ON question_editorial.question_sources TO ensinamath_read_exec;
GRANT SELECT (id, withdrawn_at, permission_status) ON question_editorial.supporting_texts
  TO ensinamath_read_exec, ensinamath_grading_exec;
GRANT SELECT (content, source_label, source_url) ON question_editorial.supporting_texts TO ensinamath_read_exec;
GRANT SELECT (id, visibility, permission_status, withdrawn_at, mime_type, width, height, source_label, source_url)
  ON question_editorial.content_assets TO ensinamath_read_exec, ensinamath_grading_exec;
GRANT SELECT (version_id, correct_alternative_id, solution) ON question_grading.question_answers
  TO ensinamath_grading_exec;
GRANT EXECUTE ON FUNCTION challenge_admin.logical_date_at(timestamptz)
  TO ensinamath_read_exec, ensinamath_grading_exec;

-- Approval freezes verified dependencies. Later withdrawals cascade to versions
-- and the calendar. Pending duplications can be opened after publication.
CREATE FUNCTION challenge_access.eligible_items(official_date date)
RETURNS TABLE (challenge_id uuid, item_id uuid, version_id uuid, difficulty text)
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT d.id, i.id, i.version_id, i.difficulty
  FROM challenge_admin.daily_challenges d
  JOIN challenge_admin.daily_challenge_items i ON i.challenge_id = d.id
  JOIN question_catalog.question_versions v ON v.id = i.version_id
  JOIN question_catalog.questions q ON q.id = i.question_id
  JOIN question_editorial.question_sources s ON s.version_id = v.id
  LEFT JOIN question_editorial.supporting_texts t ON t.id = v.supporting_text_id
  WHERE d.challenge_date = official_date AND d.status = 'published'
    AND v.status = 'approved' AND q.canonical_question_id IS NULL
    AND s.permission_status = 'permitted'
    AND (v.supporting_text_id IS NULL OR (t.permission_status = 'permitted' AND t.withdrawn_at IS NULL))
    AND NOT EXISTS (
      SELECT 1
      FROM question_editorial.question_duplicate_candidates c
      JOIN question_catalog.questions member ON member.id IN (c.question_low_id, c.question_high_id)
      WHERE c.status = 'pending' AND coalesce(member.canonical_question_id, member.id) = q.id
    );
$$;

-- Only typed scalar values are copied. JSON objects hidden inside table cells
-- and extra keys on any block never pass through this projection.
CREATE FUNCTION challenge_access.project_content(body jsonb, allow_solution_assets boolean)
RETURNS jsonb LANGUAGE sql STABLE STRICT SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE WHEN count(*) = count(projected) THEN jsonb_agg(projected ORDER BY ordinal) END
  FROM jsonb_array_elements(body) WITH ORDINALITY AS entry(block, ordinal)
  CROSS JOIN LATERAL (
    SELECT CASE block ->> 'kind'
      WHEN 'text' THEN CASE WHEN jsonb_typeof(block -> 'text') = 'string'
        THEN jsonb_build_object('kind', 'text', 'text', block ->> 'text') END
      WHEN 'math' THEN CASE WHEN jsonb_typeof(block -> 'latex') = 'string'
        THEN jsonb_build_object('kind', 'math', 'latex', block ->> 'latex') END
      WHEN 'table' THEN CASE WHEN jsonb_typeof(block -> 'headers') = 'array'
        AND jsonb_typeof(block -> 'rows') = 'array'
        AND NOT jsonb_path_exists(block, 'strict $.headers[*] ? (@.type() != "string")', '{}', true)
        AND NOT jsonb_path_exists(block, 'strict $.rows[*] ? (@.type() != "array")', '{}', true)
        AND NOT jsonb_path_exists(block, 'strict $.rows[*][*] ? (@.type() != "string")', '{}', true)
        THEN jsonb_build_object(
          'kind', 'table',
          'headers', jsonb_path_query_array(block, 'strict $.headers[*] ? (@.type() == "string")'),
          'rows', (SELECT coalesce(jsonb_agg(
            jsonb_path_query_array(cells, 'strict $[*] ? (@.type() == "string")') ORDER BY position), '[]'::jsonb)
            FROM jsonb_array_elements(block -> 'rows') WITH ORDINALITY AS row(cells, position))
        ) END
      WHEN 'image' THEN (
        SELECT jsonb_strip_nulls(jsonb_build_object(
          'kind', 'image', 'assetId', a.id, 'alt', block ->> 'alt',
          'caption', CASE WHEN jsonb_typeof(block -> 'caption') = 'string' THEN block ->> 'caption' END,
          'resource', jsonb_build_object('mimeType', a.mime_type, 'width', a.width, 'height', a.height,
            'sourceLabel', a.source_label, 'sourceUrl', a.source_url)
        ))
        FROM question_editorial.content_assets a
        WHERE a.id = CASE WHEN block ->> 'assetId' ~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
          THEN (block ->> 'assetId')::uuid END
          AND jsonb_typeof(block -> 'alt') = 'string'
          AND a.permission_status = 'permitted' AND a.withdrawn_at IS NULL
          AND (a.visibility = 'presentation' OR allow_solution_assets)
      )
    END AS projected
  ) AS projection;
$$;

REVOKE EXECUTE ON FUNCTION challenge_access.eligible_items(date), challenge_access.project_content(jsonb, boolean)
  FROM PUBLIC, anon, authenticated, service_role, ensinamath_migrator, ensinamath_editor, ensinamath_editor_exec,
    ensinamath_read, ensinamath_grading;
GRANT EXECUTE ON FUNCTION challenge_access.eligible_items(date), challenge_access.project_content(jsonb, boolean)
  TO ensinamath_read_exec, ensinamath_grading_exec;

GRANT CREATE ON SCHEMA challenge_access TO ensinamath_read_exec, ensinamath_grading_exec;
SET LOCAL ROLE ensinamath_read_exec;

CREATE FUNCTION challenge_access.read_today() RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  official_date constant date := challenge_admin.logical_date_at(clock_timestamp());
  result jsonb;
BEGIN
  IF current_setting('transaction_isolation') <> 'read committed' THEN
    RAISE EXCEPTION USING ERRCODE = '0A000', MESSAGE = 'challenge_requires_read_committed';
  END IF;

  WITH projected AS (
    SELECT i.challenge_id, i.item_id, i.difficulty, v.subject, v.subtopic,
      challenge_access.project_content(v.statement, false) AS statement,
      t.id AS support_id, t.source_label AS support_label, t.source_url AS support_url,
      challenge_access.project_content(t.content, false) AS support_content,
      jsonb_strip_nulls(jsonb_build_object(
        'kind', s.kind, 'author', s.author, 'sourceName', s.source_name, 'institution', s.institution,
        'examName', s.exam_name, 'examYear', s.exam_year, 'phase', s.phase,
        'originalReference', s.original_reference, 'officialUrl', s.official_url
      )) AS attribution,
      alternatives.payload AS alternatives
    FROM challenge_access.eligible_items(official_date) i
    JOIN question_catalog.question_versions v ON v.id = i.version_id
    JOIN question_editorial.question_sources s ON s.version_id = v.id
    LEFT JOIN question_editorial.supporting_texts t ON t.id = v.supporting_text_id
    CROSS JOIN LATERAL (
      SELECT CASE WHEN count(*) BETWEEN 2 AND 5 AND count(*) = max(a.position)
        AND count(*) = count(p.content)
        THEN jsonb_agg(jsonb_build_object('id', a.id, 'content', p.content) ORDER BY a.position) END AS payload
      FROM question_catalog.question_alternatives a
      CROSS JOIN LATERAL (SELECT challenge_access.project_content(a.content, false) AS content) p
      WHERE a.version_id = v.id
    ) alternatives
  )
  SELECT jsonb_build_object('challengeId', challenge_id, 'date', to_char(official_date, 'YYYY-MM-DD'),
    'items', jsonb_agg(jsonb_build_object(
      'itemId', item_id, 'difficulty', difficulty, 'subject', subject, 'subtopic', subtopic,
      'statement', statement, 'attribution', attribution, 'alternatives', alternatives,
      'support', CASE WHEN support_id IS NOT NULL THEN jsonb_build_object(
        'id', support_id, 'content', support_content, 'sourceLabel', support_label, 'sourceUrl', support_url
      ) END
    ) ORDER BY CASE difficulty WHEN 'easy' THEN 1 WHEN 'medium' THEN 2 ELSE 3 END)
  ) INTO result
  FROM projected
  WHERE statement IS NOT NULL AND alternatives IS NOT NULL
    AND (support_id IS NULL OR support_content IS NOT NULL)
  GROUP BY challenge_id HAVING count(*) = 3;

  RETURN result;
END;
$$;

REVOKE EXECUTE ON FUNCTION challenge_access.read_today() FROM PUBLIC, anon, authenticated, service_role,
  ensinamath_migrator, ensinamath_editor, ensinamath_editor_exec, ensinamath_grading, ensinamath_grading_exec;
GRANT EXECUTE ON FUNCTION challenge_access.read_today() TO ensinamath_read;

SET LOCAL ROLE ensinamath_grading_exec;

CREATE FUNCTION challenge_access.grade_item(item_id uuid, alternative_id text) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  official_date constant date := challenge_admin.logical_date_at(clock_timestamp());
  result jsonb;
BEGIN
  IF current_setting('transaction_isolation') <> 'read committed' THEN
    RAISE EXCEPTION USING ERRCODE = '0A000', MESSAGE = 'challenge_requires_read_committed';
  END IF;

  SELECT jsonb_build_object('correct', a.id = answer.correct_alternative_id,
    'correctAlternativeId', answer.correct_alternative_id, 'solution', solution.content)
  INTO result
  FROM challenge_access.eligible_items(official_date) i
  JOIN question_catalog.question_alternatives a ON a.version_id = i.version_id AND a.id = $2
  JOIN question_grading.question_answers answer ON answer.version_id = i.version_id
  CROSS JOIN LATERAL (SELECT challenge_access.project_content(answer.solution, true) AS content) solution
  WHERE i.item_id = $1 AND solution.content IS NOT NULL;

  RETURN result;
END;
$$;

REVOKE EXECUTE ON FUNCTION challenge_access.grade_item(uuid, text) FROM PUBLIC, anon, authenticated, service_role,
  ensinamath_migrator, ensinamath_editor, ensinamath_editor_exec, ensinamath_read, ensinamath_read_exec;
GRANT EXECUTE ON FUNCTION challenge_access.grade_item(uuid, text) TO ensinamath_grading;

SET LOCAL ROLE ensinamath_owner;
REVOKE CREATE ON SCHEMA challenge_access FROM ensinamath_read_exec, ensinamath_grading_exec;
RESET ROLE;

