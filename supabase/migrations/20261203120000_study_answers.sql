CREATE TABLE public.study_answers (
  owner_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  item_id uuid NOT NULL REFERENCES challenge_admin.daily_challenge_items (id),
  challenge_id uuid NOT NULL,
  challenge_date date NOT NULL,
  alternative_id text NOT NULL CHECK (octet_length(alternative_id) BETWEEN 1 AND 256),
  difficulty text NOT NULL CHECK (difficulty IN ('easy', 'medium', 'hard')),
  subject_id text,
  subject_label text,
  correct boolean NOT NULL,
  elapsed_ms integer CHECK (elapsed_ms BETWEEN 0 AND 86400000),
  origin text NOT NULL CHECK (origin IN ('server', 'imported')),
  PRIMARY KEY (owner_id, item_id),
  CHECK ((subject_id IS NULL) = (subject_label IS NULL))
);

ALTER TABLE public.study_answers ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.study_answers FROM PUBLIC, anon, authenticated, service_role;
GRANT USAGE ON SCHEMA public TO authenticated, ensinamath_owner;
GRANT SELECT ON TABLE public.study_answers TO authenticated;
GRANT INSERT ON TABLE public.study_answers TO ensinamath_owner;

CREATE POLICY read_own_answers ON public.study_answers FOR SELECT TO authenticated
  USING (owner_id = (SELECT auth.uid()));
CREATE POLICY write_study_answers ON public.study_answers FOR INSERT TO ensinamath_owner
  WITH CHECK (true);

SET LOCAL ROLE ensinamath_owner;

CREATE FUNCTION challenge_access.record_study_answers(owner uuid, entries jsonb, source text)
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
      i.difficulty, s.id AS subject_id, s.label AS subject_label, e.correct, e."elapsedMs" AS elapsed_ms
    FROM jsonb_to_recordset($2) AS e("itemId" uuid, "challengeId" uuid, date date,
      "alternativeId" text, correct boolean, "elapsedMs" integer)
    JOIN challenge_admin.daily_challenge_items i ON i.id = e."itemId" AND i.challenge_id = e."challengeId"
    JOIN challenge_admin.daily_challenges d ON d.id = i.challenge_id AND d.challenge_date = e.date
    JOIN question_catalog.question_versions v ON v.id = i.version_id
    JOIN question_catalog.question_alternatives a ON a.version_id = v.id AND a.id = e."alternativeId"
    LEFT JOIN question_catalog.subtopics t ON t.id = v.primary_subtopic_id
    LEFT JOIN question_catalog.subjects s ON s.id = t.subject_id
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

REVOKE ALL ON FUNCTION challenge_access.record_study_answers(uuid, jsonb, text)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION challenge_access.record_study_answers(uuid, jsonb, text) TO ensinamath_grading;
RESET ROLE;
