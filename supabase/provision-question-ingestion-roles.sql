-- Run as the provisioning administrator before the ingestion migration in the target database.
-- Assign the importer password separately. The importer never inherits an executor role.
DO $provision$
DECLARE
  role_name text;
  managed_roles constant text[] := ARRAY['ensinamath_ingest', 'ensinamath_ingest_exec'];
BEGIN
  PERFORM pg_catalog.set_config('search_path', 'pg_catalog, pg_temp', true);
  PERFORM pg_catalog.set_config('createrole_self_grant', '', true);
  PERFORM pg_catalog.pg_advisory_xact_lock(1742401);

  FOREACH role_name IN ARRAY managed_roles LOOP
    IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = role_name) THEN
      EXECUTE format('CREATE ROLE %I %s NOINHERIT NOSUPERUSER NOBYPASSRLS NOCREATEROLE NOCREATEDB NOREPLICATION',
        role_name, CASE WHEN role_name = 'ensinamath_ingest' THEN 'LOGIN' ELSE 'NOLOGIN' END);
    END IF;
    IF EXISTS (SELECT FROM pg_roles WHERE rolname = role_name AND (
        rolcanlogin <> (role_name = 'ensinamath_ingest') OR rolinherit OR rolsuper OR rolbypassrls
        OR rolcreaterole OR rolcreatedb OR rolreplication OR rolconnlimit <> -1 OR rolvaliduntil IS NOT NULL))
      OR EXISTS (SELECT FROM pg_db_role_setting WHERE setrole = role_name::regrole) THEN
      RAISE EXCEPTION 'Incompatible role attributes or settings for %', role_name;
    END IF;
  END LOOP;

  IF EXISTS (
    SELECT FROM pg_auth_members m JOIN pg_roles granted ON granted.oid = m.roleid
    JOIN pg_roles member ON member.oid = m.member JOIN pg_roles grantor ON grantor.oid = m.grantor
    WHERE (granted.rolname = ANY(managed_roles) OR member.rolname = ANY(managed_roles)
        OR grantor.rolname = ANY(managed_roles))
      AND NOT ((member.rolname = 'ensinamath_migrator' AND granted.rolname = 'ensinamath_ingest_exec'
        AND m.set_option AND NOT m.inherit_option AND NOT m.admin_option
        AND (grantor.rolsuper OR grantor.rolname = current_user))
        -- PostgreSQL 17 assigns ADMIN without SET or INHERIT to the role creator.
        OR (granted.rolname = ANY(managed_roles) AND member.rolname = current_user
          AND member.rolcreaterole AND grantor.oid = 10 AND m.admin_option
          AND NOT m.set_option AND NOT m.inherit_option))
  ) OR (SELECT count(*) FROM pg_auth_members WHERE member = 'ensinamath_migrator'::regrole
    AND roleid = 'ensinamath_ingest_exec'::regrole) > 1 THEN
    RAISE EXCEPTION 'Incompatible ingestion role membership graph';
  END IF;

  IF EXISTS (SELECT FROM pg_roles r
    WHERE r.rolname = ANY(managed_roles) AND (
      has_database_privilege(r.oid, current_database(), 'CREATE,TEMP WITH GRANT OPTION,CONNECT WITH GRANT OPTION')
      -- Managed Supabase requires ordinary PUBLIC TEMP for its services.
      OR (has_database_privilege(r.oid, current_database(), 'TEMP')
        AND (current_setting('ensinamath.allow_public_temp', true) IS DISTINCT FROM 'on'
          OR EXISTS (
            SELECT FROM pg_database d CROSS JOIN LATERAL aclexplode(d.datacl) a
            JOIN pg_roles grantee ON grantee.oid = a.grantee
            WHERE d.datname = current_database() AND a.privilege_type = 'TEMPORARY'
              AND pg_has_role(r.oid, grantee.oid, 'USAGE')
          )))
      OR EXISTS (SELECT FROM pg_namespace n WHERE has_schema_privilege(r.oid, n.oid, 'CREATE,USAGE WITH GRANT OPTION'))))
    OR EXISTS (SELECT FROM pg_shdepend d
      WHERE d.refclassid = 'pg_authid'::regclass AND d.deptype = 'o'
        AND (d.refobjid = 'ensinamath_ingest'::regrole OR (d.refobjid = 'ensinamath_ingest_exec'::regrole
          AND (d.dbid = 0 OR (d.dbid = (SELECT oid FROM pg_database WHERE datname = current_database())
            AND NOT EXISTS (SELECT FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
              WHERE d.classid = 'pg_proc'::regclass AND d.objid = p.oid
                AND n.nspname = 'question_editorial' AND p.proname = 'import_draft' AND p.prokind = 'f'
                AND p.pronargs = 2 AND p.proargtypes[0] = 'jsonb'::regtype AND p.proargtypes[1] = 'text'::regtype)
            AND NOT EXISTS (SELECT FROM pg_default_acl a WHERE d.classid = 'pg_default_acl'::regclass
              AND a.oid = d.objid AND a.defaclnamespace = 0 AND a.defaclrole = d.refobjid
              AND a.defaclacl::text[] = CASE a.defaclobjtype
                WHEN 'f' THEN ARRAY['ensinamath_ingest_exec=X/ensinamath_ingest_exec']
                WHEN 'T' THEN ARRAY['ensinamath_ingest_exec=U/ensinamath_ingest_exec'] END)))))) THEN
    RAISE EXCEPTION 'Incompatible ingestion role administration privileges or ownership';
  END IF;

  IF NOT EXISTS (SELECT FROM pg_auth_members WHERE member = 'ensinamath_migrator'::regrole
    AND roleid = 'ensinamath_ingest_exec'::regrole) THEN
    GRANT ensinamath_ingest_exec TO ensinamath_migrator WITH SET TRUE, INHERIT FALSE, ADMIN FALSE;
  END IF;
  EXECUTE format('GRANT CONNECT ON DATABASE %I TO ensinamath_ingest', current_database());
END
$provision$;
