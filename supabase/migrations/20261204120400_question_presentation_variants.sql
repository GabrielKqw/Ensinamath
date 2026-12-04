-- Keep public reading variants separate from the private grading projection.
SET LOCAL ROLE ensinamath_owner;

CREATE TABLE question_editorial.question_presentation_variants (
  item_id uuid NOT NULL REFERENCES challenge_admin.daily_challenge_items (id),
  version_id uuid NOT NULL REFERENCES question_catalog.question_versions (id),
  editorial_sha256 bytea NOT NULL CHECK (octet_length(editorial_sha256) = 32),
  manifest_sha256 bytea NOT NULL CHECK (octet_length(manifest_sha256) = 32),
  statement jsonb NOT NULL CHECK (jsonb_typeof(statement) = 'array' AND statement <> '[]'::jsonb),
  alternatives jsonb NOT NULL CHECK (jsonb_typeof(alternatives) = 'array' AND alternatives <> '[]'::jsonb),
  PRIMARY KEY (item_id, version_id, editorial_sha256)
);

REVOKE ALL ON question_editorial.question_presentation_variants
  FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT (item_id, version_id, editorial_sha256, statement, alternatives)
  ON question_editorial.question_presentation_variants TO ensinamath_read_exec;

CREATE FUNCTION question_editorial.question_presentation_preserves(original jsonb, presentation jsonb)
RETURNS boolean LANGUAGE sql IMMUTABLE STRICT SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE WHEN jsonb_typeof($2) = 'object'
    AND jsonb_typeof($2 -> 'statement') = 'array'
    AND jsonb_typeof($2 -> 'alternatives') = 'array' THEN
      $2 - ARRAY['statement', 'alternatives'] = '{}'::jsonb
      AND $2 -> 'statement' <> '[]'::jsonb
      AND jsonb_array_length($1 -> 'alternatives') = jsonb_array_length($2 -> 'alternatives')
      AND jsonb_path_query_array($1 -> 'statement', protected.path) = jsonb_path_query_array($2 -> 'statement', protected.path)
      AND NOT EXISTS (
        SELECT
        FROM jsonb_array_elements($1 -> 'alternatives') WITH ORDINALITY AS a(block, position)
        JOIN jsonb_array_elements($2 -> 'alternatives') WITH ORDINALITY AS b(block, position) USING (position)
        WHERE (CASE WHEN jsonb_typeof(b.block) = 'object' THEN
          b.block - ARRAY['id', 'content'] = '{}'::jsonb
          AND b.block -> 'id' = a.block -> 'id'
          AND jsonb_typeof(b.block -> 'content') = 'array' AND b.block -> 'content' <> '[]'::jsonb
          AND jsonb_path_query_array(a.block -> 'content', protected.path) =
              jsonb_path_query_array(b.block -> 'content', protected.path)
        END) IS NOT TRUE
      )
    ELSE false
  END
  FROM (VALUES ('$[*] ? (@.kind == "image" || @.kind == "table")'::jsonpath)) AS protected(path);
$$;

REVOKE ALL ON FUNCTION question_editorial.question_presentation_preserves(jsonb, jsonb)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION question_editorial.question_presentation_preserves(jsonb, jsonb) TO ensinamath_read_exec;

CREATE FUNCTION question_editorial.apply_question_presentation_variants(manifest bytea, entries jsonb)
RETURNS integer LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  entry jsonb;
  option_content jsonb;
  target_item uuid;
  target_version uuid;
  editorial_body jsonb;
  variant_body jsonb;
  editorial_hash bytea;
  entry_count integer;
  uuid_pattern constant text := '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$';
