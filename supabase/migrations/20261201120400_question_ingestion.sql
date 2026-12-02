-- The dedicated login can insert complete drafts only through this entry point.
SET LOCAL ROLE ensinamath_owner;

GRANT USAGE ON SCHEMA question_editorial TO ensinamath_ingest;
GRANT USAGE ON SCHEMA question_catalog, question_editorial, question_grading TO ensinamath_ingest_exec;
GRANT SELECT (id, ingest_key), INSERT (id, ingest_key)
  ON question_catalog.questions TO ensinamath_ingest_exec;
GRANT SELECT (id, question_id, version_no, difficulty, statement, content_format, supporting_text_id,
    status, math_reviewer_ref, math_reviewed_at, math_review_evidence, primary_subtopic_id),
  INSERT (id, question_id, version_no, difficulty, subject, subtopic, statement, content_format, supporting_text_id,
    status, math_reviewer_ref, math_reviewed_at, math_review_evidence, primary_subtopic_id)
  ON question_catalog.question_versions TO ensinamath_ingest_exec;
GRANT SELECT (version_id, id, position, content), INSERT (version_id, id, position, content)
  ON question_catalog.question_alternatives TO ensinamath_ingest_exec;
GRANT SELECT (version_id, correct_alternative_id, solution), INSERT (version_id, correct_alternative_id, solution)
  ON question_grading.question_answers TO ensinamath_ingest_exec;
GRANT SELECT (version_id, kind, author, source_name, institution, exam_name, exam_year, phase, original_reference,
    official_url, document_reference, document_pages, document_sha256, permission_evidence,
    provenance_reviewer_ref, provenance_reviewed_at),
  INSERT (version_id, kind, author, source_name, institution, exam_name, exam_year, phase, original_reference,
    official_url, document_reference, document_pages, document_sha256, import_batch_ref, permission_status,
    permission_evidence, provenance_reviewer_ref, provenance_reviewed_at)
  ON question_editorial.question_sources TO ensinamath_ingest_exec;
GRANT SELECT (id, content, content_format, source_label, source_url, permission_status, permission_evidence,
    provenance_reviewer_ref, provenance_reviewed_at, withdrawn_at),
  INSERT (id, content, content_format, source_label, source_url, permission_status, permission_evidence,
    provenance_reviewer_ref, provenance_reviewed_at)
  ON question_editorial.supporting_texts TO ensinamath_ingest_exec;
GRANT SELECT (id, visibility, storage_kind, object_key, mime_type, width, height, sha256, source_label, source_url,
    permission_status, permission_evidence, provenance_reviewer_ref, provenance_reviewed_at, withdrawn_at),
  INSERT (id, visibility, storage_kind, object_key, mime_type, width, height, sha256, source_label, source_url,
    permission_status, permission_evidence, provenance_reviewer_ref, provenance_reviewed_at)
  ON question_editorial.content_assets TO ensinamath_ingest_exec;
GRANT SELECT (version_id, subtopic_id, position), INSERT (version_id, subtopic_id, position)
  ON question_editorial.question_version_secondary_topics TO ensinamath_ingest_exec;
GRANT SELECT (id, label, deactivated_at) ON question_catalog.subjects TO ensinamath_ingest_exec;
GRANT SELECT (id, subject_id, label, deactivated_at) ON question_catalog.subtopics TO ensinamath_ingest_exec;
GRANT EXECUTE ON FUNCTION question_editorial.lock_writes(), question_editorial.validate_content(jsonb, boolean),
  question_editorial.verified_permission(text, text, text, timestamptz), question_editorial.require_active_subtopic(text)
  TO ensinamath_ingest_exec;

GRANT CREATE ON SCHEMA question_editorial TO ensinamath_ingest_exec;
SET LOCAL ROLE ensinamath_ingest_exec;

ALTER DEFAULT PRIVILEGES REVOKE EXECUTE ON ROUTINES FROM PUBLIC;
ALTER DEFAULT PRIVILEGES REVOKE USAGE ON TYPES FROM PUBLIC;

