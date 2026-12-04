import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { Client } from "pg";
import { requireLocal } from "../check-local-db-network.mjs";

const provision = readFileSync(new URL("../../supabase/provision-question-bank-roles.sql", import.meta.url), "utf8");
const provisionIngestion = readFileSync(new URL("../../supabase/provision-question-ingestion-roles.sql", import.meta.url), "utf8");
const logins = ["ensinamath_migrator", "ensinamath_editor", "ensinamath_read", "ensinamath_grading", "ensinamath_ingest"];
const owners = ["ensinamath_owner", "ensinamath_editor_exec", "ensinamath_read_exec", "ensinamath_grading_exec",
  "ensinamath_ingest_exec"];
const privateSchemas = ["question_catalog", "question_editorial", "question_grading", "challenge_admin", "challenge_access"];
const blocked = ["public", "anon", "authenticated", "service_role", ...logins, ...owners.slice(1)];
const sqlNames = (names) => names.map((name) => `'${name}'`).join(", ");
const schemas = sqlNames(privateSchemas);
const rows = async (client, sql, params) => (await client.query(sql, params)).rows;
export const editorialEntries = [
  "question_editorial.approve_version(uuid)",
  "question_editorial.consolidate_questions(text, text, text, text)",
  "question_editorial.withdraw_version(uuid, text)",
  "question_editorial.withdraw_support(uuid, text)",
  "question_editorial.withdraw_asset(uuid, text)",
  "question_editorial.revoke_source(uuid, text)",
  "challenge_admin.publish_challenge(uuid)",
  "challenge_admin.withdraw_challenge(uuid, text)",
  "question_editorial.confirm_equivalence(text, text, text, text)",
  "challenge_admin.calendar_inventory()",
  "challenge_admin.inspect_plan(jsonb)",
  "challenge_admin.reserve_plan(jsonb)",
  "challenge_admin.revise_reservation(uuid, date, date)",
];
const readEntry = "challenge_access.read_today()";
const gradeEntry = "challenge_access.grade_item(uuid, text)";
const importEntry = "question_editorial.import_draft(jsonb, text)";
const entryOwners = new Map([
  ...editorialEntries.map((entry) => [entry, owners[1]]),
  [readEntry, owners[2]], [gradeEntry, owners[3]], [importEntry, owners[4]],
]);
const expectedGrants = new Map();
const expect = (object, privilege, ...roles) => {
  const grants = expectedGrants.get(object) ?? [];
  expectedGrants.set(object, [...grants, ...roles.map((role) => `ensinamath_${role}:${privilege}`)].sort());
};

for (const schema of privateSchemas.slice(0, 4)) expect(schema, "USAGE", "editor", "editor_exec");
for (const schema of ["question_catalog", "question_editorial", "challenge_admin"]) {
  expect(schema, "USAGE", "read_exec", "grading_exec");
}
expect("question_grading", "USAGE", "grading_exec");
expect("challenge_access", "USAGE", "read", "grading", "read_exec", "grading_exec");
for (const entry of editorialEntries) expect(entry, "EXECUTE", "editor", "owner");
expect(readEntry, "EXECUTE", "read");
expect(gradeEntry, "EXECUTE", "grading");
expect(importEntry, "EXECUTE", "ingest");
expect("question_editorial", "USAGE", "ingest");
for (const schema of ["question_catalog", "question_editorial", "question_grading"]) expect(schema, "USAGE", "ingest_exec");

for (const helper of [
  "question_editorial.lock_writes()", "question_editorial.canonical_id(text)",
  "question_editorial.has_pending_duplicate(text)",
  "question_editorial.verified_permission(text, text, text, timestamp with time zone)",
  "question_editorial.validate_content(jsonb, boolean)",
  "question_editorial.validate_version(question_catalog.question_versions)",
  "question_editorial.body_references_asset(jsonb, uuid)",
  "question_editorial.require_active_subtopic(text)",
  "challenge_admin.validate_item(challenge_admin.daily_challenge_items, date)",
  "challenge_admin.logical_date()", "challenge_admin.logical_date_at(timestamp with time zone)",
  "challenge_admin.has_conflicting_use(text, uuid, date, boolean, date)",
  "challenge_admin.withdraw_version_challenges(uuid, timestamp with time zone, text)",
  "challenge_admin.equivalent_roots()",
  "challenge_admin.has_equivalent_use(text, uuid, date, date, text)",
  "challenge_admin.version_issue(uuid)",
]) expect(helper, "EXECUTE", "editor_exec");
for (const helper of [
  "question_editorial.lock_writes()",
  "question_editorial.verified_permission(text, text, text, timestamp with time zone)",
  "question_editorial.validate_content(jsonb, boolean)",
  "question_editorial.require_active_subtopic(text)",
]) expect(helper, "EXECUTE", "ingest_exec");
for (const helper of [
  "challenge_admin.logical_date_at(timestamp with time zone)", "challenge_access.eligible_items(date)",
  "challenge_access.project_content(jsonb, boolean)",
]) expect(helper, "EXECUTE", "read_exec", "grading_exec");

