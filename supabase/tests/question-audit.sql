SET LOCAL search_path = tap, pg_catalog, pg_temp;
SELECT plan(43);

SELECT throws_ok($$UPDATE question_editorial.content_assets SET object_key = 'outro.png'
  WHERE id = md5('asset-3')::uuid$$, '23514', 'asset_storage_identity_frozen',
  'chave de armazenamento é imutável antes da revisão');

SELECT throws_ok($$UPDATE question_catalog.question_versions SET math_reviewed_at = 'infinity'
  WHERE id = md5('version-1')::uuid$$, '23514', NULL, 'rejeita instante infinito como data de revisão');

INSERT INTO question_editorial.question_duplicate_candidates
  (question_low_id, question_high_id, reason, status, reviewer_ref, reviewed_at)
VALUES ('editorial-1', 'editorial-2', 'Triagem', 'distinct', 'Revisor', now()),
       ('editorial-1', 'editorial-3', 'Triagem', 'pending', NULL, NULL),
       ('editorial-2', 'editorial-3', 'Triagem', 'pending', NULL, NULL);

SELECT lives_ok($$SELECT question_editorial.consolidate_questions(
  'editorial-1', 'editorial-3', 'editorial-1', 'Revisor')$$, 'consolida equivalentes revisados');
SELECT throws_ok($$SELECT question_editorial.consolidate_questions(
  'editorial-2', 'editorial-3', 'editorial-2', 'Revisor')$$, '23514', 'duplicate_distinct_conflicts_with_group',
  'impede merge indireto de identidades já marcadas como distintas');
SELECT throws_ok($$INSERT INTO question_catalog.questions (id) VALUES ('editorial-10');
  INSERT INTO question_editorial.question_duplicate_candidates (question_low_id, question_high_id, reason, status)
  VALUES ('editorial-1', 'editorial-10', 'Triagem', 'pending');
  SELECT question_editorial.consolidate_questions('editorial-1','editorial-10','editorial-1','Revisor');
  INSERT INTO question_editorial.question_duplicate_candidates
    (question_low_id, question_high_id, reason, status, reviewer_ref, reviewed_at)
  VALUES ('editorial-10', 'editorial-3', 'Triagem', 'distinct', 'Revisor', now())$$,
  '23514', 'duplicate_distinct_conflicts_with_group', 'impede decisão distinta dentro de um grupo consolidado');

SELECT lives_ok($$SELECT challenge_admin.has_conflicting_use(
  'editorial-1', md5('day-0')::uuid, DATE '5874897-12-31', true, DATE '2026-11-30')$$,
  'verificação de repetição aceita todo o domínio de datas finitas');

SELECT is(question_editorial.canonical_id('editorial-3'), 'editorial-1',
  'merge rejeitado mantém a raiz anterior');
SELECT is((SELECT status FROM question_editorial.question_duplicate_candidates
  WHERE question_low_id = 'editorial-2' AND question_high_id = 'editorial-3'),
  'pending', 'merge rejeitado preserva a decisão anterior');

DO $$
BEGIN
  PERFORM question_editorial.approve_version(id) FROM question_catalog.question_versions
  WHERE question_id IN ('editorial-4', 'editorial-5', 'editorial-6', 'editorial-7', 'editorial-8', 'editorial-9');
END;
$$;

SELECT throws_ok($$INSERT INTO question_catalog.question_alternatives
  VALUES (md5('version-4')::uuid, 'option-1', 1, '[{"kind":"text","text":"Alterada"}]')
  ON CONFLICT (version_id, id) DO UPDATE SET content = excluded.content$$,
  '23514', 'version_child_frozen', 'ON CONFLICT protege alternativa congelada');
SELECT throws_ok($$MERGE INTO question_grading.question_answers a
  USING (VALUES (md5('version-4')::uuid)) AS target(id) ON a.version_id = target.id
  WHEN MATCHED THEN UPDATE SET solution = '[{"kind":"text","text":"Alterada"}]'$$,
  '23514', 'version_child_frozen', 'MERGE protege resolução congelada');
SELECT throws_ok($$UPDATE question_catalog.question_alternatives
  SET content = '[{"kind":"text","text":"Alterada"}]'
  WHERE version_id IN (md5('version-1')::uuid, md5('version-4')::uuid)$$,
  '23514', 'version_child_frozen', 'escrita em lote falha ao encontrar versão congelada');