CREATE FUNCTION question_editorial.import_draft(package jsonb, batch_id text)
RETURNS TABLE(result text, question_id text, version_id uuid)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  identity_keys constant text[] := ARRAY['documentId', 'edition', 'reference'];
  review_keys constant text[] := ARRAY['evidence', 'reviewer', 'reviewedAt'];
  uuid_pattern constant text := '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$';
  sha_pattern constant text := '^[0-9a-f]{64}$';
  url_pattern constant text := '^https?://[^/?#@\\[:space:]]+([/#][^?\\[:space:]]*)?$';
  alternative_id_content constant text := U&'[^\0009-\000D\0020\0085\00A0\1680\2000-\200A\2028\2029\202F\205F\3000\FEFF]';
  source jsonb := package -> 'source';
  math_review jsonb := package -> 'mathReview';
  support jsonb := package -> 'support';
  assets jsonb := package -> 'assets';
  alternatives jsonb := package -> 'alternatives';
  topics jsonb := package -> 'secondarySubtopicIds';
  primary_topic text := package ->> 'primarySubtopicId';
  bodies jsonb[] := ARRAY[package -> 'statement', package -> 'solution'];
  target_key text;
  target_version uuid;
  existing_question text;
  subject_label text;
  topic_label text;
  document_ref text;
  document_hash bytea;
  source_pages integer[];
  item jsonb;
  block jsonb;
  body jsonb;
  field text;
  asset_id uuid;
  declared_assets uuid[] := '{}';
  referenced_assets uuid[] := '{}';
  support_id uuid;
  positions integer;