for (const [table, editorial, updates, runtime, reading, grading] of [
  ["question_catalog.questions", "id canonical_question_id", "canonical_question_id", "id canonical_question_id"],
  ["question_catalog.question_versions", "*", "status withdrawn_at withdrawal_reason", "id status supporting_text_id", "statement subject subtopic primary_subtopic_id"],
  ["question_catalog.question_alternatives", "version_id position content", "", "version_id id", "position content"],
  ["question_grading.question_answers", "version_id solution", "", "", "", "version_id correct_alternative_id solution"],
  ["question_editorial.question_sources", "version_id permission_status permission_evidence provenance_reviewer_ref provenance_reviewed_at",
    "permission_status", "version_id permission_status", "kind author source_name institution exam_name exam_year phase original_reference official_url"],
  ["question_editorial.supporting_texts", "id content permission_status permission_evidence provenance_reviewer_ref provenance_reviewed_at withdrawn_at",
    "withdrawn_at withdrawal_reason", "id withdrawn_at permission_status", "content source_label source_url"],
  ["question_editorial.content_assets", "id visibility permission_status permission_evidence provenance_reviewer_ref provenance_reviewed_at withdrawn_at",
    "withdrawn_at withdrawal_reason", "id visibility permission_status withdrawn_at mime_type width height source_label source_url"],
  ["question_editorial.question_duplicate_candidates", "question_low_id question_high_id status reason reviewer_ref", "status reviewer_ref reviewed_at reason", "question_low_id question_high_id status"],
  ["challenge_admin.daily_challenges", "id challenge_date status published_at", "status published_at withdrawn_at withdrawal_reason challenge_date", "id challenge_date status"],
  ["challenge_admin.daily_challenge_items", "*", "", "id challenge_id version_id question_id difficulty"],
  ["question_catalog.subjects", "id label deactivated_at"],
  ["question_catalog.subtopics", "id subject_id label deactivated_at", "", "", "id subject_id"],
  ["question_editorial.question_version_secondary_topics", "version_id subtopic_id"],
]) {
  expect(table, "SELECT", "editor");
  for (const [columns, privilege, roles] of [
    [editorial, "SELECT", ["editor_exec"]], [updates, "UPDATE", ["editor_exec"]],
    [runtime, "SELECT", ["read_exec", "grading_exec"]], [reading, "SELECT", ["read_exec"]], [grading, "SELECT", ["grading_exec"]],
  ]) {
    if (columns === "*") expect(table, privilege, ...roles);
    else if (columns) {
      for (const column of columns.split(" ")) {
        expect(`${table}.${column === "position" ? '"position"' : column}`, privilege, ...roles);
      }
    }
  }
}

for (const [table, columns] of [
  ["question_editorial.question_duplicate_candidates", "question_low_id question_high_id reason status reviewer_ref reviewed_at"],
  ["challenge_admin.daily_challenges", "id challenge_date status"],
  ["challenge_admin.daily_challenge_items", "id challenge_id version_id question_id difficulty"],
]) {
  for (const column of columns.split(" ")) expect(`${table}.${column}`, "INSERT", "editor_exec");
}
expect("challenge_admin.daily_challenges", "DELETE", "editor_exec");
expect("challenge_admin.daily_challenge_items", "DELETE", "editor_exec");

