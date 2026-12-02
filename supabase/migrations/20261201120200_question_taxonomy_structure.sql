SET LOCAL ROLE ensinamath_owner;

CREATE TABLE question_catalog.subjects (
  id text PRIMARY KEY CHECK (id COLLATE pg_catalog."C" ~ '^[a-z][a-z0-9]*(_[a-z0-9]+)*$'),
  label text NOT NULL CHECK (label ~ '[^[:space:]]'),
  deactivated_at timestamptz CHECK (isfinite(deactivated_at))
);

CREATE TABLE question_catalog.subtopics (
  id text PRIMARY KEY CHECK (id COLLATE pg_catalog."C" ~ '^[a-z][a-z0-9]*(_[a-z0-9]+)*$'),
  subject_id text NOT NULL REFERENCES question_catalog.subjects (id) ON DELETE RESTRICT,
  label text NOT NULL CHECK (label ~ '[^[:space:]]'),
  deactivated_at timestamptz CHECK (isfinite(deactivated_at))
);

-- Existing rows have no reviewed mapping yet. The final migration will require
-- a principal for every version and check the display labels on approval.
ALTER TABLE question_catalog.question_versions ADD COLUMN primary_subtopic_id text
  REFERENCES question_catalog.subtopics (id) ON DELETE RESTRICT;

CREATE TABLE question_editorial.question_version_secondary_topics (
  version_id uuid NOT NULL REFERENCES question_catalog.question_versions (id) ON DELETE RESTRICT,
  subtopic_id text NOT NULL REFERENCES question_catalog.subtopics (id) ON DELETE RESTRICT,
  position smallint NOT NULL CHECK (position BETWEEN 1 AND 3),
  PRIMARY KEY (version_id, subtopic_id),
  UNIQUE (version_id, position)
);

CREATE FUNCTION question_catalog.guard_taxonomy_identity() RETURNS trigger
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF TG_OP = 'DELETE' OR OLD.id IS DISTINCT FROM NEW.id THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'taxonomy_identity_frozen';
  END IF;
  IF TG_RELID = 'question_catalog.subtopics'::regclass THEN
    IF OLD.subject_id IS DISTINCT FROM NEW.subject_id THEN
      RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'taxonomy_identity_frozen';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE FUNCTION question_editorial.require_active_subtopic(target text) RETURNS void
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM question_catalog.subtopics t JOIN question_catalog.subjects s ON s.id = t.subject_id
    WHERE t.id = target AND (t.deactivated_at IS NOT NULL OR s.deactivated_at IS NOT NULL)
  ) THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'taxonomy_term_inactive';
  END IF;
END;
$$;

CREATE FUNCTION question_editorial.guard_primary_taxonomy() RETURNS trigger
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF TG_OP = 'INSERT' OR NEW.primary_subtopic_id IS DISTINCT FROM OLD.primary_subtopic_id
    OR (OLD.status = 'draft' AND NEW.status = 'approved') THEN
    IF NEW.primary_subtopic_id IS NOT NULL THEN
      PERFORM question_editorial.require_active_subtopic(NEW.primary_subtopic_id);
      IF EXISTS (SELECT 1 FROM question_editorial.question_version_secondary_topics t
        WHERE t.version_id = NEW.id AND t.subtopic_id = NEW.primary_subtopic_id) THEN
        RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'taxonomy_repeats_primary';
      END IF;
    END IF;
  END IF;
  IF TG_OP = 'UPDATE' AND OLD.status = 'draft' AND NEW.status = 'approved' THEN
    PERFORM question_editorial.require_active_subtopic(t.subtopic_id)
    FROM question_editorial.question_version_secondary_topics t WHERE t.version_id = NEW.id;
  END IF;
  RETURN NULL;
END;
$$;

CREATE FUNCTION question_editorial.guard_secondary_taxonomy() RETURNS trigger
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF TG_OP = 'INSERT' OR ROW(NEW.version_id, NEW.subtopic_id) IS DISTINCT FROM ROW(OLD.version_id, OLD.subtopic_id) THEN
    PERFORM question_editorial.require_active_subtopic(NEW.subtopic_id);
    IF EXISTS (SELECT 1 FROM question_catalog.question_versions v
      WHERE v.id = NEW.version_id AND v.primary_subtopic_id = NEW.subtopic_id) THEN
      RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'taxonomy_repeats_primary';
    END IF;
  END IF;
  RETURN NULL;
END;
$$;

CREATE TRIGGER editorial_write_gate BEFORE INSERT OR UPDATE OR DELETE OR TRUNCATE ON question_catalog.subjects
FOR EACH STATEMENT EXECUTE FUNCTION question_editorial.guard_write();
CREATE TRIGGER editorial_write_gate BEFORE INSERT OR UPDATE OR DELETE OR TRUNCATE ON question_catalog.subtopics
FOR EACH STATEMENT EXECUTE FUNCTION question_editorial.guard_write();
CREATE TRIGGER editorial_write_gate BEFORE INSERT OR UPDATE OR DELETE OR TRUNCATE ON question_editorial.question_version_secondary_topics
FOR EACH STATEMENT EXECUTE FUNCTION question_editorial.guard_write();

CREATE TRIGGER taxonomy_identity_guard BEFORE UPDATE OR DELETE ON question_catalog.subjects
FOR EACH ROW EXECUTE FUNCTION question_catalog.guard_taxonomy_identity();
CREATE TRIGGER taxonomy_identity_guard BEFORE UPDATE OR DELETE ON question_catalog.subtopics
FOR EACH ROW EXECUTE FUNCTION question_catalog.guard_taxonomy_identity();
CREATE TRIGGER zz_version_taxonomy_guard AFTER INSERT OR UPDATE OF primary_subtopic_id, status ON question_catalog.question_versions
FOR EACH ROW EXECUTE FUNCTION question_editorial.guard_primary_taxonomy();
CREATE TRIGGER zz_secondary_version_guard AFTER INSERT OR UPDATE OR DELETE ON question_editorial.question_version_secondary_topics
FOR EACH ROW EXECUTE FUNCTION question_editorial.guard_version_child();
CREATE TRIGGER zz_taxonomy_secondary_guard AFTER INSERT OR UPDATE OF version_id, subtopic_id ON question_editorial.question_version_secondary_topics
FOR EACH ROW EXECUTE FUNCTION question_editorial.guard_secondary_taxonomy();

GRANT SELECT ON question_catalog.subjects, question_catalog.subtopics, question_editorial.question_version_secondary_topics
  TO ensinamath_editor;
GRANT SELECT (id, deactivated_at) ON question_catalog.subjects TO ensinamath_editor_exec;
GRANT SELECT (id, subject_id, deactivated_at) ON question_catalog.subtopics TO ensinamath_editor_exec;
GRANT SELECT (version_id, subtopic_id) ON question_editorial.question_version_secondary_topics TO ensinamath_editor_exec;
GRANT EXECUTE ON FUNCTION question_editorial.require_active_subtopic(text) TO ensinamath_editor_exec;

RESET ROLE;
