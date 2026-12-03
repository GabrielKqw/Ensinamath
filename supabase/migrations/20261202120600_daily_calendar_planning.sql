SET LOCAL ROLE ensinamath_owner;

DO $calendar_migration_lock$
BEGIN
  PERFORM question_editorial.lock_writes();
  LOCK TABLE question_editorial.question_duplicate_candidates IN ACCESS EXCLUSIVE MODE NOWAIT;
  LOCK TABLE question_catalog.questions IN SHARE ROW EXCLUSIVE MODE NOWAIT;
END;
$calendar_migration_lock$;

ALTER TABLE question_editorial.question_duplicate_candidates
  DROP CONSTRAINT question_duplicate_candidates_status_check,
  ADD CONSTRAINT question_duplicate_candidates_status_check
    CHECK (status IN ('pending', 'same', 'distinct', 'equivalent'));

CREATE OR REPLACE FUNCTION challenge_admin.has_conflicting_use(
  root text, challenge uuid, scheduled_date date, include_drafts boolean, today date
) RETURNS boolean LANGUAGE sql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (
    SELECT FROM question_catalog.questions q
    JOIN challenge_admin.daily_challenge_items i ON i.question_id = q.id
    JOIN challenge_admin.daily_challenges d ON d.id = i.challenge_id
    WHERE (q.id = root OR q.canonical_question_id = root) AND d.id IS DISTINCT FROM challenge
      AND abs((d.challenge_date - DATE '2000-01-01')::bigint - (scheduled_date - DATE '2000-01-01')::bigint) < 100
      AND (d.status = 'published' OR (include_drafts AND d.status = 'draft')
        OR (d.published_at IS NOT NULL AND d.challenge_date <= today))
  );
$$;

CREATE FUNCTION challenge_admin.equivalent_roots()
RETURNS TABLE (left_root text, right_root text)
LANGUAGE sql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
  SELECT DISTINCT coalesce(l.canonical_question_id, l.id), coalesce(r.canonical_question_id, r.id)
  FROM question_editorial.question_duplicate_candidates c
  JOIN question_catalog.questions l ON l.id = c.question_low_id
  JOIN question_catalog.questions r ON r.id = c.question_high_id
  WHERE c.status = 'equivalent'
    AND coalesce(l.canonical_question_id, l.id) <> coalesce(r.canonical_question_id, r.id);
$$;

CREATE FUNCTION challenge_admin.has_equivalent_use(root text, item_id uuid, scheduled_date date, today date, peer text DEFAULT NULL)
RETURNS boolean LANGUAGE sql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (
    SELECT FROM challenge_admin.equivalent_roots() e
    JOIN question_catalog.questions q ON coalesce(q.canonical_question_id, q.id) =
      CASE root WHEN e.left_root THEN e.right_root ELSE e.left_root END
    JOIN challenge_admin.daily_challenge_items i ON i.question_id = q.id
    JOIN challenge_admin.daily_challenges d ON d.id = i.challenge_id
    WHERE root IN (e.left_root, e.right_root) AND i.id IS DISTINCT FROM item_id
      AND (peer IS NULL OR peer IN (e.left_root, e.right_root))
      AND abs((d.challenge_date - DATE '2000-01-01')::bigint - (scheduled_date - DATE '2000-01-01')::bigint) < 100
      AND (d.status IN ('draft', 'published') OR (d.published_at IS NOT NULL AND d.challenge_date <= today))
  );
$$;

CREATE FUNCTION challenge_admin.guard_calendar_identity_change() RETURNS trigger
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  today constant date := challenge_admin.logical_date();
  changed_left text;
  changed_right text;
  merged_roots text[];