for (const [table, common, selectOnly = "", insertOnly = ""] of [
  ["question_catalog.questions", "id ingest_key"],
  ["question_catalog.question_versions", "id question_id version_no difficulty statement content_format supporting_text_id status math_reviewer_ref math_reviewed_at math_review_evidence primary_subtopic_id math_review_methods", "", "subject subtopic"],
  ["question_catalog.question_alternatives", "version_id id position content"],
  ["question_grading.question_answers", "version_id correct_alternative_id solution"],
  ["question_editorial.question_sources", "version_id kind author source_name institution exam_name exam_year phase original_reference official_url document_reference document_pages document_sha256 permission_evidence provenance_reviewer_ref provenance_reviewed_at", "", "import_batch_ref permission_status"],
  ["question_editorial.supporting_texts", "id content content_format source_label source_url permission_status permission_evidence provenance_reviewer_ref provenance_reviewed_at", "withdrawn_at"],
  ["question_editorial.content_assets", "id visibility storage_kind object_key mime_type width height sha256 source_label source_url permission_status permission_evidence provenance_reviewer_ref provenance_reviewed_at", "withdrawn_at"],
  ["question_editorial.question_version_secondary_topics", "version_id subtopic_id position"],
  ["question_catalog.subjects", "", "id label deactivated_at"],
  ["question_catalog.subtopics", "", "id subject_id label deactivated_at"],
]) {
  for (const [columns, privilege] of [[`${common} ${selectOnly}`, "SELECT"], [`${common} ${insertOnly}`, "INSERT"]]) {
    for (const column of columns.split(" ").filter(Boolean)) {
      expect(`${table}.${column === "position" ? '"position"' : column}`, privilege, "ingest_exec");
    }
  }
}

async function rollback(client, exercise) {
  await client.query("BEGIN");
  try {
    await exercise();
  } finally {
    await client.query("ROLLBACK");
  }
}

export async function verifyQuestionBankLogin(admin, query, user) {
  const endpoint = "current_database() AS db, inet_server_port() AS port, pg_postmaster_start_time()::text AS started";
  assert.deepEqual((await query(`SELECT session_user AS login, current_user AS role, ${endpoint}`)).rows,
    await rows(admin, `SELECT $1::text AS login, $1::text AS role, ${endpoint}`, [user]));
}

export async function connectQuestionBankLogin(admin, destination) {
  const client = new Client({ ...destination, application_name: "ensinamath-operational",
    query_timeout: 5000, connectionTimeoutMillis: 5000 });
  client.on("error", () => {});
  try {
    await client.connect();
    await verifyQuestionBankLogin(admin, (sql) => client.query(sql), destination.user);
    return client;
  } catch {
    await client.end();
    requireLocal(false, "A sessão operacional não confirmou o destino e a identidade esperados.");
  }
}

export async function provisionQuestionBankRoles(admin, destination, existing) {
  if (!existing) {
    for (const [setup, message] of [
      ["CREATE ROLE ensinamath_editor LOGIN CREATEDB", /Incompatible role attributes/],
      ["CREATE ROLE ensinamath_editor LOGIN NOINHERIT; GRANT pg_read_all_data TO ensinamath_editor", /membership graph/],
      ["CREATE ROLE ensinamath_owner NOLOGIN NOINHERIT; GRANT ensinamath_owner TO anon", /membership graph/],
      [`CREATE ROLE ensinamath_editor LOGIN NOINHERIT;
        GRANT CONNECT ON DATABASE ${admin.database} TO ensinamath_editor WITH GRANT OPTION`, /administration privileges/],
    ]) {
      await rollback(admin, async () => {
        await admin.query(setup);
        await assert.rejects(admin.query(provision), { message });
      });
    }
    console.log("Provisionamento: 4 cenários incompatíveis rejeitados atomicamente.");
  }
  await admin.query(provision);
  await admin.query(provision);
  await admin.query(provisionIngestion);
  await admin.query(provisionIngestion);
  const passwords = existing
    ? Object.fromEntries(existing.map(({ user, password }) => [user, password]))
    : Object.fromEntries(logins.map((user) => [user, randomBytes(32).toString("hex")]));
  for (const user of existing ? [] : logins) {
    const [{ sql }] = await rows(admin, "SELECT format('ALTER ROLE %I PASSWORD %L', $1::text, $2::text) AS sql",
      [user, passwords[user]]);
    await admin.query(sql);
  }
  return logins.map((user) => ({ ...destination, user, password: passwords[user] }));
}

export async function verifyIngestionProvisioning(admin) {
  await admin.query(provisionIngestion);
}

