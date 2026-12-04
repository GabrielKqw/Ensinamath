-- Presentation variants never change the editorial source or the answer key.
SET LOCAL ROLE ensinamath_owner;

CREATE TABLE question_editorial.solution_presentation_variants (
  item_id uuid NOT NULL REFERENCES challenge_admin.daily_challenge_items (id),
  version_id uuid NOT NULL REFERENCES question_catalog.question_versions (id),
  editorial_sha256 bytea NOT NULL CHECK (octet_length(editorial_sha256) = 32),
  manifest_sha256 bytea NOT NULL CHECK (octet_length(manifest_sha256) = 32),
  solution jsonb NOT NULL CHECK (jsonb_typeof(solution) = 'array' AND solution <> '[]'::jsonb),
  PRIMARY KEY (item_id, version_id, editorial_sha256)
);

REVOKE ALL ON question_editorial.solution_presentation_variants
  FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT (item_id, version_id, editorial_sha256, solution)
  ON question_editorial.solution_presentation_variants TO ensinamath_grading_exec;

CREATE FUNCTION question_editorial.item_solution_at(target uuid, challenge_date date, original jsonb)
RETURNS jsonb LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce((
    SELECT r.solution FROM question_editorial.item_solution_rectifications r
    WHERE r.item_id = $1 AND r.effective_date = $2
    ORDER BY r.revision_no DESC LIMIT 1
  ), $3);
$$;

REVOKE ALL ON FUNCTION question_editorial.item_solution_at(uuid, date, jsonb)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION question_editorial.item_solution_at(uuid, date, jsonb) TO ensinamath_grading_exec;

CREATE FUNCTION question_editorial.solution_variant_preserves(original jsonb, variant jsonb)
RETURNS boolean LANGUAGE sql IMMUTABLE STRICT SET search_path = pg_catalog, pg_temp AS $$
  SELECT jsonb_path_query_array($1, protected.blocks) = jsonb_path_query_array($2, protected.blocks)
    AND (coalesce(($1 -> -1 ->> 'text') !~ '^Alternativa [A-E]\.$', true)
      OR ($2 -> -1) IS NOT DISTINCT FROM ($1 -> -1))
  FROM (VALUES ('$[*] ? (@.kind == "image" || @.kind == "table")'::jsonpath)) AS protected(blocks);
$$;

REVOKE ALL ON FUNCTION question_editorial.solution_variant_preserves(jsonb, jsonb)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION question_editorial.solution_variant_preserves(jsonb, jsonb) TO ensinamath_grading_exec;

CREATE FUNCTION question_editorial.apply_solution_presentation_variants(manifest bytea, entries jsonb)
RETURNS integer LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  entry jsonb;
  target_item uuid;
  target_version uuid;
  effective_body jsonb;
  variant_body jsonb;
  editorial_hash bytea;
  entry_count integer;
  uuid_pattern constant text := '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$';