BEGIN
  IF $1 IS NULL OR octet_length($1) <> 32 OR jsonb_typeof($2) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'question_variant_invalid_manifest';
  END IF;
  entry_count := jsonb_array_length($2);
  IF entry_count NOT BETWEEN 1 AND 600 OR EXISTS (
    SELECT FROM jsonb_array_elements($2) AS rows(body)
    GROUP BY lower(body ->> 'itemId') HAVING count(*) > 1
  ) THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'question_variant_invalid_manifest';
  END IF;
  PERFORM question_editorial.lock_writes();
  IF (SELECT count(*) FROM question_editorial.question_presentation_variants
      WHERE manifest_sha256 = $1) NOT IN (0, entry_count) THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'question_variant_manifest_mismatch';
  END IF;

  FOR entry IN SELECT value FROM jsonb_array_elements($2) LOOP
    IF jsonb_typeof(entry) IS DISTINCT FROM 'object' THEN
      RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'question_variant_invalid_entry';
    END IF;
    IF entry - ARRAY['itemId', 'versionId', 'original', 'presentation'] <> '{}'::jsonb
      OR (entry ->> 'itemId' ~* uuid_pattern) IS NOT TRUE
      OR (entry ->> 'versionId' ~* uuid_pattern) IS NOT TRUE THEN
      RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'question_variant_invalid_entry';
    END IF;
    target_item := (entry ->> 'itemId')::uuid;
    target_version := (entry ->> 'versionId')::uuid;
    variant_body := entry -> 'presentation';
    SELECT jsonb_build_object('statement', v.statement, 'alternatives', (
      SELECT jsonb_agg(jsonb_build_object('id', a.id, 'content', a.content) ORDER BY a.position)
      FROM question_catalog.question_alternatives a WHERE a.version_id = v.id
    )) INTO editorial_body
    FROM challenge_admin.daily_challenge_items i
    JOIN challenge_admin.daily_challenges d ON d.id = i.challenge_id
    JOIN question_catalog.question_versions v ON v.id = i.version_id
    WHERE i.id = target_item AND v.id = target_version
      AND d.status = 'published' AND d.published_at IS NOT NULL AND v.status = 'approved';

    IF editorial_body IS NULL OR editorial_body IS DISTINCT FROM entry -> 'original' THEN
      RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'question_variant_editorial_base_mismatch';
    END IF;
    IF variant_body = editorial_body
      OR question_editorial.question_presentation_preserves(editorial_body, variant_body) IS NOT TRUE THEN
      RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'question_variant_protected_content';
    END IF;
    PERFORM question_editorial.validate_content(variant_body -> 'statement', false);
    FOR option_content IN SELECT value -> 'content' FROM jsonb_array_elements(variant_body -> 'alternatives') LOOP
      PERFORM question_editorial.validate_content(option_content, false);
    END LOOP;

    editorial_hash := sha256(convert_to(editorial_body::text, 'UTF8'));
    INSERT INTO question_editorial.question_presentation_variants
      (item_id, version_id, editorial_sha256, manifest_sha256, statement, alternatives)
    VALUES (target_item, target_version, editorial_hash, $1, variant_body -> 'statement', variant_body -> 'alternatives')
    ON CONFLICT (item_id, version_id, editorial_sha256) DO NOTHING;
    IF NOT FOUND AND NOT EXISTS (
      SELECT FROM question_editorial.question_presentation_variants p
      WHERE p.item_id = target_item AND p.version_id = target_version AND p.editorial_sha256 = editorial_hash
        AND p.manifest_sha256 = $1 AND p.statement = variant_body -> 'statement' AND p.alternatives = variant_body -> 'alternatives'
    ) THEN
      RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'question_variant_conflict';
    END IF;
  END LOOP;

  IF entry_count <> (SELECT count(*) FROM question_editorial.question_presentation_variants
      WHERE manifest_sha256 = $1) THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'question_variant_manifest_mismatch';
  END IF;
  RETURN entry_count;
END;
$$;

REVOKE ALL ON FUNCTION question_editorial.apply_question_presentation_variants(bytea, jsonb)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT CREATE ON SCHEMA challenge_access TO ensinamath_read_exec;
SET LOCAL ROLE ensinamath_read_exec;

CREATE OR REPLACE FUNCTION challenge_access.read_today() RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  official_date constant date := challenge_admin.logical_date_at(clock_timestamp());
  result jsonb;
