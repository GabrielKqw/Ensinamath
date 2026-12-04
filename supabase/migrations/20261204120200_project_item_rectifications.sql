-- Use the challenge date consistently for the presentation and the answer snapshot.
SET LOCAL ROLE ensinamath_owner;

CREATE FUNCTION question_editorial.item_classification_at(target uuid, challenge_date date)
RETURNS TABLE (subject_id text, subject text, subtopic text)
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT r.subject_id, r.subject, r.subtopic
  FROM question_editorial.item_classification_rectifications r
  WHERE r.item_id = $1 AND r.effective_date = $2
  ORDER BY r.revision_no DESC
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION question_editorial.item_classification_at(uuid, date) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION question_editorial.item_classification_at(uuid, date) TO ensinamath_read_exec;
GRANT CREATE ON SCHEMA challenge_access TO ensinamath_read_exec, ensinamath_grading_exec;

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
    JOIN question_catalog.subtopics taxonomy ON taxonomy.id = v.primary_subtopic_id
    LEFT JOIN LATERAL question_editorial.item_classification_at(i.item_id, official_date) rectification ON true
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

  SELECT jsonb_build_object('correct', a.id = answer.correct_alternative_id,
    'correctAlternativeId', answer.correct_alternative_id, 'solution', solution.content)
  INTO result
  FROM challenge_access.eligible_items(official_date) i
  JOIN question_catalog.question_alternatives a ON a.version_id = i.version_id AND a.id = $2
  JOIN question_grading.question_answers answer ON answer.version_id = i.version_id
  LEFT JOIN LATERAL (
    SELECT r.solution FROM question_editorial.item_solution_rectifications r
    WHERE r.item_id = i.item_id AND r.effective_date = official_date
    ORDER BY r.revision_no DESC LIMIT 1
  ) rectification ON true
  CROSS JOIN LATERAL (
    SELECT challenge_access.project_content(coalesce(rectification.solution, answer.solution), true) AS content
  ) solution
  WHERE i.item_id = $1 AND solution.content IS NOT NULL;

  RETURN result;
END;
$$;

SET LOCAL ROLE ensinamath_owner;

CREATE OR REPLACE FUNCTION challenge_access.record_study_answers(owner uuid, entries jsonb, source text)
RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  matching integer;
BEGIN
  IF $1 IS NULL OR $3 IS NULL OR $3 NOT IN ('server', 'imported')
    OR jsonb_typeof($2) IS DISTINCT FROM 'array' THEN
    RETURN false;
  END IF;
  IF jsonb_array_length($2) NOT BETWEEN 1 AND 100 THEN
    RETURN false;
  END IF;

  WITH valid AS MATERIALIZED (
    SELECT i.id AS item_id, i.challenge_id, d.challenge_date, a.id AS alternative_id,
      i.difficulty, coalesce(rectification.subject_id, s.id) AS subject_id,
      coalesce(rectification.subject, v.subject) AS subject_label, e.correct, e."elapsedMs" AS elapsed_ms
    FROM jsonb_to_recordset($2) AS e("itemId" uuid, "challengeId" uuid, date date,
      "alternativeId" text, correct boolean, "elapsedMs" integer)
    JOIN challenge_admin.daily_challenge_items i ON i.id = e."itemId" AND i.challenge_id = e."challengeId"
    JOIN challenge_admin.daily_challenges d ON d.id = i.challenge_id AND d.challenge_date = e.date
    JOIN question_catalog.question_versions v ON v.id = i.version_id
    JOIN question_catalog.question_alternatives a ON a.version_id = v.id AND a.id = e."alternativeId"
    LEFT JOIN question_catalog.subtopics t ON t.id = v.primary_subtopic_id
    LEFT JOIN question_catalog.subjects s ON s.id = t.subject_id
    LEFT JOIN LATERAL question_editorial.item_classification_at(i.id, d.challenge_date) rectification ON true
    WHERE d.published_at IS NOT NULL AND d.status IN ('published', 'withdrawn')
      AND d.challenge_date <= challenge_admin.logical_date_at(clock_timestamp())
      AND e.correct IS NOT NULL AND (e."elapsedMs" IS NULL OR e."elapsedMs" BETWEEN 0 AND 86400000)
  ), inserted AS (
    INSERT INTO public.study_answers (owner_id, item_id, challenge_id, challenge_date, alternative_id,
      difficulty, subject_id, subject_label, correct, elapsed_ms, origin)
    SELECT $1, item_id, challenge_id, challenge_date, alternative_id,
      difficulty, subject_id, subject_label, correct, elapsed_ms, $3
    FROM valid
    WHERE (SELECT count(DISTINCT item_id) FROM valid) = jsonb_array_length($2)
    ORDER BY item_id
    ON CONFLICT DO NOTHING
  )
  SELECT count(DISTINCT item_id) INTO matching FROM valid;

  RETURN matching = jsonb_array_length($2);
END;
$$;

REVOKE CREATE ON SCHEMA challenge_access FROM ensinamath_read_exec, ensinamath_grading_exec;
RESET ROLE;