BEGIN
  IF TG_LEVEL = 'ROW' THEN
    changed_left := question_editorial.canonical_id(NEW.question_low_id);
    changed_right := question_editorial.canonical_id(NEW.question_high_id);
    IF changed_left = changed_right THEN
      RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'equivalence_requires_distinct_roots';
    END IF;
  ELSE
    SELECT array_agg(DISTINCT n.canonical_question_id) INTO merged_roots
    FROM calendar_previous_questions p JOIN calendar_next_questions n USING (id)
    WHERE p.canonical_question_id IS DISTINCT FROM n.canonical_question_id;
    IF merged_roots IS NULL THEN RETURN NULL; END IF;
    -- The legacy merge guard handles collisions already present in today's history.
    IF EXISTS (
      SELECT FROM challenge_admin.daily_challenge_items i
      JOIN challenge_admin.daily_challenges d ON d.id = i.challenge_id
      WHERE i.question_id = ANY(merged_roots) AND d.status = 'published' AND d.challenge_date > today
        AND challenge_admin.has_conflicting_use(i.question_id, d.id, d.challenge_date, false, d.challenge_date)
    ) THEN
      RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'schedule_repeats_canonical_question';
    END IF;
  END IF;
  IF EXISTS (
    SELECT FROM challenge_admin.equivalent_roots() e
    CROSS JOIN LATERAL (VALUES (e.left_root, e.right_root), (e.right_root, e.left_root)) AS pair(root, peer)
    JOIN question_catalog.questions q ON coalesce(q.canonical_question_id, q.id) = pair.root
    JOIN challenge_admin.daily_challenge_items i ON i.question_id = q.id
    JOIN challenge_admin.daily_challenges d ON d.id = i.challenge_id
    WHERE (d.status = 'draft' OR (d.status = 'published' AND d.challenge_date >= today))
      AND CASE WHEN TG_LEVEL = 'ROW' THEN pair.root IN (changed_left, changed_right) AND pair.peer IN (changed_left, changed_right)
        ELSE pair.root = ANY(merged_roots) OR pair.peer = ANY(merged_roots) END
      AND challenge_admin.has_equivalent_use(pair.root, i.id, d.challenge_date,
        CASE WHEN d.status = 'published' THEN greatest(today, d.challenge_date) ELSE today END, pair.peer)
  ) THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'schedule_repeats_equivalent_question';
  END IF;
  RETURN NULL;
END;
$$;

CREATE TRIGGER zz_equivalence_candidate_guard AFTER INSERT OR UPDATE ON question_editorial.question_duplicate_candidates
FOR EACH ROW WHEN (NEW.status = 'equivalent') EXECUTE FUNCTION challenge_admin.guard_calendar_identity_change();
CREATE TRIGGER zzz_equivalence_merge_guard AFTER UPDATE ON question_catalog.questions
REFERENCING OLD TABLE AS calendar_previous_questions NEW TABLE AS calendar_next_questions
FOR EACH STATEMENT EXECUTE FUNCTION challenge_admin.guard_calendar_identity_change();

CREATE FUNCTION challenge_admin.version_issue(target uuid) RETURNS text
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  version question_catalog.question_versions%ROWTYPE;
BEGIN
  SELECT * INTO version FROM question_catalog.question_versions WHERE id = target;
  IF NOT FOUND THEN RETURN 'schedule_version_not_found'; END IF;
  IF version.status <> 'approved' THEN RETURN 'schedule_requires_approved_version'; END IF;
  IF question_editorial.canonical_id(version.question_id) IS DISTINCT FROM version.question_id THEN
    RETURN 'schedule_requires_canonical_root';
  END IF;
  PERFORM question_editorial.validate_version(version);
  RETURN NULL;
EXCEPTION WHEN check_violation THEN
  RETURN SQLERRM;
END;
$$;

CREATE OR REPLACE FUNCTION challenge_admin.validate_item(
  item challenge_admin.daily_challenge_items, scheduled_date date
) RETURNS void LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  history_date date := challenge_admin.logical_date();
  issue text := challenge_admin.version_issue(item.version_id);
BEGIN
  IF issue IS NOT NULL THEN RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = issue; END IF;
  IF EXISTS (SELECT FROM challenge_admin.daily_challenges WHERE id = item.challenge_id AND status = 'published') THEN
    history_date := greatest(history_date, scheduled_date);
  END IF;
  IF challenge_admin.has_conflicting_use(item.question_id, item.challenge_id, scheduled_date, true, history_date) THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'schedule_repeats_canonical_question';
  END IF;
  IF challenge_admin.has_equivalent_use(item.question_id, item.id, scheduled_date, history_date) THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'schedule_repeats_equivalent_question';
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION challenge_admin.equivalent_roots(),
  challenge_admin.has_equivalent_use(text, uuid, date, date, text),
  challenge_admin.guard_calendar_identity_change(), challenge_admin.version_issue(uuid)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION challenge_admin.equivalent_roots(),
  challenge_admin.has_equivalent_use(text, uuid, date, date, text), challenge_admin.version_issue(uuid)
  TO ensinamath_editor_exec;
