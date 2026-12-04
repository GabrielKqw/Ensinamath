SET LOCAL ROLE ensinamath_owner;

DO $rectification_default_acl$
BEGIN
  IF EXISTS (
    SELECT FROM pg_catalog.pg_default_acl d
    CROSS JOIN LATERAL pg_catalog.aclexplode(d.defaclacl) a
    WHERE d.defaclrole = current_user::regrole AND d.defaclobjtype IN ('f', 'r')
      AND d.defaclnamespace IN (0, 'question_editorial'::regnamespace)
      AND a.grantee <> d.defaclrole
  ) THEN
    RAISE EXCEPTION 'Unexpected default grants for item rectifications';
  END IF;
END;
$rectification_default_acl$;

CREATE TABLE question_editorial.item_rectification_batches (
  id uuid PRIMARY KEY,
  changes_sha256 bytea NOT NULL CHECK (octet_length(changes_sha256) = 32),
  evidence text NOT NULL CHECK (evidence ~ '[^[:space:]]'),
  actor name NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp() CHECK (isfinite(recorded_at))
);

CREATE TABLE question_editorial.item_classification_rectifications (
  item_id uuid NOT NULL REFERENCES challenge_admin.daily_challenge_items (id) ON DELETE RESTRICT,
  revision_no integer NOT NULL CHECK (revision_no > 0),
  effective_date date NOT NULL CHECK (isfinite(effective_date)),
  batch_id uuid NOT NULL REFERENCES question_editorial.item_rectification_batches (id) ON DELETE RESTRICT,
  primary_subtopic_id text REFERENCES question_catalog.subtopics (id) ON DELETE RESTRICT,
  secondary_subtopic_ids text[] NOT NULL CHECK (cardinality(secondary_subtopic_ids) <= 3),
  subject_id text REFERENCES question_catalog.subjects (id) ON DELETE RESTRICT,
  subject text,
  subtopic text,
  PRIMARY KEY (item_id, revision_no),
  UNIQUE (batch_id, item_id),
  CHECK (
    (primary_subtopic_id IS NULL AND cardinality(secondary_subtopic_ids) = 0
      AND subject_id IS NULL AND subject IS NULL AND subtopic IS NULL)
    OR (primary_subtopic_id IS NOT NULL AND subject_id IS NOT NULL AND subject IS NOT NULL AND subtopic IS NOT NULL
      AND array_position(secondary_subtopic_ids, NULL) IS NULL AND primary_subtopic_id <> ALL(secondary_subtopic_ids))
  )
);

CREATE TABLE question_editorial.item_solution_rectifications (
  item_id uuid NOT NULL REFERENCES challenge_admin.daily_challenge_items (id) ON DELETE RESTRICT,
  revision_no integer NOT NULL CHECK (revision_no > 0),
  effective_date date NOT NULL CHECK (isfinite(effective_date)),
  batch_id uuid NOT NULL REFERENCES question_editorial.item_rectification_batches (id) ON DELETE RESTRICT,
  solution jsonb CHECK (CASE WHEN solution IS NULL THEN true
    WHEN jsonb_typeof(solution) = 'array' THEN jsonb_array_length(solution) > 0 ELSE false END),
  PRIMARY KEY (item_id, revision_no),
  UNIQUE (batch_id, item_id)
);

CREATE FUNCTION question_editorial.guard_item_rectification_history() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'rectification_history_is_append_only';
END;
$$;

CREATE TRIGGER item_rectification_history_guard BEFORE UPDATE OR DELETE OR TRUNCATE
ON question_editorial.item_rectification_batches
FOR EACH STATEMENT EXECUTE FUNCTION question_editorial.guard_item_rectification_history();

CREATE TRIGGER item_rectification_history_guard BEFORE UPDATE OR DELETE OR TRUNCATE
ON question_editorial.item_classification_rectifications
FOR EACH STATEMENT EXECUTE FUNCTION question_editorial.guard_item_rectification_history();

CREATE TRIGGER item_rectification_history_guard BEFORE UPDATE OR DELETE OR TRUNCATE
ON question_editorial.item_solution_rectifications
FOR EACH STATEMENT EXECUTE FUNCTION question_editorial.guard_item_rectification_history();

-- The editor's login does not have access to the private official-date helper.
CREATE FUNCTION question_editorial.check_item_rectification_window() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF NEW.effective_date <= challenge_admin.logical_date_at(clock_timestamp()) THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'rectification_requires_future_official_date';
  END IF;
  RETURN NULL;
END;
$$;

CREATE CONSTRAINT TRIGGER item_rectification_cutoff AFTER INSERT ON question_editorial.item_classification_rectifications
DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION question_editorial.check_item_rectification_window();

CREATE CONSTRAINT TRIGGER item_rectification_cutoff AFTER INSERT ON question_editorial.item_solution_rectifications
DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION question_editorial.check_item_rectification_window();

