-- Run inside the reviewed maintenance transaction, as ensinamath_owner,
-- after loading the activation migration's seed block and the temporary map.
DO $backfill_taxonomy$
BEGIN
  PERFORM question_editorial.lock_writes();
  LOCK TABLE question_catalog.question_versions IN ACCESS EXCLUSIVE MODE;

  IF EXISTS (
    SELECT 1 FROM pg_temp.legacy_taxonomy_map
    GROUP BY version_id HAVING count(*) > 1
  ) THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'taxonomy_legacy_duplicate_version';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM question_catalog.question_versions v
    FULL JOIN pg_temp.legacy_taxonomy_map m ON v.id = m.version_id
    WHERE (v.id IS NULL OR v.primary_subtopic_id IS NULL OR m.version_id IS NOT NULL)
      AND (v.id IS NULL OR m.version_id IS NULL OR v.primary_subtopic_id IS NOT NULL
        OR v.subject COLLATE pg_catalog."C" IS DISTINCT FROM m.expected_subject
        OR v.subtopic COLLATE pg_catalog."C" IS DISTINCT FROM m.expected_subtopic)
  ) THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'taxonomy_legacy_mapping_mismatch';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_trigger
    WHERE tgrelid = 'question_catalog.question_versions'::regclass
      AND tgname = 'zz_version_guard' AND tgenabled = 'O'
  ) THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'taxonomy_legacy_guard_not_enabled';
  END IF;
  ALTER TABLE question_catalog.question_versions DISABLE TRIGGER zz_version_guard;
  UPDATE question_catalog.question_versions v
  SET primary_subtopic_id = m.subtopic_id
  FROM pg_temp.legacy_taxonomy_map m WHERE v.id = m.version_id;
  ALTER TABLE question_catalog.question_versions ENABLE TRIGGER zz_version_guard;

  IF EXISTS (SELECT 1 FROM question_catalog.question_versions WHERE primary_subtopic_id IS NULL)
    OR NOT EXISTS (
      SELECT 1 FROM pg_catalog.pg_trigger
      WHERE tgrelid = 'question_catalog.question_versions'::regclass
        AND tgname = 'zz_version_guard' AND tgenabled = 'O'
    ) THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'taxonomy_legacy_backfill_incomplete';
  END IF;
END;
$backfill_taxonomy$;