export async function questionBankInventory(admin) {
  const objects = await rows(admin, `
    WITH schemas AS (SELECT * FROM pg_namespace WHERE nspname IN (${schemas})),
    objects(category, name, owner, acl, acl_kind) AS (
      SELECT 'schema', nspname::text, nspowner, nspacl, 'n' FROM schemas
      UNION ALL SELECT c.relkind::text, format('%I.%I', n.nspname, c.relname), c.relowner, c.relacl,
        CASE WHEN c.relkind = 'S' THEN 's' ELSE 'r' END
        FROM pg_class c JOIN schemas n ON n.oid = c.relnamespace
      UNION ALL SELECT 'column', format('%I.%I.%I', n.nspname, c.relname, a.attname), c.relowner, a.attacl, 'c'
        FROM pg_attribute a JOIN pg_class c ON c.oid = a.attrelid JOIN schemas n ON n.oid = c.relnamespace
        WHERE a.attnum > 0 AND NOT a.attisdropped AND a.attacl IS NOT NULL
      UNION ALL SELECT 'routine', format('%I.%I(%s)', n.nspname, p.proname, oidvectortypes(p.proargtypes)),
        p.proowner, p.proacl, 'f' FROM pg_proc p JOIN schemas n ON n.oid = p.pronamespace
      UNION ALL SELECT 'type', format('%I.%I', n.nspname, t.typname), t.typowner, t.typacl, 'T'
        FROM pg_type t JOIN schemas n ON n.oid = t.typnamespace
    )
    SELECT category, name, owner::regrole::text,
      ARRAY(SELECT (CASE WHEN a.grantee = 0 THEN 'PUBLIC' ELSE a.grantee::regrole::text END)
        || ':' || a.privilege_type || CASE WHEN a.is_grantable THEN '*' ELSE '' END
        FROM aclexplode(coalesce(acl, acldefault(acl_kind::"char", owner))) a
        WHERE a.grantee <> owner ORDER BY 1) AS grants
    FROM objects ORDER BY category, name`);
  const defaults = await rows(admin, `
    SELECT d.defaclrole::regrole::text AS creator, coalesce(n.nspname, '*') AS scope,
      d.defaclobjtype AS kind, d.defaclacl::text[] AS acl
    FROM pg_default_acl d LEFT JOIN pg_namespace n ON n.oid = d.defaclnamespace ORDER BY 1, 2, 3`);
  const roles = await rows(admin, `
    SELECT rolname AS name, rolcanlogin AS login, rolinherit AS inherit, rolsuper AS superuser,
      rolbypassrls AS bypassrls, rolcreaterole AS createrole, rolcreatedb AS createdb, rolreplication AS replication
    FROM pg_roles WHERE rolname IN (${sqlNames([...logins, ...owners, ...blocked.slice(1, 4)])}) ORDER BY 1`);
  const memberships = await rows(admin, `
    SELECT member::regrole::text AS member, roleid::regrole::text AS role, grantor::regrole::text AS grantor,
      set_option AS set, inherit_option AS inherit, admin_option AS admin
    FROM pg_auth_members ORDER BY 1, 2, 3`);
  const shared = await rows(admin, `
    SELECT 'database' AS object, datdba::regrole::text AS owner, datacl::text[] AS acl
    FROM pg_database WHERE datname = current_database()
    UNION ALL SELECT nspname, nspowner::regrole::text, nspacl::text[] FROM pg_namespace
    WHERE nspname NOT IN (${schemas}) AND nspname NOT LIKE 'pg_temp_%' AND nspname NOT LIKE 'pg_toast_temp_%'
    ORDER BY 1`);
  return { objects, defaults, roles, memberships, shared };
}

export function reportInventory(label, { objects, defaults, roles, memberships, shared }) {
  const counts = Object.groupBy(objects, ({ category }) => category);
  console.log(`Inventário ${label}: ${Object.entries(counts).map(([kind, entries]) => `${kind}=${entries.length}`).join(", ")}.`);
  console.log(`  Donos do produto: ${[...new Set(objects.map(({ owner }) => owner))].join(", ")}.`);
  console.log(`  ACLs externas nas categorias: ${Object.entries(Object.groupBy(objects.filter(({ grants }) => grants.length),
    ({ category }) => category)).map(([kind, entries]) => `${kind}=${entries.length} (${[...new Set(entries.flatMap(({ grants }) => grants))]})`)
    .join(", ") || "nenhuma"}.`);
  console.log(`  Defaults: ${JSON.stringify(defaults)}.`);
  console.log(`  Banco e schemas compartilhados: ${JSON.stringify(shared)}.`);
  console.log(`  Atributos: ${JSON.stringify(roles)}.`);
  console.log(`  Associações: ${JSON.stringify(memberships.filter(({ member, role }) =>
    [...logins, ...owners, ...blocked.slice(1, 4)].some((name) => name === member || name === role)))}.`);
}

