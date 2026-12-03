-- Run once per database as its provisioning administrator, before the ownership migration.
-- Login passwords are assigned separately by the administrator.
-- Use provision-question-ingestion-roles.sql for the separate ingestion roles.
DO $provision$
DECLARE
  role_name text;
  login_roles constant text[] := ARRAY[
    'ensinamath_migrator', 'ensinamath_editor', 'ensinamath_read', 'ensinamath_grading'
  ];
  execution_roles constant text[] := ARRAY[
    'ensinamath_owner', 'ensinamath_editor_exec', 'ensinamath_read_exec', 'ensinamath_grading_exec'
  ];
  managed_roles constant text[] := login_roles || execution_roles;
BEGIN
  PERFORM pg_catalog.set_config('search_path', 'pg_catalog, pg_temp', true);
  PERFORM pg_catalog.set_config('createrole_self_grant', '', true);
  PERFORM pg_catalog.pg_advisory_xact_lock(1742401);

  FOREACH role_name IN ARRAY managed_roles LOOP
    IF NOT EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = role_name) THEN
      EXECUTE format('CREATE ROLE %I %s NOINHERIT NOSUPERUSER NOBYPASSRLS NOCREATEROLE NOCREATEDB NOREPLICATION',
        role_name, CASE WHEN role_name = ANY(login_roles) THEN 'LOGIN' ELSE 'NOLOGIN' END);
    END IF;

    IF EXISTS (SELECT FROM pg_catalog.pg_roles
      WHERE rolname = role_name AND (rolcanlogin <> (role_name = ANY(login_roles))
        OR rolinherit OR rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb OR rolreplication
        OR rolconnlimit <> -1 OR rolvaliduntil IS NOT NULL))
      OR EXISTS (SELECT FROM pg_catalog.pg_db_role_setting s JOIN pg_catalog.pg_roles r ON r.oid = s.setrole
        WHERE r.rolname = role_name) THEN
      RAISE EXCEPTION 'Incompatible role attributes or settings for %', role_name;
    END IF;
  END LOOP;

  IF EXISTS (
    SELECT FROM pg_catalog.pg_auth_members m
    JOIN pg_catalog.pg_roles granted ON granted.oid = m.roleid
    JOIN pg_catalog.pg_roles member ON member.oid = m.member
    JOIN pg_catalog.pg_roles grantor ON grantor.oid = m.grantor
    WHERE (granted.rolname = ANY(managed_roles) OR member.rolname = ANY(managed_roles)
        OR grantor.rolname = ANY(managed_roles))
      AND NOT ((member.rolname = 'ensinamath_migrator'
        AND (granted.rolname = ANY(execution_roles) OR granted.rolname = 'ensinamath_ingest_exec')
        AND m.set_option AND NOT m.inherit_option AND NOT m.admin_option
        AND (grantor.rolsuper OR grantor.rolname = current_user))
        -- PostgreSQL 17 assigns ADMIN without SET or INHERIT to the role creator.
        OR (granted.rolname = ANY(managed_roles) AND member.rolname = current_user
          AND member.rolcreaterole AND grantor.oid = 10 AND m.admin_option
          AND NOT m.set_option AND NOT m.inherit_option))
  ) OR EXISTS (
    SELECT FROM pg_catalog.pg_auth_members m
    WHERE m.member = 'ensinamath_migrator'::regrole
    GROUP BY m.roleid HAVING count(*) > 1
  ) THEN
    RAISE EXCEPTION 'Incompatible EnsinaMath role membership graph';
  END IF;

  IF EXISTS (
    SELECT FROM pg_catalog.pg_roles r
    WHERE r.rolname = ANY(managed_roles) AND (
      has_database_privilege(r.oid, current_database(), 'CREATE,TEMP WITH GRANT OPTION,CONNECT WITH GRANT OPTION')
      -- Managed Supabase requires ordinary PUBLIC TEMP for its services.
      OR (has_database_privilege(r.oid, current_database(), 'TEMP')
        AND (current_setting('ensinamath.allow_public_temp', true) IS DISTINCT FROM 'on'
          OR EXISTS (
            SELECT FROM pg_catalog.pg_database d
            CROSS JOIN LATERAL pg_catalog.aclexplode(d.datacl) a
            JOIN pg_catalog.pg_roles grantee ON grantee.oid = a.grantee
            WHERE d.datname = current_database() AND a.privilege_type = 'TEMPORARY'
              AND pg_has_role(r.oid, grantee.oid, 'USAGE')
          )))
      OR EXISTS (
        SELECT FROM pg_catalog.pg_namespace n
        WHERE has_schema_privilege(r.oid, n.oid, 'CREATE,USAGE WITH GRANT OPTION')
          AND NOT (r.rolname = 'ensinamath_owner' AND n.nspowner = 'ensinamath_owner'::regrole
            AND n.nspname IN ('question_catalog', 'question_editorial', 'question_grading',
              'challenge_admin', 'challenge_access'))
      ))
  ) THEN
    RAISE EXCEPTION 'Incompatible database or schema administration privileges for EnsinaMath roles';
  END IF;

  IF EXISTS (
    SELECT FROM pg_catalog.pg_shdepend d JOIN pg_catalog.pg_roles r ON r.oid = d.refobjid
    WHERE d.refclassid = 'pg_catalog.pg_authid'::regclass AND d.deptype = 'o'
      AND (r.rolname = ANY(login_roles || execution_roles[2:4])
        OR (r.rolname = 'ensinamath_owner' AND d.dbid = 0))
  ) OR EXISTS (
    SELECT FROM pg_catalog.pg_shdepend d
    CROSS JOIN LATERAL pg_catalog.pg_identify_object(d.classid, d.objid, d.objsubid) i
    WHERE d.dbid = (SELECT oid FROM pg_catalog.pg_database WHERE datname = current_database())
      AND d.refclassid = 'pg_catalog.pg_authid'::regclass AND d.deptype = 'o'
      AND d.refobjid = 'ensinamath_owner'::regrole
      AND coalesce(i.schema, i.name, '') NOT IN
        ('question_catalog', 'question_editorial', 'question_grading', 'challenge_admin', 'challenge_access')
  ) THEN
    RAISE EXCEPTION 'Unexpected ownership for EnsinaMath roles';
  END IF;

  FOREACH role_name IN ARRAY execution_roles LOOP
    IF NOT EXISTS (SELECT FROM pg_catalog.pg_auth_members
      WHERE roleid = role_name::regrole AND member = 'ensinamath_migrator'::regrole) THEN
      EXECUTE format('GRANT %I TO ensinamath_migrator WITH SET TRUE, INHERIT FALSE, ADMIN FALSE', role_name);
    END IF;
  END LOOP;

  EXECUTE format('GRANT CONNECT ON DATABASE %I TO ensinamath_migrator, ensinamath_editor, ensinamath_read, ensinamath_grading',
    current_database());
END
$provision$;