BEGIN
  IF $1 IS NULL OR octet_length($1) <> 32 OR jsonb_typeof($2) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'solution_variant_invalid_manifest';
  END IF;
  entry_count := jsonb_array_length($2);
  IF entry_count NOT BETWEEN 1 AND 600 OR EXISTS (
    SELECT FROM jsonb_array_elements($2) AS rows(body)
    GROUP BY lower(body ->> 'itemId') HAVING count(*) > 1
  ) THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'solution_variant_invalid_manifest';
  END IF;
  PERFORM question_editorial.lock_writes();
  IF (SELECT count(*) FROM question_editorial.solution_presentation_variants
      WHERE manifest_sha256 = $1) NOT IN (0, entry_count) THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'solution_variant_manifest_mismatch';
  END IF;

  FOR entry IN SELECT value FROM jsonb_array_elements($2) LOOP
    IF jsonb_typeof(entry) IS DISTINCT FROM 'object' THEN
      RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'solution_variant_invalid_entry';
    END IF;
    IF entry - ARRAY['itemId', 'versionId', 'effectiveSolution', 'solution'] <> '{}'::jsonb
      OR (entry ->> 'itemId' ~* uuid_pattern) IS NOT TRUE
      OR (entry ->> 'versionId' ~* uuid_pattern) IS NOT TRUE THEN
      RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'solution_variant_invalid_entry';
    END IF;
    target_item := (entry ->> 'itemId')::uuid;
    target_version := (entry ->> 'versionId')::uuid;
    variant_body := entry -> 'solution';
    SELECT question_editorial.item_solution_at(i.id, d.challenge_date, a.solution)
    INTO effective_body
    FROM challenge_admin.daily_challenge_items i
    JOIN challenge_admin.daily_challenges d ON d.id = i.challenge_id AND d.published_at IS NOT NULL
    JOIN question_catalog.question_versions v ON v.id = i.version_id
    JOIN question_grading.question_answers a ON a.version_id = v.id
    WHERE i.id = target_item AND v.id = target_version
      AND d.status IN ('published', 'withdrawn') AND v.status IN ('approved', 'withdrawn');

    IF effective_body IS NULL OR effective_body IS DISTINCT FROM entry -> 'effectiveSolution' THEN
      RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'solution_variant_editorial_base_mismatch';
    END IF;
    PERFORM question_editorial.validate_content(variant_body, true);
    IF variant_body = effective_body
      OR question_editorial.solution_variant_preserves(effective_body, variant_body) IS NOT TRUE THEN
      RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'solution_variant_protected_content';
    END IF;

    editorial_hash := sha256(convert_to(effective_body::text, 'UTF8'));
    INSERT INTO question_editorial.solution_presentation_variants
      (item_id, version_id, editorial_sha256, manifest_sha256, solution)
    VALUES (target_item, target_version, editorial_hash, $1, variant_body)
    ON CONFLICT (item_id, version_id, editorial_sha256) DO NOTHING;
    IF NOT FOUND AND NOT EXISTS (
      SELECT FROM question_editorial.solution_presentation_variants p
      WHERE p.item_id = target_item AND p.version_id = target_version
        AND p.editorial_sha256 = editorial_hash AND p.manifest_sha256 = $1 AND p.solution = variant_body
    ) THEN
      RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'solution_variant_conflict';
    END IF;
  END LOOP;

  IF entry_count <> (SELECT count(*) FROM question_editorial.solution_presentation_variants
      WHERE manifest_sha256 = $1) THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'solution_variant_manifest_mismatch';
  END IF;
  RETURN entry_count;
END;
$$;

REVOKE ALL ON FUNCTION question_editorial.apply_solution_presentation_variants(bytea, jsonb)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT CREATE ON SCHEMA challenge_access TO ensinamath_grading_exec;

SET LOCAL ROLE ensinamath_grading_exec;

CREATE OR REPLACE FUNCTION challenge_access.grade_item(item_id uuid, alternative_id text) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  official_date constant date := challenge_admin.logical_date_at(clock_timestamp());
  result jsonb;
BEGIN
  IF current_setting('transaction_isolation') <> 'read committed' THEN
    RAISE EXCEPTION USING ERRCODE = '0A000', MESSAGE = 'challenge_requires_read_committed';
  END IF;

  WITH authorized AS MATERIALIZED (
    SELECT i.item_id, i.version_id, a.id = answer.correct_alternative_id AS correct,
      answer.correct_alternative_id,
      question_editorial.item_solution_at(i.item_id, official_date, answer.solution) AS body
    FROM challenge_access.eligible_items(official_date) i
    JOIN question_catalog.question_alternatives a ON a.version_id = i.version_id AND a.id = $2
    JOIN question_grading.question_answers answer ON answer.version_id = i.version_id
    WHERE i.item_id = $1
  )
  SELECT jsonb_build_object('correct', a.correct, 'correctAlternativeId', a.correct_alternative_id,
    'solution', coalesce(challenge_access.project_content(p.solution, true), original.content))
  INTO result
  FROM authorized a
  CROSS JOIN LATERAL (
    SELECT challenge_access.project_content(a.body, true) AS content
  ) original
  LEFT JOIN question_editorial.solution_presentation_variants p
    ON p.item_id = a.item_id AND p.version_id = a.version_id
    AND p.editorial_sha256 = sha256(convert_to(a.body::text, 'UTF8'))
    AND question_editorial.solution_variant_preserves(a.body, p.solution)
  WHERE original.content IS NOT NULL;

  RETURN result;
END;
$$;

SET LOCAL ROLE ensinamath_owner;
REVOKE CREATE ON SCHEMA challenge_access FROM ensinamath_grading_exec;
RESET ROLE;
