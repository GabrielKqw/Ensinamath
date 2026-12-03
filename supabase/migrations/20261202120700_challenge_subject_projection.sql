-- Expose the stable primary subject ID only in the eligible daily presentation.
SET LOCAL ROLE ensinamath_owner;
GRANT SELECT (primary_subtopic_id) ON question_catalog.question_versions TO ensinamath_read_exec;
GRANT SELECT (id, subject_id) ON question_catalog.subtopics TO ensinamath_read_exec;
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
    SELECT i.challenge_id, i.item_id, i.difficulty, v.subject, v.subtopic, taxonomy.subject_id,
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

SET LOCAL ROLE ensinamath_owner;
REVOKE CREATE ON SCHEMA challenge_access FROM ensinamath_read_exec;
RESET ROLE;