export async function questionBankData(admin) {
  const tables = (await questionBankInventory(admin)).objects.filter(({ category }) => category === "r");
  const data = [];
  for (const { name } of tables) {
    data.push([name, await rows(admin, `SELECT to_jsonb(record)::text AS row FROM ${name} AS record ORDER BY 1`)]);
  }
  return data;
}

export async function questionBankDefinitions(admin) {
  return rows(admin, `
    SELECT 'constraint' AS kind, c.conrelid::regclass::text AS relation, c.conname AS name, pg_get_constraintdef(c.oid) AS definition
    FROM pg_constraint c JOIN pg_namespace n ON n.oid = c.connamespace WHERE n.nspname IN (${schemas})
    UNION ALL SELECT 'index', i.indrelid::regclass::text, c.relname, pg_get_indexdef(c.oid)
    FROM pg_index i JOIN pg_class c ON c.oid = i.indexrelid JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname IN (${schemas})
    UNION ALL SELECT 'trigger', t.tgrelid::regclass::text, t.tgname, pg_get_triggerdef(t.oid)
    FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname IN (${schemas}) AND NOT t.tgisinternal
    UNION ALL SELECT 'routine', n.nspname, p.oid::regprocedure::text, pg_get_functiondef(p.oid)
    FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname IN (${schemas})
    ORDER BY 1, 2, 3`);
}