SELECT is((SELECT content -> 0 ->> 'text' FROM question_catalog.question_alternatives
  WHERE version_id = md5('version-1')::uuid AND position = 1),
  'Alternativa', 'falha do lote também desfaz alterações no rascunho');

INSERT INTO challenge_admin.daily_challenge_items (id, challenge_id, version_id, question_id, difficulty)
SELECT md5('audit-10:' || question_id)::uuid, md5('day-10')::uuid, id, question_id, difficulty
FROM question_catalog.question_versions WHERE question_id IN ('editorial-4','editorial-5','editorial-6');

SELECT is(challenge_admin.has_conflicting_use('editorial-4', md5('other')::uuid,
  d.challenge_date + delta, true, d.challenge_date), expected, 'repetição com distância ' || delta || ' dia(s)')
FROM challenge_admin.daily_challenges d CROSS JOIN
  (VALUES (0, true), (99, true), (100, false), (101, false), (-99, true), (-100, false), (-101, false)) AS edges(delta, expected)
WHERE d.id = md5('day-10')::uuid;
SELECT is(challenge_admin.has_conflicting_use('editorial-4', md5('other')::uuid,
  d.challenge_date, false, d.challenge_date), false, 'comparação entre publicações ignora rascunho')
FROM challenge_admin.daily_challenges d WHERE d.id = md5('day-10')::uuid;
SELECT is(challenge_admin.has_conflicting_use('editorial-4', d.id,
  d.challenge_date, true, d.challenge_date), false, 'revalidação não conflita com a própria composição')
FROM challenge_admin.daily_challenges d WHERE d.id = md5('day-10')::uuid;

SELECT lives_ok($$SELECT challenge_admin.publish_challenge(md5('day-10')::uuid)$$, 'fecha composição futura');
SELECT is(challenge_admin.has_conflicting_use('editorial-4', md5('other')::uuid,
  d.challenge_date, false, d.challenge_date - 1), true, 'publicação futura já ocupa a janela')
FROM challenge_admin.daily_challenges d WHERE d.id = md5('day-10')::uuid;
SELECT lives_ok($$SELECT challenge_admin.withdraw_challenge(md5('day-10')::uuid, 'Auditoria')$$, 'retira composição futura');
SELECT is(challenge_admin.has_conflicting_use('editorial-4', md5('other')::uuid,
  d.challenge_date, true, d.challenge_date - 1), false, 'retirada futura libera a reserva antes da data')
FROM challenge_admin.daily_challenges d WHERE d.id = md5('day-10')::uuid;
SELECT is(challenge_admin.has_conflicting_use('editorial-4', md5('other')::uuid,
  d.challenge_date, true, d.challenge_date), true, 'retirada passou a contar como uso a partir da data lógica')
FROM challenge_admin.daily_challenges d WHERE d.id = md5('day-10')::uuid;

SET LOCAL TimeZone = 'Asia/Tokyo';
SELECT is(challenge_admin.logical_date_at('2026-12-01 02:59:59.999999+00'), DATE '2026-11-30',
  'um microssegundo antes da meia-noite em São Paulo');
SELECT is(challenge_admin.logical_date_at('2026-12-01 03:00:00+00'), DATE '2026-12-01',
  'meia-noite em São Paulo independe do fuso da sessão');

INSERT INTO challenge_admin.daily_challenge_items (id, challenge_id, version_id, question_id, difficulty)
SELECT md5('audit-0:' || question_id)::uuid, md5('day-0')::uuid, id, question_id, difficulty
FROM question_catalog.question_versions WHERE question_id IN ('editorial-7','editorial-8','editorial-9');
SELECT lives_ok($$SELECT challenge_admin.publish_challenge(md5('day-0')::uuid);
  INSERT INTO question_editorial.question_duplicate_candidates (question_low_id, question_high_id, reason, status)
  VALUES ('editorial-7','editorial-8','Triagem','pending');
  SELECT question_editorial.consolidate_questions('editorial-7','editorial-8','editorial-7','Revisor')$$,
  'consolida par em composição ativa');