BEGIN
  IF current_setting('transaction_isolation') <> 'read committed' THEN
    RAISE EXCEPTION USING ERRCODE = '0A000', MESSAGE = 'challenge_requires_read_committed';
  END IF;

  WITH projected AS (
    SELECT i.challenge_id, i.item_id, i.difficulty,
      coalesce(rectification.subject, v.subject) AS subject,
      coalesce(rectification.subtopic, v.subtopic) AS subtopic,
      coalesce(rectification.subject_id, taxonomy.subject_id) AS subject_id,
      coalesce(revised.statement, original.statement) AS statement,
      t.id AS support_id, t.source_label AS support_label, t.source_url AS support_url,
      challenge_access.project_content(t.content, false) AS support_content,
      jsonb_strip_nulls(jsonb_build_object(
        'kind', s.kind, 'author', s.author, 'sourceName', s.source_name, 'institution', s.institution,
        'examName', s.exam_name, 'examYear', s.exam_year, 'phase', s.phase,
        'originalReference', s.original_reference, 'officialUrl', s.official_url
      )) AS attribution,
      coalesce(revised.alternatives, alternatives.payload) AS alternatives
    FROM challenge_access.eligible_items(official_date) i
    JOIN question_catalog.question_versions v ON v.id = i.version_id
    JOIN question_catalog.subtopics taxonomy ON taxonomy.id = v.primary_subtopic_id
    LEFT JOIN LATERAL question_editorial.item_classification_at(i.item_id, official_date) rectification ON true
    JOIN question_editorial.question_sources s ON s.version_id = v.id
    LEFT JOIN question_editorial.supporting_texts t ON t.id = v.supporting_text_id
    CROSS JOIN LATERAL (
      SELECT jsonb_agg(jsonb_build_object('id', a.id, 'content', a.content) ORDER BY a.position) AS editorial,
        CASE WHEN count(*) BETWEEN 2 AND 5 AND count(*) = max(a.position)
        AND count(*) = count(p.content)
        THEN jsonb_agg(jsonb_build_object('id', a.id, 'content', p.content) ORDER BY a.position) END AS payload
      FROM question_catalog.question_alternatives a
      CROSS JOIN LATERAL (SELECT challenge_access.project_content(a.content, false) AS content) p
      WHERE a.version_id = v.id
    ) alternatives
    CROSS JOIN LATERAL (
      SELECT challenge_access.project_content(v.statement, false) AS statement,
        jsonb_build_object('statement', v.statement, 'alternatives', alternatives.editorial) AS editorial
    ) original
    LEFT JOIN question_editorial.question_presentation_variants variant
      ON variant.item_id = i.item_id AND variant.version_id = v.id
      AND variant.editorial_sha256 = sha256(convert_to(original.editorial::text, 'UTF8'))
      AND question_editorial.question_presentation_preserves(original.editorial,
        jsonb_build_object('statement', variant.statement, 'alternatives', variant.alternatives))
    LEFT JOIN LATERAL (
      SELECT projected.statement, listed.payload AS alternatives
      FROM (SELECT challenge_access.project_content(variant.statement, false) AS statement) projected
      CROSS JOIN LATERAL (
        SELECT CASE WHEN count(*) = count(p.content) THEN jsonb_agg(
          jsonb_build_object('id', a.block ->> 'id', 'content', p.content) ORDER BY a.position
        ) END AS payload
        FROM jsonb_array_elements(variant.alternatives) WITH ORDINALITY AS a(block, position)
        CROSS JOIN LATERAL (SELECT challenge_access.project_content(a.block -> 'content', false) AS content) p
      ) listed
      WHERE projected.statement IS NOT NULL AND listed.payload IS NOT NULL
    ) revised ON true
    WHERE original.statement IS NOT NULL AND alternatives.payload IS NOT NULL
  )
  SELECT jsonb_build_object('challengeId', challenge_id, 'date', to_char(official_date, 'YYYY-MM-DD'),
    'items', jsonb_agg(jsonb_build_object(
      'itemId', item_id, 'difficulty', difficulty, 'subjectId', subject_id, 'subject', subject, 'subtopic', subtopic,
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

SET LOCAL ROLE ensinamath_owner;
REVOKE CREATE ON SCHEMA challenge_access FROM ensinamath_read_exec;
RESET ROLE;