export async function testQuestionBankPrivileges(admin, destinations, inventory, label) {
  const counts = {};
  const check = async (category, name, exercise) => {
    try {
      await exercise();
    } catch (error) {
      const code = /^[0-9A-Z]{5}$/.test(error.code ?? "") ? ` (${error.code})` : "";
      const mismatch = error instanceof assert.AssertionError ? `\n${error.message.slice(0, 1800)}` : "";
      requireLocal(false, `Privilégios ${label}: ${name}${code}.${mismatch}`);
    }
    counts[category] = (counts[category] ?? 0) + 1;
  };
  const { objects, roles, memberships } = inventory;
  const checkTaxonomySession = (client, role) => check("taxonomia em sessão", role, async () => {
    const owner = role === owners[0];
    const editor = role === logins[1];
    const executor = role === owners[1];
    const readExecutor = role === owners[2];
    const importer = role === owners[4];
    const canReadTerms = owner || editor || executor || importer;
    for (const [sql, allowed] of [
      ["SELECT id, label, deactivated_at FROM question_catalog.subjects LIMIT 0", canReadTerms],
      ["SELECT id, subject_id FROM question_catalog.subtopics LIMIT 0", canReadTerms || readExecutor],
      ["SELECT id, subject_id, label, deactivated_at FROM question_catalog.subtopics LIMIT 0", canReadTerms],
      ["SELECT version_id, subtopic_id FROM question_editorial.question_version_secondary_topics LIMIT 0", canReadTerms],
      ["SELECT position FROM question_editorial.question_version_secondary_topics LIMIT 0", owner || editor || importer],
      ["SELECT primary_subtopic_id FROM question_catalog.question_versions LIMIT 0", canReadTerms || readExecutor],
      ["SELECT question_editorial.require_active_subtopic(NULL::text)", owner || executor || importer],
    ]) {
      if (allowed) await client.query(sql);
      else await assert.rejects(client.query(sql), { code: "42501" }, sql);
    }
    if (readExecutor || role === logins[2] || role === logins[3]) {
      for (const sql of [
        "SELECT * FROM question_catalog.question_versions LIMIT 0",
        "SELECT provenance_reviewer_ref FROM question_editorial.question_sources LIMIT 0",
        "SELECT correct_alternative_id, solution FROM question_grading.question_answers LIMIT 0",
      ]) await assert.rejects(client.query(sql), { code: "42501" }, sql);
    }
    const tables = await rows(client, `
      SELECT n.nspname || '.' || c.relname AS relation,
        has_table_privilege(current_user, c.oid, 'DELETE,TRUNCATE,TRIGGER,MAINTAIN')
          OR has_any_column_privilege(current_user, c.oid, 'INSERT,UPDATE,REFERENCES') AS writable,
        pg_has_role(current_user, c.relowner, 'USAGE') AS has_owner_rights
      FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE (n.nspname, c.relname) IN (('question_catalog','subjects'), ('question_catalog','subtopics'),
        ('question_editorial','question_version_secondary_topics'))
      ORDER BY 1`);
    assert.equal(tables.length, 3);
    for (const { relation, writable, has_owner_rights } of tables) {
      assert.equal(writable, owner || (importer && relation === "question_editorial.question_version_secondary_topics"), relation);
      assert.equal(has_owner_rights, owner, relation);
    }
  });
  for (const name of [...logins, ...owners]) {
    await check("atributos", name, () => {
      assert.deepEqual(roles.find((role) => role.name === name), {
        name, login: logins.includes(name), inherit: false, superuser: false, bypassrls: false,
        createrole: false, createdb: false, replication: false,
      });
    });
  }
  await check("catálogo", "grafo completo dos papéis operacionais", () => {
    const managed = [...logins, ...owners];
    const edges = memberships.filter(({ member, role, grantor }) =>
      managed.includes(member) || managed.includes(role) || managed.includes(grantor));
    assert.deepEqual(edges.map(({ grantor, ...edge }) => {
      assert.equal(grantor, "supabase_admin");
      return edge;
    }), owners.toSorted().map((role) => ({ member: logins[0], role, set: true, inherit: false, admin: false })));
  });
  await check("catálogo", "CONNECT efetivo sem TEMP, CREATE ou delegação", async () => {
    assert.deepEqual(await rows(admin, `
      SELECT role FROM unnest($1::text[]) AS role
      WHERE has_database_privilege(role, current_database(), 'CONNECT')
      ORDER BY role`, [[...logins, ...owners, ...blocked.slice(0, 4)]]),
    logins.toSorted().map((role) => ({ role })));
    assert.deepEqual(await rows(admin, `
      SELECT role FROM unnest($1::text[]) AS role
      WHERE has_database_privilege(role, current_database(), 'TEMP,CREATE,CONNECT WITH GRANT OPTION')`,
    [[...logins, ...owners, ...blocked.slice(0, 4)]]), []);
  });
  await check("catálogo", "configuração de replicação indisponível aos papéis do produto", async () => {
    assert.deepEqual(await rows(admin, `
      SELECT role FROM unnest($1::text[]) AS role
      WHERE has_parameter_privilege(role, 'session_replication_role', 'SET,ALTER SYSTEM')`,
    [[...logins, ...owners]]), []);
  });
  await check("catálogo", "ownership, dependências, RLS e modo das rotinas", async () => {
    assert.equal(objects.filter(({ category }) => category === "schema").length, 5);
    assert.equal(objects.filter(({ category }) => category === "r").length, 13);
    assert.equal(objects.filter(({ category }) => category === "routine").length, 50);
    for (const { category, name, owner, grants } of objects) {
      assert.equal(owner, entryOwners.get(name) ?? owners[0], name);
      if (category !== "type") assert.deepEqual(grants.toSorted(), expectedGrants.get(name) ?? [], name);
    }
    assert.ok([...expectedGrants.keys()].every((name) => objects.some((object) => object.name === name)));
    const definerFunctions = await rows(admin, `
      SELECT format('%I.%I(%s)', n.nspname, p.proname, oidvectortypes(p.proargtypes)) AS name
      FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
      WHERE n.nspname IN (${schemas}) AND p.prosecdef`);
    assert.deepEqual(definerFunctions.map(({ name }) => name).sort(), [...entryOwners.keys()].sort());
    assert.deepEqual(await rows(admin, `
      SELECT relname FROM pg_class WHERE relnamespace IN (SELECT oid FROM pg_namespace WHERE nspname IN (${schemas}))
        AND (relrowsecurity OR relforcerowsecurity)
      UNION ALL SELECT proname FROM pg_proc WHERE pronamespace IN (SELECT oid FROM pg_namespace WHERE nspname IN (${schemas}))
        AND (provolatile <> 'v' AND prosecdef
          OR NOT coalesce('search_path=pg_catalog, pg_temp' = ANY(proconfig), false))
      UNION ALL SELECT relname FROM pg_class
        WHERE oid IN (SELECT reltoastrelid FROM pg_class WHERE relnamespace IN
          (SELECT oid FROM pg_namespace WHERE nspname IN (${schemas}))) AND relowner <> 'ensinamath_owner'::regrole`), []);
  });

  await check("catálogo", "testemunha do cluster disponível ao login de ingestão", async () => {
    assert.deepEqual(await rows(admin, `SELECT has_function_privilege($1, 'pg_catalog.pg_control_system()', 'EXECUTE') AS access,
      has_function_privilege($1, 'pg_catalog.pg_control_system()', 'EXECUTE WITH GRANT OPTION') AS delegation`,
    [logins[4]]), [{ access: true, delegation: false }]);
  });

  for (const role of blocked) {
    await check("ACL efetiva", role, async () => {
      const actual = await rows(admin, `
        WITH ns AS (SELECT oid, nspname FROM pg_namespace WHERE nspname IN (${schemas}))
        SELECT nspname::text AS name, privilege FROM ns
        CROSS JOIN unnest(ARRAY['USAGE','CREATE']) AS privilege WHERE has_schema_privilege($1, oid, privilege)
        UNION ALL SELECT format('%I.%I', n.nspname, c.relname), privilege FROM pg_class c JOIN ns n ON n.oid = c.relnamespace
          CROSS JOIN unnest(ARRAY['SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER','MAINTAIN']) privilege
          WHERE c.relkind = 'r' AND has_table_privilege($1, c.oid, privilege)
        UNION ALL SELECT format('%I.%I.%I', n.nspname, c.relname, a.attname), privilege
          FROM pg_class c JOIN ns n ON n.oid = c.relnamespace JOIN pg_attribute a ON a.attrelid = c.oid
          CROSS JOIN unnest(ARRAY['SELECT','INSERT','UPDATE','REFERENCES']) privilege
          WHERE c.relkind = 'r' AND a.attnum > 0 AND NOT a.attisdropped
            AND has_column_privilege($1, c.oid, a.attnum, privilege) AND NOT has_table_privilege($1, c.oid, privilege)
        UNION ALL SELECT format('%I.%I(%s)', n.nspname, p.proname, oidvectortypes(p.proargtypes)), 'EXECUTE'
          FROM pg_proc p JOIN ns n ON n.oid = p.pronamespace WHERE has_function_privilege($1, p.oid, 'EXECUTE')`, [role]);
      const expected = [...expectedGrants].flatMap(([name, grants]) => grants
        .filter((grant) => grant.startsWith(`${role}:`)).map((grant) => `${name}:${grant.split(":")[1]}`));
      for (const [name, owner] of entryOwners) if (owner === role) expected.push(`${name}:EXECUTE`);
      assert.deepEqual(actual.map(({ name, privilege }) => `${name}:${privilege}`).sort(), expected.sort());
    });
  }
  for (const { user, ...destination } of destinations) {
    const client = new Client({ ...destination, user, application_name: "ensinamath-privileges", query_timeout: 5000 });
    client.on("error", () => {});
    try {
      await check("conexões", user, async () => {
        await client.connect();
        assert.deepEqual(await rows(client, `SELECT session_user AS session_user, current_user AS current_user,
          current_database() AS db, inet_server_port() AS port, pg_postmaster_start_time()::text AS start`),
        (await rows(admin, `SELECT $1::text AS session_user, $1::text AS current_user,
          current_database() AS db, inet_server_port() AS port, pg_postmaster_start_time()::text AS start`, [user])));
        console.log(`  session_user=${user}, current_user=${user}`);
      });
      await checkTaxonomySession(client, user);
      const migrator = user === logins[0];
      for (const role of [...owners, ...logins, "anon", "authenticated", "service_role", "supabase_admin", "pg_read_all_data"]) {
        if (role === user) continue;
        await check("SET ROLE", `${user} -> ${role}`, async () => {
          if (migrator && owners.includes(role)) {
            try {
              await client.query(`SET ROLE ${role}`);
              assert.deepEqual(await rows(client, "SELECT session_user AS login, current_user AS active"),
                [{ login: user, active: role }]);
              console.log(`  session_user=${user}, current_user=${role}`);
              await checkTaxonomySession(client, role);
            } finally {
              await client.query("RESET ROLE");
            }
          } else {
            await assert.rejects(client.query(`SET ROLE ${role}`), { code: "42501" });
          }
        });
      }
      for (const sql of [
        ...(user === logins[1] ? [] : ["SELECT * FROM question_catalog.questions"]),
        "INSERT INTO question_catalog.questions (id) VALUES ('forbidden')",
        "UPDATE question_catalog.questions SET id = 'forbidden'", "DELETE FROM question_catalog.questions",
        "TRUNCATE question_catalog.questions",
        ...(user === logins[1] ? [] : editorialEntries.map((entry) => {
          const [name, signature] = entry.split("(");
          const argumentsSql = signature.slice(0, -1).split(", ").filter(Boolean).map((type) => `NULL::${type}`);
          return `SELECT ${name}(${argumentsSql.join(", ")})`;
        })),
        ...(user === logins[2] ? [] : ["SELECT challenge_access.read_today()"]),
        ...(user === logins[3] ? [] : ["SELECT challenge_access.grade_item(NULL, NULL)"]),
        ...(user === logins[4] ? [] : ["SELECT question_editorial.import_draft(NULL, NULL)"]),
        "SELECT challenge_access.eligible_items(DATE '2026-11-30')",
        "SELECT challenge_access.project_content('[]'::jsonb, false)",
        "SELECT challenge_admin.logical_date_at(TIMESTAMPTZ '2026-11-30 12:00:00+00')",
        "SELECT question_editorial.canonical_id('forbidden')",
        "SELECT question_editorial.check_duplicate_confirmation()",
        "CREATE SCHEMA forbidden", "CREATE TEMP TABLE forbidden (id int)", "CREATE TABLE public.forbidden (id int)",
        "CREATE TABLE challenge_access.forbidden (id int)", "CREATE ROLE forbidden", "CREATE DATABASE forbidden",
        "GRANT ensinamath_owner TO ensinamath_read", "SET SESSION AUTHORIZATION supabase_admin",
        "ALTER TABLE supabase_migrations.schema_migrations ADD COLUMN forbidden int",
        "DELETE FROM supabase_migrations.schema_migrations", "SELECT name FROM supabase_migrations.schema_migrations",
      ]) {
        await check("operações negadas", `${user}: ${sql}`,
          () => assert.rejects(client.query(sql), { code: "42501" }));
      }
      await check("histórico", user, async () => {
        const query = client.query("SELECT version FROM supabase_migrations.schema_migrations ORDER BY version");
        if (migrator) assert.ok((await query).rowCount >= 6);
        else await assert.rejects(query, { code: "42501" });
      });
      await check("DDL efetiva", user, async () => {
        const canCreate = `SELECT nspname FROM pg_namespace WHERE has_schema_privilege(current_user, oid, 'CREATE') ORDER BY 1`;
        assert.deepEqual(await rows(client, canCreate), []);
        if (migrator) {
          try {
            for (const role of owners) {
              await client.query(`SET ROLE ${role}`);
              assert.deepEqual(await rows(client, canCreate), role === owners[0]
                ? privateSchemas.toSorted().map((nspname) => ({ nspname })) : []);
              await assert.rejects(client.query("CREATE SCHEMA forbidden"), { code: "42501" });
            }
          } finally {
            await client.query("RESET ROLE");
          }
        }
      });
    } finally {
      await client.end();
    }
  }

  for (const creator of [...owners, logins[0]]) {
    await check("defaults por criador", creator, () => rollback(admin, async () => {
      // Temporary test-only grant to exercise global defaults outside the product schemas.
      await admin.query(`GRANT CREATE ON DATABASE ${admin.database} TO ${creator}; SET LOCAL ROLE ${creator}`);
      await admin.query(`CREATE SCHEMA privilege_probe;
        CREATE TABLE privilege_probe.sample (id int);
        CREATE VIEW privilege_probe.view_sample AS SELECT id FROM privilege_probe.sample;
        CREATE SEQUENCE privilege_probe.sequence_sample;
        CREATE TYPE privilege_probe.type_sample AS ENUM ('sample');
        CREATE FUNCTION privilege_probe.function_sample() RETURNS integer LANGUAGE sql AS 'SELECT 1';
        RESET ROLE`);
      assert.deepEqual(await rows(admin, `
        SELECT role FROM unnest(ARRAY[${sqlNames(blocked)}]) AS role WHERE role <> $1 AND (
          has_schema_privilege(role, 'privilege_probe', 'USAGE,CREATE')
          OR has_table_privilege(role, 'privilege_probe.sample', 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN')
          OR has_table_privilege(role, 'privilege_probe.view_sample', 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN')
          OR has_sequence_privilege(role, 'privilege_probe.sequence_sample', 'USAGE,SELECT,UPDATE')
          OR has_type_privilege(role, 'privilege_probe.type_sample', 'USAGE')
          OR has_function_privilege(role, 'privilege_probe.function_sample()', 'EXECUTE'))`, [creator]), []);
    }));
  }
  console.log(`Privilégios ${label}: ${JSON.stringify(counts)}.`);
}