BEGIN
  IF jsonb_typeof(package) IS DISTINCT FROM 'object'
    OR (package - (identity_keys || ARRAY['version', 'documentSha256', 'pages', 'difficulty', 'primarySubtopicId',
      'secondarySubtopicIds', 'statement', 'alternatives', 'correctAlternativeId', 'solution', 'source', 'mathReview',
      'support', 'assets'])) <> '{}'
    OR package -> 'version' IS DISTINCT FROM '1'::jsonb
    OR (batch_id COLLATE "C" ~ '^[a-z0-9][a-z0-9_-]{0,63}$') IS NOT TRUE
    OR (package ->> 'difficulty' IN ('easy', 'medium', 'hard')) IS NOT TRUE
    OR jsonb_typeof(package -> 'primarySubtopicId') IS DISTINCT FROM 'string'
    OR jsonb_typeof(topics) IS DISTINCT FROM 'array'
    OR jsonb_typeof(alternatives) IS DISTINCT FROM 'array'
    OR jsonb_typeof(package -> 'correctAlternativeId') IS DISTINCT FROM 'string'
    OR jsonb_typeof(assets) IS DISTINCT FROM 'array'
    OR jsonb_typeof(source) IS DISTINCT FROM 'object'
    OR jsonb_typeof(math_review) IS DISTINCT FROM 'object'
    OR (support IS NOT NULL AND jsonb_typeof(support) <> 'object') THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'import_invalid_package';
  END IF;

  FOREACH field IN ARRAY identity_keys LOOP
    IF jsonb_typeof(package -> field) IS DISTINCT FROM 'string'
      OR NOT (package ->> field ~ '[^[:space:]]' AND package ->> field !~ '^[[:space:]]|[[:space:]]$|[[:cntrl:]]'
        AND octet_length(package ->> field) <= 256) THEN
      RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'import_invalid_package';
    END IF;
  END LOOP;
  IF package ? 'documentSha256' THEN
    IF jsonb_typeof(package -> 'documentSha256') <> 'string'
      OR package ->> 'documentSha256' COLLATE "C" !~ sha_pattern THEN
      RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'import_invalid_package';
    END IF;
    document_hash := decode(package ->> 'documentSha256', 'hex');
  END IF;
  IF package ? 'pages' THEN
    IF jsonb_typeof(package -> 'pages') <> 'array' OR package -> 'pages' = '[]' THEN
      RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'import_invalid_package';
    END IF;
    IF EXISTS (SELECT FROM jsonb_array_elements(package -> 'pages') AS p(value)
      WHERE jsonb_typeof(p.value) <> 'number' OR p.value::text !~ '^[1-9][0-9]*$') THEN
      RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'import_invalid_package';
    END IF;
    source_pages := ARRAY(SELECT p.value::text::integer FROM jsonb_array_elements(package -> 'pages') AS p(value));
    IF source_pages IS DISTINCT FROM ARRAY(SELECT DISTINCT p FROM unnest(source_pages) AS p ORDER BY p) THEN
      RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'import_invalid_package';
    END IF;
  END IF;

  IF jsonb_array_length(topics) > 3 OR jsonb_array_length(alternatives) NOT BETWEEN 2 AND 5
    OR EXISTS (SELECT FROM jsonb_array_elements(topics) AS t(id) WHERE jsonb_typeof(t.id) <> 'string')
    OR source - (review_keys || ARRAY['kind', 'author', 'sourceName', 'institution', 'examName', 'examYear',
      'phase', 'originalReference', 'officialUrl']) <> '{}'
    OR (source ->> 'kind' IN ('authorial', 'external')) IS NOT TRUE
    OR (source ->> 'kind' = 'authorial' AND (NOT source ? 'author'
      OR source ?| ARRAY['institution', 'examName', 'examYear', 'phase', 'originalReference', 'officialUrl']))
    OR (source ->> 'kind' = 'external' AND (NOT source ? 'originalReference'
      OR NOT source ?| ARRAY['author', 'institution']))
    OR (source ? 'examYear' AND (jsonb_typeof(source -> 'examYear') <> 'number' OR source ->> 'examYear' !~ '^[1-9][0-9]{0,3}$'))
    OR (source ? 'officialUrl' AND source ->> 'officialUrl' !~ url_pattern)
    OR math_review - review_keys <> '{}' THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'import_invalid_package';
  END IF;
  FOREACH field IN ARRAY ARRAY['author', 'sourceName', 'institution', 'examName', 'phase', 'originalReference', 'officialUrl'] LOOP
    IF source ? field AND (jsonb_typeof(source -> field) <> 'string' OR source ->> field !~ '[^[:space:]]') THEN
      RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'import_invalid_package';
    END IF;
  END LOOP;

  FOR item IN SELECT value FROM jsonb_array_elements(assets || jsonb_build_array(source, math_review)
    || CASE WHEN support IS NULL THEN '[]'::jsonb ELSE jsonb_build_array(support) END) LOOP
    IF NOT (item ?& review_keys) OR jsonb_typeof(item -> 'evidence') <> 'string'
      OR jsonb_typeof(item -> 'reviewer') <> 'string' OR jsonb_typeof(item -> 'reviewedAt') <> 'string'
      OR item ->> 'reviewedAt' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}([.][0-9]{1,6})?Z$'
      OR NOT question_editorial.verified_permission('permitted', item ->> 'evidence', item ->> 'reviewer',
        (item ->> 'reviewedAt')::timestamptz) THEN
      RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'import_invalid_package';
    END IF;
  END LOOP;

  FOR item IN SELECT value FROM jsonb_array_elements(alternatives) LOOP
    IF jsonb_typeof(item) <> 'object' OR item - ARRAY['id', 'content'] <> '{}'
      OR jsonb_typeof(item -> 'id') IS DISTINCT FROM 'string'
      OR (item ->> 'id') COLLATE "C" !~ alternative_id_content
      OR octet_length(item ->> 'id') > 256 THEN
      RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'import_invalid_package';
    END IF;
    bodies := array_append(bodies, item -> 'content');
  END LOOP;

  IF support IS NOT NULL THEN
    IF support - (review_keys || ARRAY['id', 'content', 'sourceLabel', 'sourceUrl']) <> '{}'
      OR jsonb_typeof(support -> 'id') IS DISTINCT FROM 'string' OR support ->> 'id' COLLATE "C" !~ uuid_pattern
      OR jsonb_typeof(support -> 'sourceLabel') IS DISTINCT FROM 'string' OR support ->> 'sourceLabel' !~ '[^[:space:]]'
      OR (support ? 'sourceUrl' AND (jsonb_typeof(support -> 'sourceUrl') <> 'string' OR support ->> 'sourceUrl' !~ url_pattern)) THEN
      RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'import_invalid_package';
    END IF;
    support_id := (support ->> 'id')::uuid;
    bodies := array_append(bodies, support -> 'content');
  END IF;

  FOR item IN SELECT value FROM jsonb_array_elements(assets) LOOP
    IF jsonb_typeof(item) <> 'object' OR item - (review_keys || ARRAY['id', 'visibility', 'objectKey', 'mimeType',
        'width', 'height', 'sha256', 'sourceLabel', 'sourceUrl']) <> '{}'
      OR jsonb_typeof(item -> 'id') IS DISTINCT FROM 'string' OR item ->> 'id' COLLATE "C" !~ uuid_pattern
      OR (item ->> 'visibility' IN ('presentation', 'solution_only')) IS NOT TRUE
      OR (item ->> 'objectKey' = 'assets/' || (item ->> 'id') || CASE item ->> 'mimeType'
        WHEN 'image/png' THEN '.png' WHEN 'image/jpeg' THEN '.jpg' WHEN 'image/webp' THEN '.webp' END) IS NOT TRUE
      OR jsonb_typeof(item -> 'width') IS DISTINCT FROM 'number' OR item ->> 'width' !~ '^[1-9][0-9]*$'
      OR jsonb_typeof(item -> 'height') IS DISTINCT FROM 'number' OR item ->> 'height' !~ '^[1-9][0-9]*$'
      OR jsonb_typeof(item -> 'sha256') IS DISTINCT FROM 'string' OR item ->> 'sha256' COLLATE "C" !~ sha_pattern
      OR jsonb_typeof(item -> 'sourceLabel') IS DISTINCT FROM 'string' OR item ->> 'sourceLabel' !~ '[^[:space:]]'
      OR (item ? 'sourceUrl' AND (jsonb_typeof(item -> 'sourceUrl') <> 'string' OR item ->> 'sourceUrl' !~ url_pattern)) THEN
      RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'import_invalid_package';
    END IF;
    asset_id := (item ->> 'id')::uuid;
    IF asset_id = ANY(declared_assets) THEN
      RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'import_invalid_package';
    END IF;
    declared_assets := array_append(declared_assets, asset_id);
  END LOOP;

  FOREACH body IN ARRAY bodies LOOP
    IF jsonb_typeof(body) IS DISTINCT FROM 'array' OR body = '[]' THEN
      RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'content_blocks_invalid';
    END IF;
    FOR block IN SELECT value FROM jsonb_array_elements(body) LOOP
      IF jsonb_typeof(block) <> 'object' OR (block - CASE block ->> 'kind'
        WHEN 'text' THEN ARRAY['kind', 'text'] WHEN 'math' THEN ARRAY['kind', 'latex']
        WHEN 'table' THEN ARRAY['kind', 'headers', 'rows'] WHEN 'image' THEN ARRAY['kind', 'assetId', 'alt', 'caption']
        ELSE ARRAY[]::text[] END) <> '{}' THEN
        RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'content_block_invalid';
      END IF;
      IF block ->> 'kind' = 'image' THEN
        IF (block ->> 'assetId' COLLATE "C" ~ uuid_pattern) IS NOT TRUE
          OR (block ->> 'alt' ~ '[^[:space:]]') IS NOT TRUE THEN
          RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'content_block_invalid';
        END IF;
        referenced_assets := array_append(referenced_assets, (block ->> 'assetId')::uuid);
      END IF;
    END LOOP;
  END LOOP;
  IF NOT (declared_assets @> referenced_assets AND referenced_assets @> declared_assets) THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'import_invalid_package';
  END IF;

  document_ref := jsonb_build_array(package ->> 'documentId', package ->> 'edition', package ->> 'reference')::text;
  target_key := 'ingest-v1:' || encode(sha256(convert_to(concat_ws(E'\n', package ->> 'documentId',
    package ->> 'edition', package ->> 'reference'), 'UTF8')), 'hex');

  -- Acquire the lock before reading any row that can change the replay decision.
  PERFORM question_editorial.lock_writes();
  SELECT q.id INTO existing_question FROM question_catalog.questions q WHERE q.ingest_key = target_key;
  IF existing_question IS NOT NULL THEN
    SELECT v.id INTO target_version FROM question_catalog.question_versions v
    WHERE v.question_id = existing_question AND v.version_no = 1 AND v.content_format = 1
      AND v.difficulty = package ->> 'difficulty' AND v.primary_subtopic_id = primary_topic
      AND v.statement = package -> 'statement' AND v.supporting_text_id IS NOT DISTINCT FROM support_id
      AND ROW(v.math_review_evidence, v.math_reviewer_ref, v.math_reviewed_at) IS NOT DISTINCT FROM
        ROW(math_review ->> 'evidence', math_review ->> 'reviewer', (math_review ->> 'reviewedAt')::timestamptz);
    IF target_version IS NULL OR NOT EXISTS (
      SELECT FROM question_editorial.question_sources s WHERE s.version_id = target_version
        AND ROW(s.kind, s.author, s.source_name, s.institution, s.exam_name, s.exam_year, s.phase, s.original_reference,
          s.official_url, s.document_reference, s.document_pages, s.document_sha256,
          s.permission_evidence, s.provenance_reviewer_ref, s.provenance_reviewed_at) IS NOT DISTINCT FROM
        ROW(source ->> 'kind', source ->> 'author', source ->> 'sourceName', source ->> 'institution', source ->> 'examName',
          (source ->> 'examYear')::integer, source ->> 'phase', source ->> 'originalReference', source ->> 'officialUrl',
          document_ref, source_pages, document_hash, source ->> 'evidence', source ->> 'reviewer',
          (source ->> 'reviewedAt')::timestamptz)
    ) OR NOT EXISTS (SELECT FROM question_grading.question_answers a WHERE a.version_id = target_version
        AND a.correct_alternative_id = package ->> 'correctAlternativeId' AND a.solution = package -> 'solution')
      OR (SELECT jsonb_agg(jsonb_build_object('id', a.id, 'content', a.content) ORDER BY a.position)
        FROM question_catalog.question_alternatives a WHERE a.version_id = target_version) IS DISTINCT FROM alternatives
      OR (SELECT max(a.position) FROM question_catalog.question_alternatives a WHERE a.version_id = target_version)
        IS DISTINCT FROM jsonb_array_length(alternatives)
      OR (SELECT coalesce(jsonb_agg(t.subtopic_id ORDER BY t.position), '[]')
        FROM question_editorial.question_version_secondary_topics t WHERE t.version_id = target_version) IS DISTINCT FROM topics
      OR (SELECT coalesce(max(t.position), 0) FROM question_editorial.question_version_secondary_topics t
        WHERE t.version_id = target_version) IS DISTINCT FROM jsonb_array_length(topics) THEN
      RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'import_conflict';
    END IF;
  END IF;

  FOR item IN SELECT value FROM jsonb_array_elements(assets) LOOP
    asset_id := (item ->> 'id')::uuid;
    IF EXISTS (SELECT FROM question_editorial.content_assets a WHERE a.id = asset_id) THEN
      IF NOT EXISTS (SELECT FROM question_editorial.content_assets a WHERE a.id = asset_id
        AND (existing_question IS NOT NULL OR a.withdrawn_at IS NULL)
        AND ROW(a.visibility, a.storage_kind, a.object_key, a.mime_type, a.width, a.height, a.sha256, a.source_label,
          a.source_url, a.permission_status, a.permission_evidence, a.provenance_reviewer_ref, a.provenance_reviewed_at)
        IS NOT DISTINCT FROM ROW(item ->> 'visibility', 'local'::text, item ->> 'objectKey', item ->> 'mimeType',
          (item ->> 'width')::integer, (item ->> 'height')::integer, decode(item ->> 'sha256', 'hex'), item ->> 'sourceLabel',
          item ->> 'sourceUrl', 'permitted'::text, item ->> 'evidence', item ->> 'reviewer', (item ->> 'reviewedAt')::timestamptz)) THEN
        RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'import_conflict';
      END IF;
    ELSIF existing_question IS NOT NULL THEN
      RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'import_conflict';
    ELSE
      INSERT INTO question_editorial.content_assets
        (id, visibility, storage_kind, object_key, mime_type, width, height, sha256, source_label, source_url,
          permission_status, permission_evidence, provenance_reviewer_ref, provenance_reviewed_at)
      VALUES (asset_id, item ->> 'visibility', 'local', item ->> 'objectKey', item ->> 'mimeType',
        (item ->> 'width')::integer, (item ->> 'height')::integer, decode(item ->> 'sha256', 'hex'), item ->> 'sourceLabel',
        item ->> 'sourceUrl', 'permitted', item ->> 'evidence', item ->> 'reviewer', (item ->> 'reviewedAt')::timestamptz);
    END IF;
  END LOOP;

  IF support_id IS NOT NULL THEN
    IF EXISTS (SELECT FROM question_editorial.supporting_texts s WHERE s.id = support_id) THEN
      IF NOT EXISTS (SELECT FROM question_editorial.supporting_texts s WHERE s.id = support_id
        AND (existing_question IS NOT NULL OR s.withdrawn_at IS NULL) AND s.content_format = 1
        AND ROW(s.content, s.source_label, s.source_url, s.permission_status, s.permission_evidence,
          s.provenance_reviewer_ref, s.provenance_reviewed_at) IS NOT DISTINCT FROM
        ROW(support -> 'content', support ->> 'sourceLabel', support ->> 'sourceUrl', 'permitted'::text,
          support ->> 'evidence', support ->> 'reviewer', (support ->> 'reviewedAt')::timestamptz)) THEN
        RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'import_conflict';
      END IF;
    ELSIF existing_question IS NOT NULL THEN
      RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'import_conflict';
    ELSE
      INSERT INTO question_editorial.supporting_texts
        (id, content, content_format, source_label, source_url, permission_status, permission_evidence,
          provenance_reviewer_ref, provenance_reviewed_at)
      VALUES (support_id, support -> 'content', 1, support ->> 'sourceLabel', support ->> 'sourceUrl', 'permitted',
        support ->> 'evidence', support ->> 'reviewer', (support ->> 'reviewedAt')::timestamptz);
    END IF;
  END IF;

  IF existing_question IS NOT NULL THEN
    RETURN QUERY SELECT 'reused'::text, existing_question, target_version;
    RETURN;
  END IF;

  SELECT s.label, t.label INTO subject_label, topic_label
  FROM question_catalog.subtopics t JOIN question_catalog.subjects s ON s.id = t.subject_id
  WHERE t.id = primary_topic;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'import_invalid_package';
  END IF;

  target_version := gen_random_uuid();
  INSERT INTO question_catalog.questions (id, ingest_key) VALUES (target_key, target_key);
  INSERT INTO question_catalog.question_versions
    (id, question_id, version_no, difficulty, subject, subtopic, statement, content_format, supporting_text_id,
      status, math_reviewer_ref, math_reviewed_at, math_review_evidence, primary_subtopic_id)
  VALUES (target_version, target_key, 1, package ->> 'difficulty', subject_label, topic_label, package -> 'statement',
    1, support_id, 'draft', math_review ->> 'reviewer', (math_review ->> 'reviewedAt')::timestamptz,
    math_review ->> 'evidence', primary_topic);
  INSERT INTO question_catalog.question_alternatives (version_id, id, position, content)
  SELECT target_version, a.value ->> 'id', a.position::smallint, a.value -> 'content'
  FROM jsonb_array_elements(alternatives) WITH ORDINALITY AS a(value, position);
  INSERT INTO question_grading.question_answers (version_id, correct_alternative_id, solution)
  VALUES (target_version, package ->> 'correctAlternativeId', package -> 'solution');
  INSERT INTO question_editorial.question_version_secondary_topics (version_id, subtopic_id, position)
  SELECT target_version, t.id, t.position::smallint FROM jsonb_array_elements_text(topics) WITH ORDINALITY AS t(id, position);
  INSERT INTO question_editorial.question_sources
    (version_id, kind, author, source_name, institution, exam_name, exam_year, phase, original_reference, official_url,
      document_reference, document_pages, document_sha256, import_batch_ref, permission_status, permission_evidence,
      provenance_reviewer_ref, provenance_reviewed_at)
  VALUES (target_version, source ->> 'kind', source ->> 'author', source ->> 'sourceName', source ->> 'institution',
    source ->> 'examName', (source ->> 'examYear')::integer, source ->> 'phase', source ->> 'originalReference',
    source ->> 'officialUrl', document_ref, source_pages, document_hash, batch_id, 'permitted', source ->> 'evidence',
    source ->> 'reviewer', (source ->> 'reviewedAt')::timestamptz);

  -- Existing validators check structure and asset eligibility; all child writes are still in this transaction.
  FOR positions IN 1..cardinality(bodies) LOOP
    PERFORM question_editorial.validate_content(bodies[positions], positions = 2);
  END LOOP;
  RETURN QUERY SELECT 'inserted'::text, target_key, target_version;
EXCEPTION WHEN data_exception THEN
  RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'import_invalid_package';
END;
$$;

REVOKE ALL ON FUNCTION question_editorial.import_draft(jsonb, text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION question_editorial.import_draft(jsonb, text) TO ensinamath_ingest;

SET LOCAL ROLE ensinamath_owner;
REVOKE CREATE ON SCHEMA question_editorial FROM ensinamath_ingest_exec;
RESET ROLE;