SELECT is((SELECT status FROM challenge_admin.daily_challenges WHERE id = md5('day-0')::uuid),
  'withdrawn', 'consolidação retira desafio ativo incompatível');

SELECT lives_ok($$UPDATE question_editorial.content_assets SET permission_status = 'permitted',
  permission_evidence = 'Ficha', provenance_reviewer_ref = 'Revisor', provenance_reviewed_at = now()
  WHERE id = md5('asset-3')::uuid;
  SELECT question_editorial.withdraw_asset(md5('asset-3')::uuid, 'Autorização retirada')$$,
  'retira recurso previamente autorizado');
SELECT throws_ok($$UPDATE question_catalog.question_versions SET statement =
  jsonb_build_array(jsonb_build_object('kind','image','assetId',md5('asset-3')::uuid,'alt','Figura'))
  WHERE id = md5('version-1')::uuid;
  SELECT question_editorial.approve_version(md5('version-1')::uuid)$$,
  '23514', 'content_asset_ineligible', 'rejeita referência introduzida depois da retirada do recurso');

SELECT throws_ok($$SET LOCAL ROLE service_role; SELECT question_editorial.lock_writes()$$,
  '42501', NULL, 'papel de API falha ao invocar rotina privada');
SELECT throws_ok($$SET LOCAL ROLE authenticated; SET LOCAL session_replication_role = 'replica'$$,
  '42501', NULL, 'papel autenticado não pode desativar triggers via replicação');
SELECT ok(NOT EXISTS (
  SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname IN ('question_catalog','question_editorial','question_grading','challenge_admin')
    AND NOT ('search_path=pg_catalog, pg_temp' = ANY(coalesce(p.proconfig, ARRAY[]::text[])))
), 'rotinas privadas usam search_path restrito');
SELECT ok(NOT EXISTS (
  SELECT 1 FROM pg_proc p CROSS JOIN LATERAL aclexplode(coalesce((
    SELECT defaclacl FROM pg_default_acl WHERE defaclrole = p.proowner
      AND defaclnamespace = 0 AND defaclobjtype = 'f'
  ), acldefault('f', p.proowner))) AS acl
  WHERE p.oid = 'question_editorial.approve_version(uuid)'::regprocedure
    AND acl.grantee = 0 AND acl.privilege_type = 'EXECUTE'
), 'criação pelo proprietário do produto exclui EXECUTE padrão de PUBLIC');
SELECT is(challenge_access.project_content(
  '[{"kind":"table","headers":["A","B"],"rows":[["1"]]}]', false), NULL::jsonb,
  'projeção rejeita linha com largura diferente do cabeçalho');
SELECT is(challenge_access.project_content(
  '[{"kind":"table","headers":[],"rows":[]}]', true), NULL::jsonb,
  'projeção rejeita tabela sem cabeçalho');
SELECT is(challenge_access.project_content(
  '[{"kind":"table","headers":["A"],"rows":[]}]', false),
  '[{"kind":"table","headers":["A"],"rows":[]}]'::jsonb,
  'projeção preserva cabeçalho válido sem linhas');
SELECT throws_ok($$SELECT question_editorial.validate_content(
  '[{"kind":"table","headers":["A","B"],"rows":[["1"]]}]', false)$$, '23514', 'content_block_invalid',
  'validação editorial rejeita linha com largura diferente do cabeçalho');
SELECT throws_ok($$SELECT question_editorial.validate_content(
  '[{"kind":"table","headers":[],"rows":[]}]', true)$$, '23514', 'content_block_invalid',
  'validação editorial rejeita tabela sem cabeçalho');
SELECT throws_ok($$SELECT question_editorial.validate_content(
  '[{"kind":"table","headers":["A"],"rows":[[{"text":"1"}]]}]', false)$$, '23514', 'content_block_invalid',
  'validação editorial rejeita célula que não é texto');
SELECT lives_ok($$SELECT question_editorial.validate_content(
  '[{"kind":"table","headers":["A","B"],"rows":[["1","2"]]},{"kind":"table","headers":["A"],"rows":[]}]', false)$$,
  'validação editorial aceita as tabelas que a projeção entrega');
SELECT * FROM finish();
ROLLBACK;
\echo ensinamath-pgtap-complete