GRANT SELECT (reason, reviewer_ref), INSERT (question_low_id, question_high_id, reason, status, reviewer_ref, reviewed_at),
  UPDATE (reason) ON question_editorial.question_duplicate_candidates TO ensinamath_editor_exec;
GRANT INSERT (id, challenge_date, status), UPDATE (challenge_date), DELETE
  ON challenge_admin.daily_challenges TO ensinamath_editor_exec;
GRANT INSERT (id, challenge_id, version_id, question_id, difficulty), DELETE
  ON challenge_admin.daily_challenge_items TO ensinamath_editor_exec;
GRANT SELECT (id, subject_id) ON question_catalog.subtopics TO ensinamath_editor_exec;
GRANT CREATE ON SCHEMA question_editorial, challenge_admin TO ensinamath_editor_exec;
SET LOCAL ROLE ensinamath_editor_exec;

CREATE FUNCTION question_editorial.confirm_equivalence(first_id text, second_id text, evidence text, reviewer text)
RETURNS void LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  low_id text := least(first_id COLLATE pg_catalog."C", second_id COLLATE pg_catalog."C");
  high_id text := greatest(first_id COLLATE pg_catalog."C", second_id COLLATE pg_catalog."C");
  decision_at timestamptz;
BEGIN
  PERFORM question_editorial.lock_writes();
  IF first_id IS NULL OR second_id IS NULL
    OR question_editorial.canonical_id(first_id) IS NOT DISTINCT FROM question_editorial.canonical_id(second_id) THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'equivalence_requires_distinct_roots';
  END IF;
  decision_at := clock_timestamp();
  INSERT INTO question_editorial.question_duplicate_candidates AS c
    (question_low_id, question_high_id, reason, status, reviewer_ref, reviewed_at)
  VALUES (low_id, high_id, evidence, 'equivalent', reviewer, decision_at)
  ON CONFLICT (question_low_id, question_high_id) DO UPDATE SET status = 'equivalent',
    reason = evidence, reviewer_ref = reviewer, reviewed_at = decision_at
    WHERE c.status = 'pending';
  IF NOT FOUND AND NOT EXISTS (
    SELECT FROM question_editorial.question_duplicate_candidates c
    WHERE c.question_low_id = low_id AND c.question_high_id = high_id
      AND c.status = 'equivalent' AND c.reason = evidence AND c.reviewer_ref = reviewer
  ) THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'equivalence_decision_frozen';
  END IF;
END;
$$;

CREATE FUNCTION challenge_admin.calendar_inventory() RETURNS jsonb
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT jsonb_build_object(
    'versions', coalesce((
      SELECT jsonb_agg(jsonb_build_object('id', v.id, 'root', v.question_id, 'difficulty', v.difficulty,
        'subject', t.subject_id, 'subtopic', t.id, 'issue', challenge_admin.version_issue(v.id)) ORDER BY v.id)
      FROM question_catalog.question_versions v JOIN question_catalog.subtopics t ON t.id = v.primary_subtopic_id
      WHERE v.status = 'approved'
    ), '[]'),
    'pairs', coalesce((
      SELECT jsonb_agg(jsonb_build_array(left_root, right_root) ORDER BY left_root, right_root)
      FROM challenge_admin.equivalent_roots()
    ), '[]'),
    'days', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'date', CASE WHEN d.challenge_date BETWEEN DATE '0001-01-01' AND DATE '9999-12-31'
          THEN to_char(d.challenge_date, 'YYYY-MM-DD') ELSE d.challenge_date::text END,
        'ordinal', (d.challenge_date - DATE '2000-01-01')::bigint + (DATE '2000-01-01' - DATE '1970-01-01'),
        'status', d.status,
        'used', d.status IN ('draft', 'published') OR (d.published_at IS NOT NULL
          AND d.challenge_date <= challenge_admin.logical_date()), 'roots', coalesce((
          SELECT jsonb_agg(question_editorial.canonical_id(i.question_id) ORDER BY i.difficulty)
          FROM challenge_admin.daily_challenge_items i WHERE i.challenge_id = d.id
        ), '[]'), 'versions', coalesce((
          SELECT jsonb_agg(i.version_id ORDER BY i.difficulty <> 'easy', i.difficulty = 'hard')
          FROM challenge_admin.daily_challenge_items i WHERE i.challenge_id = d.id
        ), '[]')) ORDER BY d.challenge_date)
      FROM challenge_admin.daily_challenges d
    ), '[]')
  );
$$;