CREATE FUNCTION question_editorial.apply_item_rectifications(batch_id uuid, changes jsonb, evidence text)
RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  saved_batch question_editorial.item_rectification_batches%ROWTYPE;
  digest bytea;
  change jsonb;
  kind text;
  fields text[];
  target_item uuid;
  target_version uuid;
  effective date;
  expected_revision integer;
  last_revision integer;
  primary_topic text;
  secondary_topics text[];
  target_subject text;
  subject_label text;
  subtopic_label text;
  solution_body jsonb;
  block_index integer;
BEGIN
  IF $1 IS NULL OR ($3 ~ '[^[:space:]]') IS NOT TRUE OR jsonb_typeof($2) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'rectification_invalid_batch';
  END IF;
  IF jsonb_array_length($2) NOT BETWEEN 1 AND 600 THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'rectification_invalid_batch';
  END IF;
  IF EXISTS (
    SELECT FROM jsonb_array_elements($2) AS entry(value)
    GROUP BY lower(entry.value ->> 'itemId'), entry.value ->> 'kind' HAVING count(*) > 1
  ) THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'rectification_repeats_item_and_kind';
  END IF;

  PERFORM question_editorial.lock_writes();
  digest := sha256(convert_to($2::text, 'UTF8'));
  SELECT b.* INTO saved_batch FROM question_editorial.item_rectification_batches b WHERE b.id = $1;
  IF FOUND THEN
    IF ROW(saved_batch.changes_sha256, saved_batch.evidence, saved_batch.actor)
      IS DISTINCT FROM ROW(digest, $3, session_user) THEN
      RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'rectification_batch_mismatch';
    END IF;
    RETURN true;
  END IF;

  INSERT INTO question_editorial.item_rectification_batches (id, changes_sha256, evidence, actor)
    VALUES ($1, digest, $3, session_user);

  FOR change IN SELECT value FROM jsonb_array_elements($2) LOOP
    IF jsonb_typeof(change) IS DISTINCT FROM 'object' THEN
      RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'rectification_invalid_change';
    END IF;
    kind := change ->> 'kind';
    fields := CASE kind
      WHEN 'classification' THEN ARRAY['primarySubtopicId', 'secondarySubtopicIds']
      WHEN 'solution' THEN ARRAY['blockIndex', 'text']
    END;
    fields := fields || ARRAY['itemId', 'kind', 'expectedRevision', 'effectiveDate'];
    IF kind IS NULL OR kind NOT IN ('classification', 'solution') OR NOT change ?& fields OR (change - fields) <> '{}'::jsonb
      OR (jsonb_typeof(change -> 'itemId') = 'string'
        AND change ->> 'itemId' ~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
        AND jsonb_typeof(change -> 'expectedRevision') = 'number'
        AND change ->> 'expectedRevision' ~ '^[0-9]{1,10}$'
        AND jsonb_typeof(change -> 'effectiveDate') = 'string'
        AND change ->> 'effectiveDate' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$') IS NOT TRUE THEN
      RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'rectification_invalid_change';
    END IF;

    target_item := (change ->> 'itemId')::uuid;
    effective := (change ->> 'effectiveDate')::date;
    expected_revision := (change ->> 'expectedRevision')::integer;
    IF effective <= challenge_admin.logical_date_at(clock_timestamp()) THEN
      RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'rectification_requires_future_official_date';
    END IF;

    SELECT i.version_id INTO target_version
    FROM challenge_admin.daily_challenge_items i
    JOIN challenge_admin.daily_challenges d ON d.id = i.challenge_id
    WHERE i.id = target_item AND d.status = 'published' AND d.challenge_date = effective;
    IF NOT FOUND OR challenge_admin.version_issue(target_version) IS NOT NULL THEN
      RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'rectification_requires_eligible_published_item';
    END IF;

    IF kind = 'classification' THEN
      SELECT r.revision_no INTO last_revision FROM question_editorial.item_classification_rectifications r
      WHERE r.item_id = target_item ORDER BY r.revision_no DESC LIMIT 1;
      IF expected_revision <> coalesce(last_revision, 0) THEN
        RAISE EXCEPTION USING ERRCODE = '40001', MESSAGE = 'rectification_revision_mismatch';
      END IF;

      IF jsonb_typeof(change -> 'primarySubtopicId') NOT IN ('string', 'null')
        OR jsonb_typeof(change -> 'secondarySubtopicIds') IS DISTINCT FROM 'array' THEN
        RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'rectification_invalid_classification';
      END IF;

      primary_topic := change ->> 'primarySubtopicId';
      IF jsonb_array_length(change -> 'secondarySubtopicIds') > 3
        OR EXISTS (SELECT FROM jsonb_array_elements(change -> 'secondarySubtopicIds') AS topic(value)
          WHERE jsonb_typeof(topic.value) <> 'string') THEN
        RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'rectification_invalid_classification';
      END IF;
      secondary_topics := ARRAY(SELECT value
        FROM jsonb_array_elements_text(change -> 'secondarySubtopicIds') WITH ORDINALITY AS entry(value, position)
        ORDER BY position);
      SELECT t.subject_id, s.label, t.label INTO target_subject, subject_label, subtopic_label
      FROM question_catalog.subtopics t JOIN question_catalog.subjects s ON s.id = t.subject_id
      WHERE t.id = primary_topic;
      IF (primary_topic IS NULL AND cardinality(secondary_topics) <> 0)
        OR (primary_topic IS NOT NULL AND NOT FOUND)
        OR primary_topic = ANY(secondary_topics)
        OR cardinality(secondary_topics) <>
          (SELECT count(*) FROM question_catalog.subtopics t WHERE t.id = ANY(secondary_topics)) THEN
        RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'rectification_invalid_classification';
      END IF;
      PERFORM question_editorial.require_active_subtopic(primary_topic);
      PERFORM question_editorial.require_active_subtopic(topic) FROM unnest(secondary_topics) AS topic;

      INSERT INTO question_editorial.item_classification_rectifications (
        item_id, revision_no, effective_date, batch_id, primary_subtopic_id,
        secondary_subtopic_ids, subject_id, subject, subtopic
      ) VALUES (
        target_item, expected_revision + 1, effective, $1, primary_topic,
        secondary_topics, target_subject, subject_label, subtopic_label
      );
    ELSE
      SELECT r.revision_no, r.solution INTO last_revision, solution_body FROM question_editorial.item_solution_rectifications r
      WHERE r.item_id = target_item ORDER BY r.revision_no DESC LIMIT 1;
      IF expected_revision <> coalesce(last_revision, 0) THEN
        RAISE EXCEPTION USING ERRCODE = '40001', MESSAGE = 'rectification_revision_mismatch';
      END IF;

      IF change -> 'blockIndex' = 'null'::jsonb AND change -> 'text' = 'null'::jsonb THEN
        solution_body := NULL;
      ELSE
        IF (jsonb_typeof(change -> 'blockIndex') = 'number' AND change ->> 'blockIndex' ~ '^[0-9]{1,10}$'
          AND jsonb_typeof(change -> 'text') = 'string' AND change ->> 'text' ~ '[^[:space:]]') IS NOT TRUE THEN
          RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'rectification_invalid_solution';
        END IF;
        block_index := (change ->> 'blockIndex')::integer;
        IF solution_body IS NULL THEN
          SELECT a.solution INTO solution_body FROM question_grading.question_answers a WHERE a.version_id = target_version;
        END IF;
        IF (solution_body -> block_index ->> 'kind') IS DISTINCT FROM 'text' THEN
          RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'rectification_requires_existing_text_block';
        END IF;
        solution_body := jsonb_set(solution_body, ARRAY[block_index::text, 'text'], change -> 'text', false);
        PERFORM question_editorial.validate_content(solution_body, true);
      END IF;
      INSERT INTO question_editorial.item_solution_rectifications (item_id, revision_no, effective_date, batch_id, solution)
        VALUES (target_item, expected_revision + 1, effective, $1, solution_body);
    END IF;
  END LOOP;
  RETURN true;
END;
$$;

REVOKE ALL ON question_editorial.item_rectification_batches,
  question_editorial.item_classification_rectifications, question_editorial.item_solution_rectifications
  FROM PUBLIC, anon, authenticated, service_role, ensinamath_editor, ensinamath_editor_exec, ensinamath_migrator,
    ensinamath_read, ensinamath_read_exec, ensinamath_grading, ensinamath_grading_exec, ensinamath_ingest,
    ensinamath_ingest_exec;
GRANT SELECT (item_id, revision_no, effective_date, subject_id, subject, subtopic)
  ON question_editorial.item_classification_rectifications TO ensinamath_read_exec;
GRANT SELECT (item_id, revision_no, effective_date, solution)
  ON question_editorial.item_solution_rectifications TO ensinamath_grading_exec;

REVOKE ALL ON FUNCTION question_editorial.guard_item_rectification_history(),
  question_editorial.check_item_rectification_window(), question_editorial.apply_item_rectifications(uuid, jsonb, text)
  FROM PUBLIC, anon, authenticated, service_role, ensinamath_editor, ensinamath_editor_exec, ensinamath_migrator,
    ensinamath_read, ensinamath_read_exec, ensinamath_grading, ensinamath_grading_exec, ensinamath_ingest,
    ensinamath_ingest_exec;
GRANT EXECUTE ON FUNCTION question_editorial.apply_item_rectifications(uuid, jsonb, text) TO ensinamath_editor;

RESET ROLE;
