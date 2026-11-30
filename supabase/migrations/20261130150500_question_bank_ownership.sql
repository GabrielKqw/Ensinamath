-- Privileged handoff. Provision the dedicated roles first, then apply this file with the administrator.
-- Global here means this database and these creators, including when a new schema is introduced.
ALTER DEFAULT PRIVILEGES FOR ROLE ensinamath_owner, ensinamath_editor_exec, ensinamath_read_exec,
  ensinamath_grading_exec, ensinamath_migrator REVOKE EXECUTE ON ROUTINES FROM PUBLIC;
ALTER DEFAULT PRIVILEGES FOR ROLE ensinamath_owner, ensinamath_editor_exec, ensinamath_read_exec,
  ensinamath_grading_exec, ensinamath_migrator REVOKE USAGE ON TYPES FROM PUBLIC;

DO $ownership$
DECLARE
  data_schemas constant text[] := ARRAY[
    'question_catalog', 'question_editorial', 'question_grading', 'challenge_admin'
  ];
  object record;
BEGIN
  PERFORM pg_catalog.set_config('search_path', 'pg_catalog, pg_temp', true);
  IF (SELECT count(*) FROM pg_namespace WHERE nspname = ANY(data_schemas)) <> 4
    OR (SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = ANY(data_schemas) AND c.relkind = 'r') <> 10 THEN
    RAISE EXCEPTION 'Expected the four EnsinaMath schemas and ten legacy tables';
  END IF;

  IF EXISTS (
    SELECT FROM pg_catalog.pg_default_acl d
    CROSS JOIN LATERAL aclexplode(d.defaclacl) a
    WHERE d.defaclrole IN ('ensinamath_owner'::regrole, 'ensinamath_editor_exec'::regrole,
      'ensinamath_read_exec'::regrole, 'ensinamath_grading_exec'::regrole, 'ensinamath_migrator'::regrole)
      AND a.grantee <> d.defaclrole
  ) THEN
    RAISE EXCEPTION 'Unexpected default grants for EnsinaMath creators';
  END IF;

  IF EXISTS (
    SELECT FROM pg_catalog.pg_depend d
    CROSS JOIN LATERAL pg_catalog.pg_identify_object(d.classid, d.objid, d.objsubid) i
    WHERE d.deptype = 'e' AND (i.schema = ANY(data_schemas) OR
      (d.classid = 'pg_catalog.pg_namespace'::regclass AND i.name = ANY(data_schemas)))
  ) THEN
    RAISE EXCEPTION 'Unexpected extension object in the EnsinaMath schemas';
  END IF;

  FOR object IN SELECT nspname FROM pg_catalog.pg_namespace WHERE nspname = ANY(data_schemas) LOOP
    EXECUTE format('ALTER SCHEMA %I OWNER TO ensinamath_owner', object.nspname);
  END LOOP;

  -- ALTER TABLE also transfers dependent indexes, row types, TOAST and owned sequences.
  FOR object IN
    SELECT n.nspname, c.relname
    FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = ANY(data_schemas) AND c.relkind = 'r'
  LOOP
    EXECUTE format('ALTER TABLE %I.%I OWNER TO ensinamath_owner', object.nspname, object.relname);
  END LOOP;

  FOR object IN
    SELECT n.nspname, p.proname, pg_get_function_identity_arguments(p.oid) AS arguments
    FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = ANY(data_schemas)
  LOOP
    EXECUTE format('ALTER ROUTINE %I.%I(%s) OWNER TO ensinamath_owner',
      object.nspname, object.proname, object.arguments);
  END LOOP;
END
$ownership$;

CREATE SCHEMA challenge_access AUTHORIZATION ensinamath_owner;

REVOKE ALL ON SCHEMA question_catalog, question_editorial, question_grading, challenge_admin, challenge_access
  FROM PUBLIC, anon, authenticated, service_role, ensinamath_migrator, ensinamath_editor, ensinamath_read,
  ensinamath_grading, ensinamath_editor_exec, ensinamath_read_exec, ensinamath_grading_exec;
REVOKE ALL ON ALL TABLES IN SCHEMA question_catalog, question_editorial, question_grading, challenge_admin
  FROM PUBLIC, anon, authenticated, service_role, ensinamath_migrator, ensinamath_editor, ensinamath_read,
  ensinamath_grading, ensinamath_editor_exec, ensinamath_read_exec, ensinamath_grading_exec;
REVOKE ALL ON ALL ROUTINES IN SCHEMA question_catalog, question_editorial, question_grading, challenge_admin
  FROM PUBLIC, anon, authenticated, service_role, ensinamath_migrator, ensinamath_editor, ensinamath_read,
  ensinamath_grading, ensinamath_editor_exec, ensinamath_read_exec, ensinamath_grading_exec;

-- Table revocations do not clear grants made on individual columns.
DO $acl$
DECLARE
  data_schemas constant text[] := ARRAY[
    'question_catalog', 'question_editorial', 'question_grading', 'challenge_admin', 'challenge_access'
  ];
BEGIN
  IF EXISTS (
    WITH private_schemas AS (SELECT * FROM pg_catalog.pg_namespace WHERE nspname = ANY(data_schemas)),
    object_acls(owner, acl) AS (
      SELECT nspowner, nspacl FROM private_schemas
      UNION ALL SELECT c.relowner, c.relacl FROM pg_catalog.pg_class c JOIN private_schemas n ON n.oid = c.relnamespace
      UNION ALL SELECT c.relowner, a.attacl FROM pg_catalog.pg_attribute a
        JOIN pg_catalog.pg_class c ON c.oid = a.attrelid JOIN private_schemas n ON n.oid = c.relnamespace
      UNION ALL SELECT p.proowner, p.proacl FROM pg_catalog.pg_proc p JOIN private_schemas n ON n.oid = p.pronamespace
    )
    SELECT FROM object_acls o CROSS JOIN LATERAL pg_catalog.aclexplode(o.acl) g WHERE g.grantee <> o.owner
  ) THEN
    RAISE EXCEPTION 'Unexpected remaining grants in the EnsinaMath schemas';
  END IF;
END
$acl$;

-- The CLI already provisioned the ledger while applying migrations 1–5.
GRANT USAGE ON SCHEMA supabase_migrations TO ensinamath_migrator;
GRANT SELECT (version), INSERT (version, name, statements)
  ON supabase_migrations.schema_migrations TO ensinamath_migrator;