CREATE FUNCTION challenge_admin.inspect_plan(plan jsonb) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  entry jsonb;
  scheduled date;
  previous date;
  existing record;
  actual uuid[];
  wanted uuid[];
  version_meta record;
  selected_version_id uuid;
  matched_item_id uuid;
  existing_challenge_id uuid;
  slot integer;
  issue text;
  issues jsonb := '[]';
  reservations jsonb := '[]';
  today constant date := challenge_admin.logical_date();
BEGIN
  IF jsonb_typeof(plan) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'calendar_plan_requires_array';
  END IF;
  IF jsonb_array_length(plan) NOT BETWEEN 1 AND 100 THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'calendar_plan_size';
  END IF;
  FOR entry IN SELECT value FROM jsonb_array_elements(plan) LOOP
    IF jsonb_typeof(entry) IS DISTINCT FROM 'object' THEN
      RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'calendar_plan_invalid_entry';
    END IF;
    IF (entry ->> 'date' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$') IS NOT TRUE
      OR jsonb_typeof(entry -> 'versions') IS DISTINCT FROM 'array'
      OR entry - ARRAY['date', 'versions'] <> '{}' THEN
      RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'calendar_plan_invalid_entry';
    END IF;
    scheduled := (entry ->> 'date')::date;
    IF (previous IS NOT NULL AND scheduled <> previous + 1)
      OR jsonb_array_length(entry -> 'versions') <> 3 OR EXISTS (
        SELECT FROM jsonb_array_elements_text(entry -> 'versions') ids(id)
        WHERE (id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$') IS NOT TRUE
      ) THEN
      RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'calendar_plan_invalid_composition';
    END IF;
    previous := scheduled;
    wanted := ARRAY(SELECT id::uuid FROM jsonb_array_elements_text(entry -> 'versions') ids(id));

    SELECT d.id, d.status INTO existing FROM challenge_admin.daily_challenges d WHERE d.challenge_date = scheduled;
    existing_challenge_id := existing.id;
    IF existing_challenge_id IS NOT NULL THEN
      SELECT array_agg(i.version_id ORDER BY i.difficulty <> 'easy', i.difficulty = 'hard') INTO actual
      FROM challenge_admin.daily_challenge_items i WHERE i.challenge_id = existing_challenge_id;
      IF existing.status = 'withdrawn' OR actual IS DISTINCT FROM wanted THEN
        issues := issues || jsonb_build_object('date', entry ->> 'date', 'code', 'calendar_date_occupied');
      ELSE
        reservations := reservations || jsonb_build_object('date', entry ->> 'date', 'id', existing_challenge_id,
          'status', existing.status, 'versions', actual);
      END IF;
    END IF;
    FOR slot IN 1..3 LOOP
      selected_version_id := wanted[slot];
      issue := challenge_admin.version_issue(selected_version_id);
      IF issue IS NULL THEN
        SELECT q.question_id AS root, q.difficulty INTO STRICT version_meta
        FROM question_catalog.question_versions q WHERE q.id = selected_version_id;
        SELECT i.id INTO matched_item_id FROM challenge_admin.daily_challenge_items i
        WHERE i.challenge_id = existing_challenge_id AND i.version_id = selected_version_id;
        IF version_meta.difficulty <> (ARRAY['easy', 'medium', 'hard'])[slot] THEN
          issue := 'calendar_wrong_difficulty';
        ELSIF challenge_admin.has_conflicting_use(version_meta.root, existing_challenge_id, scheduled, true, today) THEN
          issue := 'schedule_repeats_canonical_question';
        ELSIF challenge_admin.has_equivalent_use(version_meta.root, matched_item_id, scheduled, today) THEN
          issue := 'schedule_repeats_equivalent_question';
        END IF;
      END IF;
      IF issue IS NOT NULL THEN
        issues := issues || jsonb_build_object('date', entry ->> 'date', 'version', selected_version_id, 'code', issue);
      END IF;
    END LOOP;
  END LOOP;

  -- At most 100 consecutive dates, so every selection is within the exclusion window.
  WITH selections AS MATERIALIZED (
    SELECT p.day ->> 'date' AS date, v.id, question_editorial.canonical_id(v.question_id) AS root, p.position
    FROM jsonb_array_elements(plan) WITH ORDINALITY AS p(day, position)
    CROSS JOIN LATERAL jsonb_array_elements_text(p.day -> 'versions') ids(id)
    JOIN question_catalog.question_versions v ON v.id = ids.id::uuid
  ), pairs AS MATERIALIZED (SELECT * FROM challenge_admin.equivalent_roots())
  SELECT issues || coalesce(jsonb_agg(jsonb_build_object('date', a.date, 'version', a.id,
    'otherDate', b.date, 'otherVersion', b.id, 'code', CASE WHEN a.root = b.root
      THEN 'schedule_repeats_canonical_question' ELSE 'schedule_repeats_equivalent_question' END)
    ORDER BY a.date, a.id, b.date, b.id), '[]') INTO issues
  FROM selections a JOIN selections b ON (a.position, a.id) < (b.position, b.id)
  WHERE a.root = b.root OR EXISTS (SELECT FROM pairs e
    WHERE (a.root, b.root) IN ((e.left_root, e.right_root), (e.right_root, e.left_root)));

  RETURN jsonb_build_object('issues', issues, 'reservations', reservations);
END;
$$;

CREATE FUNCTION challenge_admin.reserve_plan(plan jsonb) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  report jsonb;
  entry jsonb;
  target uuid;
  scheduled date;
BEGIN
  PERFORM question_editorial.lock_writes();
  report := challenge_admin.inspect_plan(plan);
  IF report -> 'issues' <> '[]' THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'calendar_plan_conflicts', DETAIL = (report -> 'issues')::text;
  END IF;
  FOR entry IN SELECT value FROM jsonb_array_elements(plan) LOOP
    scheduled := (entry ->> 'date')::date;
    IF EXISTS (SELECT FROM challenge_admin.daily_challenges WHERE challenge_date = scheduled) THEN CONTINUE; END IF;
    target := gen_random_uuid();
    INSERT INTO challenge_admin.daily_challenges (id, challenge_date, status) VALUES (target, scheduled, 'draft');
    INSERT INTO challenge_admin.daily_challenge_items (id, challenge_id, version_id, question_id, difficulty)
    SELECT gen_random_uuid(), target, v.id, v.question_id, v.difficulty
    FROM question_catalog.question_versions v
    JOIN jsonb_array_elements_text(entry -> 'versions') ids(id) ON v.id = ids.id::uuid;
  END LOOP;
  report := challenge_admin.inspect_plan(plan);
  IF report -> 'issues' <> '[]' OR jsonb_array_length(report -> 'reservations') <> jsonb_array_length(plan) THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'calendar_reconciliation_failed', DETAIL = report::text;
  END IF;
  RETURN report;
END;
$$;

CREATE FUNCTION challenge_admin.revise_reservation(target uuid, expected_date date, new_date date) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  current_date_value date;
  current_status text;
BEGIN
  PERFORM question_editorial.lock_writes();
  SELECT challenge_date, status INTO current_date_value, current_status
  FROM challenge_admin.daily_challenges WHERE id = target;
  IF NOT FOUND AND new_date IS NULL AND target IS NOT NULL AND isfinite(expected_date) THEN RETURN; END IF;
  IF current_status IS DISTINCT FROM 'draft' OR isfinite(expected_date) IS NOT TRUE
    OR (new_date IS NOT NULL AND new_date NOT BETWEEN DATE '0001-01-01' AND DATE '9999-12-31') THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'calendar_requires_draft_reservation';
  END IF;
  IF current_date_value = new_date THEN RETURN; END IF;
  IF current_date_value IS DISTINCT FROM expected_date THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'calendar_reservation_changed';
  END IF;
  IF new_date IS NULL THEN
    DELETE FROM challenge_admin.daily_challenge_items WHERE challenge_id = target;
    DELETE FROM challenge_admin.daily_challenges WHERE id = target;
  ELSE
    UPDATE challenge_admin.daily_challenges SET challenge_date = new_date WHERE id = target;
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION question_editorial.confirm_equivalence(text, text, text, text),
  challenge_admin.calendar_inventory(), challenge_admin.inspect_plan(jsonb), challenge_admin.reserve_plan(jsonb),
  challenge_admin.revise_reservation(uuid, date, date) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION question_editorial.confirm_equivalence(text, text, text, text),
  challenge_admin.calendar_inventory(), challenge_admin.inspect_plan(jsonb), challenge_admin.reserve_plan(jsonb),
  challenge_admin.revise_reservation(uuid, date, date) TO ensinamath_owner, ensinamath_editor;

SET LOCAL ROLE ensinamath_owner;
REVOKE CREATE ON SCHEMA question_editorial, challenge_admin FROM ensinamath_editor_exec;
RESET ROLE;
