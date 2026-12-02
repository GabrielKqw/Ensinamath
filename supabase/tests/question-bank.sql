BEGIN;
SET LOCAL search_path = tap, pg_catalog, pg_temp;
SELECT plan(171);

SELECT has_table('question_catalog', 'questions', 'existe questions');
SELECT has_table('question_catalog', 'question_versions', 'existe question_versions');
SELECT has_table('question_catalog', 'question_alternatives', 'existe question_alternatives');
SELECT has_table('question_grading', 'question_answers', 'existe question_answers');
SELECT has_table('question_editorial', 'question_sources', 'existe question_sources');
SELECT has_table('question_editorial', 'supporting_texts', 'existe supporting_texts');
SELECT has_table('question_editorial', 'content_assets', 'existe content_assets');
SELECT has_table('question_editorial', 'question_duplicate_candidates', 'existe question_duplicate_candidates');
SELECT has_table('challenge_admin', 'daily_challenges', 'existe daily_challenges');
SELECT has_table('challenge_admin', 'daily_challenge_items', 'existe daily_challenge_items');
SELECT has_table('question_catalog', 'subjects', 'existe subjects');
SELECT has_table('question_catalog', 'subtopics', 'existe subtopics');
SELECT has_table('question_editorial', 'question_version_secondary_topics', 'existe question_version_secondary_topics');

CREATE TEMP TABLE expected_question_tables (schema_name text, table_name text, columns text, pk text);
INSERT INTO pg_temp.expected_question_tables VALUES
  ('question_catalog', 'questions',
    'id:text canonical_question_id:text? ingest_key:text? created_at:timestamptz', 'id'),
  ('question_catalog', 'question_versions',
    'id:uuid question_id:text version_no:integer difficulty:text subject:text subtopic:text statement:jsonb content_format:smallint supporting_text_id:uuid? status:text created_at:timestamptz math_reviewer_ref:text? math_reviewed_at:timestamptz? math_review_evidence:text? withdrawn_at:timestamptz? withdrawal_reason:text? primary_subtopic_id:text math_review_methods:text[]?', 'id'),
  ('question_catalog', 'question_alternatives',
    'version_id:uuid id:text position:smallint content:jsonb', 'version_id,id'),
  ('question_grading', 'question_answers',
    'version_id:uuid correct_alternative_id:text solution:jsonb', 'version_id'),
  ('question_editorial', 'question_sources',
    'version_id:uuid kind:text author:text? source_name:text? institution:text? exam_name:text? exam_year:integer? phase:text? original_reference:text? official_url:text? document_reference:text? document_pages:integer[]? document_sha256:bytea? import_batch_ref:text? permission_status:text permission_evidence:text? provenance_reviewer_ref:text? provenance_reviewed_at:timestamptz?', 'version_id'),
  ('question_editorial', 'supporting_texts',
    'id:uuid content:jsonb content_format:smallint source_label:text source_url:text? permission_status:text permission_evidence:text? provenance_reviewer_ref:text? provenance_reviewed_at:timestamptz? withdrawn_at:timestamptz? withdrawal_reason:text?', 'id'),
  ('question_editorial', 'content_assets',
    'id:uuid visibility:text storage_kind:text object_key:text mime_type:text width:integer height:integer sha256:bytea source_label:text source_url:text? permission_status:text permission_evidence:text? provenance_reviewer_ref:text? provenance_reviewed_at:timestamptz? withdrawn_at:timestamptz? withdrawal_reason:text?', 'id'),
  ('question_editorial', 'question_duplicate_candidates',
    'question_low_id:text question_high_id:text reason:text status:text created_at:timestamptz reviewer_ref:text? reviewed_at:timestamptz?', 'question_low_id,question_high_id'),
  ('challenge_admin', 'daily_challenges',
    'id:uuid challenge_date:date status:text created_at:timestamptz published_at:timestamptz? withdrawn_at:timestamptz? withdrawal_reason:text?', 'id'),
  ('challenge_admin', 'daily_challenge_items',
    'id:uuid challenge_id:uuid version_id:uuid question_id:text difficulty:text', 'id'),
  ('question_catalog', 'subjects', 'id:text label:text deactivated_at:timestamptz?', 'id'),
  ('question_catalog', 'subtopics', 'id:text subject_id:text label:text deactivated_at:timestamptz?', 'id'),
  ('question_editorial', 'question_version_secondary_topics', 'version_id:uuid subtopic_id:text position:smallint', 'version_id,subtopic_id');

SELECT is((
  SELECT string_agg(a.attname || ':' ||
      replace(format_type(a.atttypid, a.atttypmod), 'timestamp with time zone', 'timestamptz') ||
      CASE WHEN a.attnotnull THEN '' ELSE '?' END, ' ' ORDER BY a.attnum)
  FROM pg_catalog.pg_attribute AS a
  WHERE a.attrelid = to_regclass(format('%I.%I', e.schema_name, e.table_name))
    AND a.attnum > 0 AND NOT a.attisdropped
), e.columns, 'campos, tipos e nulabilidade de ' || e.table_name)
FROM pg_temp.expected_question_tables AS e ORDER BY e.table_name;

SELECT col_is_pk(e.schema_name::name, e.table_name::name, string_to_array(e.pk, ',')::name[],
  'chave primária de ' || e.table_name)
FROM pg_temp.expected_question_tables AS e ORDER BY e.table_name;

SELECT is((
  SELECT count(*)::integer
  FROM pg_catalog.pg_class AS c
  JOIN pg_catalog.pg_namespace AS n ON n.oid = c.relnamespace
  WHERE c.relkind IN ('r', 'p')
    AND n.nspname IN (SELECT schema_name FROM pg_temp.expected_question_tables)
), 13, 'os quatro schemas contêm exatamente treze tabelas');

SELECT ok(NOT EXISTS (
  SELECT 1 FROM pg_catalog.pg_namespace AS n
  CROSS JOIN (VALUES ('public'), ('anon'), ('authenticated'), ('service_role')) AS r(role_name)
  WHERE n.nspname IN (SELECT schema_name FROM pg_temp.expected_question_tables)
    AND has_schema_privilege(r.role_name, n.oid, 'USAGE, CREATE')
), 'papéis públicos não têm privilégios nos quatro schemas');

SELECT ok(NOT EXISTS (
  SELECT 1 FROM pg_temp.expected_question_tables AS e
  CROSS JOIN (VALUES ('public'), ('anon'), ('authenticated'), ('service_role')) AS r(role_name)
  CROSS JOIN LATERAL (SELECT to_regclass(format('%I.%I', e.schema_name, e.table_name)) AS id) AS t
  WHERE has_table_privilege(r.role_name, t.id, 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER, MAINTAIN')
    OR has_any_column_privilege(r.role_name, t.id, 'SELECT, INSERT, UPDATE, REFERENCES')
), 'papéis públicos não têm privilégios nas tabelas ou colunas');

SELECT is_empty(format('SELECT 1 FROM %I.%I LIMIT 1', e.schema_name, e.table_name),
  'migração não insere dados em ' || e.table_name)
FROM pg_temp.expected_question_tables AS e WHERE e.table_name NOT IN ('subjects', 'subtopics') ORDER BY e.table_name;
SELECT is((SELECT count(*)::integer FROM question_catalog.subjects WHERE deactivated_at IS NULL),
  17, 'migração carrega os assuntos ativos');
SELECT is((SELECT count(*)::integer FROM question_catalog.subtopics WHERE deactivated_at IS NULL),
  111, 'migração carrega os subassuntos ativos');

CREATE FUNCTION pg_temp.rejects(command text, expected_state text, expected_object text, description text)
RETURNS text LANGUAGE plpgsql AS $$
DECLARE
  actual_state text;
  actual_constraint text;
  actual_column text;
BEGIN
  BEGIN
    EXECUTE command;
  EXCEPTION WHEN OTHERS THEN
    GET STACKED DIAGNOSTICS actual_state = RETURNED_SQLSTATE,
      actual_constraint = CONSTRAINT_NAME, actual_column = COLUMN_NAME;
    RETURN tap.is(actual_state || ':' || coalesce(nullif(actual_constraint, ''), actual_column),
      expected_state || ':' || expected_object, description);
  END;
  RETURN tap.fail(description || ' (a escrita foi aceita)');
END;
$$;

SELECT lives_ok($$
  INSERT INTO question_catalog.questions (id, ingest_key, created_at)
    VALUES ('Z', 'lote:Z', now()), ('a', NULL, now()), ('b', NULL, now());
  INSERT INTO question_editorial.question_duplicate_candidates (question_low_id, question_high_id, reason, status)
    VALUES ('Z', 'b', 'Triagem', 'pending');
  SELECT question_editorial.consolidate_questions('Z', 'b', 'Z', 'Revisor');

  INSERT INTO question_editorial.supporting_texts (id, content, content_format, source_label, permission_status,
    permission_evidence, provenance_reviewer_ref, provenance_reviewed_at)
    VALUES ('00000000-0000-0000-0000-000000000001', '[{"kind":"text","text":"Apoio"}]', 1, 'Interna', 'permitted', 'Ficha', 'Revisor', now());
  INSERT INTO question_editorial.content_assets
    (id, visibility, storage_kind, object_key, mime_type, width, height, sha256, source_label, permission_status, permission_evidence)
    VALUES ('00000000-0000-0000-0000-000000000001', 'presentation', 'local', 'figura.png', 'image/png',
      1, 1, decode(repeat('ab', 32), 'hex'), 'Interna', 'permitted', 'Ficha');
  INSERT INTO question_catalog.question_versions
    (id, question_id, version_no, difficulty, subject, subtopic, statement, content_format, status, created_at, primary_subtopic_id)
    VALUES
      ('00000000-0000-0000-0000-000000000001', 'Z', 1, 'easy', 'Geometria plana', 'Áreas e perímetros',
        '[{"kind":"text","text":"Primeiro"},{"kind":"math","latex":"2"}]', 1, 'draft', now(), 'areas_and_perimeters'),
      ('00000000-0000-0000-0000-000000000002', 'Z', 2, 'medium', 'Tema', 'Subtema',
        '[{"kind":"text","text":"Revisão"}]', 1, 'draft', now(), 'areas_and_perimeters'),
      ('00000000-0000-0000-0000-000000000003', 'a', 1, 'easy', 'Tema', 'Subtema',
        '[{"kind":"text","text":"Enunciado"}]', 1, 'draft', now(), 'areas_and_perimeters');
  UPDATE question_catalog.question_versions SET supporting_text_id = '00000000-0000-0000-0000-000000000001'
    WHERE id = '00000000-0000-0000-0000-000000000001';
  INSERT INTO question_catalog.question_alternatives (version_id, id, position, content) VALUES
    ('00000000-0000-0000-0000-000000000001', 'choice-a', 1, '[{"kind":"text","text":"Opção A"}]'),
    ('00000000-0000-0000-0000-000000000001', 'choice-b', 2, '[{"kind":"text","text":"Opção B"}]'),
    ('00000000-0000-0000-0000-000000000002', 'choice-c', 1, '[{"kind":"text","text":"Outra versão"}]');
  INSERT INTO question_grading.question_answers (version_id, correct_alternative_id, solution)
    VALUES ('00000000-0000-0000-0000-000000000001', 'choice-a', '[{"kind":"text","text":"Resolução"}]');
  INSERT INTO question_editorial.question_sources (version_id, kind, permission_status, permission_evidence,
    provenance_reviewer_ref, provenance_reviewed_at)
    VALUES ('00000000-0000-0000-0000-000000000001', 'authorial', 'permitted', 'Autoria interna', 'Revisor', now());
  INSERT INTO question_editorial.question_sources (version_id, kind, exam_year, permission_status, document_sha256)
    VALUES ('00000000-0000-0000-0000-000000000002', 'external', 2024, 'unverified', decode(repeat('cd', 32), 'hex'));
  INSERT INTO question_editorial.question_duplicate_candidates
    (question_low_id, question_high_id, reason, status, created_at, reviewer_ref, reviewed_at)
    VALUES ('Z', 'a', 'Triagem', 'distinct', now(), 'Revisor', now());
  UPDATE question_catalog.question_versions SET
    status = 'approved', math_reviewer_ref = 'Revisor', math_reviewed_at = now(), math_review_evidence = 'Ficha'
    WHERE id = '00000000-0000-0000-0000-000000000001';
  INSERT INTO challenge_admin.daily_challenges (id, challenge_date, status, created_at)
    VALUES ('00000000-0000-0000-0000-000000000001', DATE '2030-01-01', 'draft', now());
  INSERT INTO challenge_admin.daily_challenge_items (id, challenge_id, version_id, question_id, difficulty)
    VALUES ('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001',
      '00000000-0000-0000-0000-000000000001', 'Z', 'easy');
$$, 'aceita vínculos, revisão com evidência, hash válido e desafio em rascunho');

SELECT is((SELECT statement -> 1 ->> 'latex' FROM question_catalog.question_versions
  WHERE id = '00000000-0000-0000-0000-000000000001'), '2', 'JSONB preserva a ordem dos blocos');

SELECT is((SELECT array_agg(id ORDER BY position) FROM question_catalog.question_alternatives
  WHERE version_id = '00000000-0000-0000-0000-000000000001'), ARRAY['choice-a', 'choice-b'],
  'posições permitem recuperar as alternativas em ordem');

SELECT has_index(s::name, t::name, i::name, string_to_array(columns, ',')::name[], 'índice ' || i)
FROM (VALUES
  ('question_catalog', 'questions', 'questions_canonical_question_id_idx', 'canonical_question_id'),
  ('question_catalog', 'question_versions', 'question_versions_supporting_text_id_idx', 'supporting_text_id'),
  ('question_catalog', 'question_alternatives', 'question_alternatives_version_position_key', 'version_id,"position"'),
  ('question_editorial', 'question_duplicate_candidates', 'question_duplicate_candidates_high_id_idx', 'question_high_id'),
  ('question_editorial', 'question_duplicate_candidates', 'question_duplicate_candidates_pending_idx', 'question_low_id,question_high_id'),
  ('challenge_admin', 'daily_challenges', 'daily_challenges_challenge_date_key', 'challenge_date'),
  ('challenge_admin', 'daily_challenge_items', 'daily_challenge_items_version_id_idx', 'version_id'),
  ('challenge_admin', 'daily_challenge_items', 'daily_challenge_items_question_challenge_idx', 'question_id,challenge_id')
) AS expected(s, t, i, columns) ORDER BY i;

SELECT is((SELECT pg_get_expr(i.indpred, i.indrelid) FROM pg_catalog.pg_index AS i
  WHERE i.indexrelid = 'question_editorial.question_duplicate_candidates_pending_idx'::regclass),
  '(status = ''pending''::text)', 'índice parcial restrito às triagens pendentes');


SELECT pg_temp.rejects($$UPDATE question_catalog.questions SET id = E' \t' WHERE id = 'b'$$,
  '23514', 'questions_id_check', 'rejeita ID de questão em branco');

SELECT pg_temp.rejects($$UPDATE question_catalog.questions SET ingest_key = E'\t' WHERE id = 'b'$$,
  '23514', 'questions_ingest_key_check', 'rejeita chave de ingestão em branco');

SELECT pg_temp.rejects($$UPDATE question_catalog.questions SET canonical_question_id = 'b' WHERE id = 'b'$$,
  '23514', 'questions_canonical_id_check', 'rejeita autorreferência canônica');

SELECT pg_temp.rejects($$UPDATE question_catalog.questions SET canonical_question_id = 'inexistente' WHERE id = 'b'$$,
  '23503', 'questions_canonical_id_fkey', 'rejeita raiz canônica inexistente');

SELECT pg_temp.rejects($$INSERT INTO question_catalog.questions (id) VALUES ('raiz-aux'), ('membro-aux');
  INSERT INTO question_editorial.question_duplicate_candidates (question_low_id, question_high_id, reason, status)
    VALUES ('membro-aux', 'raiz-aux', 'Triagem', 'pending');
  SELECT question_editorial.consolidate_questions('membro-aux', 'raiz-aux', 'raiz-aux', 'Revisor');
  DELETE FROM question_catalog.questions WHERE id = 'raiz-aux'$$,
  '23503', 'questions_canonical_id_fkey', 'protege a raiz canônica usada');

SELECT pg_temp.rejects($$INSERT INTO question_catalog.questions (id, ingest_key) VALUES ('c', 'lote:Z')$$,
  '23505', 'questions_ingest_key_key', 'rejeita chave de ingestão repetida');

SELECT pg_temp.rejects($$INSERT INTO question_catalog.questions (id) VALUES ('a')$$,
  '23505', 'questions_pkey', 'rejeita identidade de questão repetida');

SELECT pg_temp.rejects($$UPDATE question_catalog.question_versions SET version_no = 1 WHERE id = '00000000-0000-0000-0000-000000000002'$$,
  '23505', 'question_versions_question_version_key', 'rejeita número de versão repetido na mesma questão');

SELECT pg_temp.rejects($$UPDATE question_catalog.question_versions SET version_no = 0 WHERE id = '00000000-0000-0000-0000-000000000002'$$,
  '23514', 'question_versions_version_no_check', 'rejeita número de versão zero');

SELECT pg_temp.rejects($$UPDATE question_catalog.question_versions SET difficulty = 'expert' WHERE id = '00000000-0000-0000-0000-000000000002'$$,
  '23514', 'question_versions_difficulty_check', 'rejeita dificuldade fora do conjunto');

SELECT pg_temp.rejects($$UPDATE question_catalog.question_versions SET status = 'published' WHERE id = '00000000-0000-0000-0000-000000000002'$$,
  '23514', 'question_versions_status_check', 'rejeita estado desconhecido da versão');

SELECT pg_temp.rejects($$UPDATE question_catalog.question_versions SET subject = E'\n' WHERE id = '00000000-0000-0000-0000-000000000002'$$,
  '23514', 'question_versions_subject_check', 'rejeita tema em branco');

SELECT pg_temp.rejects($$UPDATE question_catalog.question_versions SET subtopic = ' ' WHERE id = '00000000-0000-0000-0000-000000000002'$$,
  '23514', 'question_versions_subtopic_check', 'rejeita subtema em branco');

SELECT pg_temp.rejects($$UPDATE question_catalog.question_versions SET content_format = 2 WHERE id = '00000000-0000-0000-0000-000000000002'$$,
  '23514', 'question_versions_content_format_check', 'rejeita formato de versão desconhecido');

SELECT pg_temp.rejects($$UPDATE question_catalog.question_versions SET math_reviewer_ref = NULL WHERE id = '00000000-0000-0000-0000-000000000001'$$,
  '23514', 'question_versions_math_review_check', 'rejeita aprovação sem identificação do revisor');

SELECT pg_temp.rejects($$UPDATE question_catalog.question_versions SET math_reviewed_at = NULL WHERE id = '00000000-0000-0000-0000-000000000001'$$,
  '23514', 'question_versions_math_review_check', 'rejeita aprovação sem data da revisão');

SELECT pg_temp.rejects($$UPDATE question_catalog.question_versions SET math_review_evidence = E'\t' WHERE id = '00000000-0000-0000-0000-000000000001'$$,
  '23514', 'question_versions_math_review_check', 'rejeita aprovação com evidência em branco');

SELECT pg_temp.rejects($$UPDATE question_catalog.question_versions SET status = 'withdrawn', withdrawn_at = now() WHERE id = '00000000-0000-0000-0000-000000000002'$$,
  '23514', 'question_versions_withdrawal_check', 'rejeita retirada de versão sem motivo');

SELECT pg_temp.rejects($$UPDATE question_catalog.question_versions SET status = 'withdrawn', withdrawal_reason = 'Motivo' WHERE id = '00000000-0000-0000-0000-000000000002'$$,
  '23514', 'question_versions_withdrawal_check', 'rejeita retirada de versão sem data');

SELECT pg_temp.rejects($$UPDATE question_catalog.question_versions SET subject = NULL WHERE id = '00000000-0000-0000-0000-000000000002'$$,
  '23502', 'subject', 'rejeita tema ausente');

SELECT pg_temp.rejects($$UPDATE question_catalog.question_versions SET question_id = 'inexistente' WHERE id = '00000000-0000-0000-0000-000000000002'$$,
  '23503', 'question_versions_question_id_fkey', 'rejeita versão sem questão existente');

SELECT pg_temp.rejects($$UPDATE question_catalog.question_versions SET supporting_text_id = '00000000-0000-0000-0000-000000000009' WHERE id = '00000000-0000-0000-0000-000000000002'$$,
  '23503', 'question_versions_supporting_text_id_fkey', 'rejeita texto de apoio inexistente');

SELECT pg_temp.rejects($$DELETE FROM question_editorial.supporting_texts WHERE id = '00000000-0000-0000-0000-000000000001'$$,
  '23503', 'question_versions_supporting_text_id_fkey', 'protege o apoio referenciado pela versão');

SELECT pg_temp.rejects($$INSERT INTO question_catalog.questions (id) VALUES ('dependencia');
  INSERT INTO question_catalog.question_versions (id, question_id, version_no, difficulty, subject, subtopic, statement, content_format, status, primary_subtopic_id)
  VALUES ('00000000-0000-0000-0000-000000000009', 'dependencia', 1, 'hard', 'Tema', 'Subtema', '[{}]', 1, 'draft', 'areas_and_perimeters');
  DELETE FROM question_catalog.questions WHERE id = 'dependencia'$$,
  '23503', 'question_versions_question_id_fkey', 'protege a questão referenciada pela versão');

SELECT pg_temp.rejects($$UPDATE question_catalog.question_alternatives SET position = 0 WHERE version_id = '00000000-0000-0000-0000-000000000001' AND id = 'choice-a'$$,
  '23514', 'question_alternatives_position_check', 'rejeita posição zero');

SELECT pg_temp.rejects($$UPDATE question_catalog.question_alternatives SET id = ' ' WHERE id = 'choice-b'$$,
  '23514', 'question_alternatives_id_check', 'rejeita ID de alternativa em branco');

SELECT pg_temp.rejects($$UPDATE question_catalog.question_alternatives SET position = 1 WHERE id = 'choice-b'$$,
  '23505', 'question_alternatives_version_position_key', 'rejeita posição repetida na versão');

SELECT pg_temp.rejects($$INSERT INTO question_catalog.question_alternatives VALUES ('00000000-0000-0000-0000-000000000009', 'choice-a', 1, '[{}]')$$,
  '23503', 'question_alternatives_version_id_fkey', 'rejeita alternativa sem versão existente');

SELECT pg_temp.rejects($$UPDATE question_grading.question_answers SET correct_alternative_id = 'choice-c' WHERE version_id = '00000000-0000-0000-0000-000000000001'$$,
  '23503', 'question_answers_alternative_fkey', 'rejeita gabarito de alternativa de outra versão');

SELECT pg_temp.rejects($$DELETE FROM question_catalog.question_alternatives WHERE version_id = '00000000-0000-0000-0000-000000000001' AND id = 'choice-a'$$,
  '23503', 'question_answers_alternative_fkey', 'protege a alternativa usada no gabarito');

SELECT pg_temp.rejects($$INSERT INTO question_grading.question_answers VALUES ('00000000-0000-0000-0000-000000000001', 'choice-b', '[{}]')$$,
  '23505', 'question_answers_pkey', 'rejeita dois gabaritos para a mesma versão');

SELECT pg_temp.rejects($$UPDATE question_editorial.question_sources SET kind = 'other' WHERE version_id = '00000000-0000-0000-0000-000000000001'$$,
  '23514', 'question_sources_kind_check', 'rejeita origem desconhecida');

SELECT pg_temp.rejects($$UPDATE question_editorial.question_sources SET exam_year = 2024 WHERE version_id = '00000000-0000-0000-0000-000000000001'$$,
  '23514', 'question_sources_authorial_check', 'rejeita campos de exame em origem autoral');

SELECT pg_temp.rejects($$UPDATE question_editorial.question_sources SET permission_status = 'approved' WHERE version_id = '00000000-0000-0000-0000-000000000001'$$,
  '23514', 'question_sources_permission_status_check', 'rejeita permissão de fonte desconhecida');

SELECT pg_temp.rejects($$UPDATE question_editorial.question_sources SET permission_evidence = NULL WHERE version_id = '00000000-0000-0000-0000-000000000001'$$,
  '23514', 'question_sources_permission_evidence_check', 'rejeita fonte permitida sem evidência');

SELECT pg_temp.rejects($$UPDATE question_editorial.question_sources SET document_sha256 = decode(repeat('ab', 31), 'hex') WHERE version_id = '00000000-0000-0000-0000-000000000002'$$,
  '23514', 'question_sources_document_sha256_check', 'rejeita hash de documento de tamanho inválido');

SELECT pg_temp.rejects($$INSERT INTO question_editorial.question_sources (version_id, kind, permission_status) VALUES ('00000000-0000-0000-0000-000000000001', 'external', 'unverified')$$,
  '23505', 'question_sources_pkey', 'rejeita duas fontes para a mesma versão');

SELECT pg_temp.rejects($$INSERT INTO question_editorial.question_sources (version_id, kind, permission_status) VALUES ('00000000-0000-0000-0000-000000000009', 'external', 'unverified')$$,
  '23503', 'question_sources_version_id_fkey', 'rejeita fonte sem versão existente');

SELECT pg_temp.rejects($$UPDATE question_editorial.supporting_texts SET source_label = ' ' WHERE id = '00000000-0000-0000-0000-000000000001'$$,
  '23514', 'supporting_texts_source_label_check', 'rejeita rótulo de apoio em branco');

SELECT pg_temp.rejects($$UPDATE question_editorial.supporting_texts SET content_format = 0 WHERE id = '00000000-0000-0000-0000-000000000001'$$,
  '23514', 'supporting_texts_content_format_check', 'rejeita formato de apoio desconhecido');

SELECT pg_temp.rejects($$UPDATE question_editorial.supporting_texts SET permission_status = 'approved' WHERE id = '00000000-0000-0000-0000-000000000001'$$,
  '23514', 'supporting_texts_permission_status_check', 'rejeita permissão de apoio desconhecida');

SELECT pg_temp.rejects($$UPDATE question_editorial.supporting_texts SET permission_evidence = ' ' WHERE id = '00000000-0000-0000-0000-000000000001'$$,
  '23514', 'supporting_texts_permission_evidence_check', 'rejeita apoio permitido sem evidência');

SELECT pg_temp.rejects($$UPDATE question_editorial.supporting_texts SET withdrawn_at = now() WHERE id = '00000000-0000-0000-0000-000000000001'$$,
  '23514', 'supporting_texts_withdrawal_check', 'rejeita retirada de apoio sem motivo');

SELECT pg_temp.rejects($$UPDATE question_editorial.supporting_texts SET withdrawal_reason = 'Motivo' WHERE id = '00000000-0000-0000-0000-000000000001'$$,
  '23514', 'supporting_texts_withdrawal_check', 'rejeita retirada de apoio sem data');

SELECT pg_temp.rejects($$UPDATE question_editorial.content_assets SET visibility = 'private' WHERE id = '00000000-0000-0000-0000-000000000001'$$,
  '23514', 'content_assets_visibility_check', 'rejeita visibilidade desconhecida');

SELECT pg_temp.rejects($$UPDATE question_editorial.content_assets SET storage_kind = 'remote' WHERE id = '00000000-0000-0000-0000-000000000001'$$,
  '23514', 'content_assets_storage_kind_check', 'rejeita armazenamento desconhecido');

SELECT pg_temp.rejects($$UPDATE question_editorial.content_assets SET object_key = ' ' WHERE id = '00000000-0000-0000-0000-000000000001'$$,
  '23514', 'content_assets_object_key_check', 'rejeita chave de objeto em branco');

SELECT pg_temp.rejects($$UPDATE question_editorial.content_assets SET mime_type = ' ' WHERE id = '00000000-0000-0000-0000-000000000001'$$,
  '23514', 'content_assets_mime_type_check', 'rejeita tipo MIME em branco');

SELECT pg_temp.rejects($$UPDATE question_editorial.content_assets SET width = 0 WHERE id = '00000000-0000-0000-0000-000000000001'$$,
  '23514', 'content_assets_dimensions_check', 'rejeita largura não positiva');

SELECT pg_temp.rejects($$UPDATE question_editorial.content_assets SET height = -1 WHERE id = '00000000-0000-0000-0000-000000000001'$$,
  '23514', 'content_assets_dimensions_check', 'rejeita altura não positiva');

SELECT pg_temp.rejects($$UPDATE question_editorial.content_assets SET sha256 = decode(repeat('ab', 33), 'hex') WHERE id = '00000000-0000-0000-0000-000000000001'$$,
  '23514', 'content_assets_sha256_check', 'rejeita hash de figura de tamanho inválido');

SELECT pg_temp.rejects($$UPDATE question_editorial.content_assets SET source_label = ' ' WHERE id = '00000000-0000-0000-0000-000000000001'$$,
  '23514', 'content_assets_source_label_check', 'rejeita rótulo de figura em branco');

SELECT pg_temp.rejects($$UPDATE question_editorial.content_assets SET permission_status = 'approved' WHERE id = '00000000-0000-0000-0000-000000000001'$$,
  '23514', 'content_assets_permission_status_check', 'rejeita permissão de figura desconhecida');

SELECT pg_temp.rejects($$UPDATE question_editorial.content_assets SET permission_evidence = NULL WHERE id = '00000000-0000-0000-0000-000000000001'$$,
  '23514', 'content_assets_permission_evidence_check', 'rejeita figura permitida sem evidência');

SELECT pg_temp.rejects($$UPDATE question_editorial.content_assets SET withdrawn_at = now(), withdrawal_reason = ' ' WHERE id = '00000000-0000-0000-0000-000000000001'$$,
  '23514', 'content_assets_withdrawal_check', 'rejeita retirada de figura sem motivo');

SELECT pg_temp.rejects($$UPDATE question_editorial.content_assets SET sha256 = NULL WHERE id = '00000000-0000-0000-0000-000000000001'$$,
  '23502', 'sha256', 'rejeita figura sem hash');

SELECT pg_temp.rejects($$INSERT INTO question_editorial.content_assets
    (id, visibility, storage_kind, object_key, mime_type, width, height, sha256, source_label, permission_status)
  VALUES ('00000000-0000-0000-0000-000000000002', 'solution_only', 'local', 'figura.png', 'image/png', 1, 1,
    decode(repeat('ab', 32), 'hex'), 'Interna', 'unverified')$$,
  '23505', 'content_assets_storage_object_key', 'rejeita chave de objeto repetida no mesmo armazenamento');

SELECT pg_temp.rejects($$INSERT INTO question_editorial.question_duplicate_candidates (question_low_id, question_high_id, reason, status) VALUES ('a', 'Z', 'Teste', 'pending')$$,
  '23514', 'question_duplicate_candidates_order_check', 'rejeita par invertido');

SELECT pg_temp.rejects($$INSERT INTO question_editorial.question_duplicate_candidates (question_low_id, question_high_id, reason, status) VALUES ('Z', 'Z', 'Teste', 'pending')$$,
  '23514', 'question_duplicate_candidates_order_check', 'rejeita par reflexivo');

SELECT pg_temp.rejects($$INSERT INTO question_editorial.question_duplicate_candidates (question_low_id, question_high_id, reason, status) VALUES ('Z', 'a', 'Teste', 'pending')$$,
  '23505', 'question_duplicate_candidates_pkey', 'rejeita par repetido');

SELECT pg_temp.rejects($$UPDATE question_editorial.question_duplicate_candidates SET status = 'same', reviewer_ref = NULL WHERE question_low_id = 'Z' AND question_high_id = 'a'$$,
  '23514', 'question_duplicate_candidates_review_check', 'rejeita conclusão sem revisor');

SELECT pg_temp.rejects($$UPDATE question_editorial.question_duplicate_candidates SET reviewed_at = NULL WHERE question_low_id = 'Z' AND question_high_id = 'a'$$,
  '23514', 'question_duplicate_candidates_review_check', 'rejeita conclusão sem data');

SELECT pg_temp.rejects($$UPDATE question_editorial.question_duplicate_candidates SET reason = ' ' WHERE question_low_id = 'Z' AND question_high_id = 'a'$$,
  '23514', 'question_duplicate_candidates_reason_check', 'rejeita par sem justificativa');

SELECT pg_temp.rejects($$UPDATE question_editorial.question_duplicate_candidates SET status = 'dismissed' WHERE question_low_id = 'Z' AND question_high_id = 'a'$$,
  '23514', 'question_duplicate_candidates_status_check', 'rejeita estado de triagem desconhecido');

SELECT pg_temp.rejects($$INSERT INTO question_editorial.question_duplicate_candidates (question_low_id, question_high_id, reason, status) VALUES ('A', 'Z', 'Teste', 'pending')$$,
  '23503', 'question_duplicate_candidates_low_id_fkey', 'exige a questão do lado menor');

SELECT pg_temp.rejects($$INSERT INTO question_editorial.question_duplicate_candidates (question_low_id, question_high_id, reason, status) VALUES ('Z', 'z', 'Teste', 'pending')$$,
  '23503', 'question_duplicate_candidates_high_id_fkey', 'exige a questão do lado maior');

SELECT pg_temp.rejects($$INSERT INTO challenge_admin.daily_challenges (id, challenge_date, status)
  VALUES ('00000000-0000-0000-0000-000000000002', DATE '2030-01-01', 'draft')$$,
  '23505', 'daily_challenges_challenge_date_key', 'rejeita dois desafios para a mesma data');

SELECT pg_temp.rejects($$UPDATE challenge_admin.daily_challenges SET status = 'approved' WHERE id = '00000000-0000-0000-0000-000000000001'$$,
  '23514', 'daily_challenges_status_check', 'rejeita estado de desafio desconhecido');

SELECT pg_temp.rejects($$UPDATE challenge_admin.daily_challenges SET status = 'published' WHERE id = '00000000-0000-0000-0000-000000000001'$$,
  '23514', 'daily_challenges_publication_check', 'rejeita desafio publicado sem data de publicação');

SELECT pg_temp.rejects($$UPDATE challenge_admin.daily_challenges SET status = 'withdrawn', withdrawal_reason = 'Motivo' WHERE id = '00000000-0000-0000-0000-000000000001'$$,
  '23514', 'daily_challenges_withdrawal_check', 'rejeita desafio retirado sem data de retirada');

SELECT pg_temp.rejects($$UPDATE challenge_admin.daily_challenges SET status = 'withdrawn', withdrawn_at = now() WHERE id = '00000000-0000-0000-0000-000000000001'$$,
  '23514', 'daily_challenges_withdrawal_check', 'rejeita desafio retirado sem motivo');

SELECT pg_temp.rejects($$UPDATE challenge_admin.daily_challenge_items SET difficulty = 'hard' WHERE id = '00000000-0000-0000-0000-000000000001'$$,
  '23503', 'daily_challenge_items_version_identity_fkey', 'rejeita dificuldade divergente da versão');

SELECT pg_temp.rejects($$UPDATE challenge_admin.daily_challenge_items SET question_id = 'a' WHERE id = '00000000-0000-0000-0000-000000000001'$$,
  '23503', 'daily_challenge_items_version_identity_fkey', 'rejeita questão divergente da versão');

SELECT pg_temp.rejects($$UPDATE challenge_admin.daily_challenge_items SET challenge_id = '00000000-0000-0000-0000-000000000009' WHERE id = '00000000-0000-0000-0000-000000000001'$$,
  '23503', 'daily_challenge_items_challenge_id_fkey', 'rejeita item sem desafio existente');

SELECT pg_temp.rejects($$INSERT INTO challenge_admin.daily_challenge_items VALUES ('00000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000003', 'a', 'easy')$$,
  '23505', 'daily_challenge_items_difficulty_key', 'rejeita dificuldade repetida no desafio');

SELECT pg_temp.rejects($$INSERT INTO challenge_admin.daily_challenge_items VALUES ('00000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000002', 'Z', 'medium')$$,
  '23505', 'daily_challenge_items_question_key', 'rejeita questão repetida no desafio');

SELECT pg_temp.rejects($$DELETE FROM challenge_admin.daily_challenges WHERE id = '00000000-0000-0000-0000-000000000001'$$,
  '23503', 'daily_challenge_items_challenge_id_fkey', 'protege o desafio que tem itens');

SELECT pg_temp.rejects($$UPDATE question_catalog.question_versions SET difficulty = 'hard'
  WHERE id = '00000000-0000-0000-0000-000000000001'$$,
  '23503', 'daily_challenge_items_version_identity_fkey', 'protege a versão usada no item');

SELECT pg_temp.rejects($$UPDATE challenge_admin.daily_challenge_items SET difficulty = NULL WHERE id = '00000000-0000-0000-0000-000000000001'$$,
  '23502', 'difficulty', 'rejeita dificuldade ausente no item');

SELECT pg_temp.rejects(format('UPDATE %s SET %I = %L WHERE %s', body.relation, body.column_name, input.json, body.filter),
  '23514', body.constraint_name, format('rejeita %s em %s', input.description, body.column_name))
FROM (VALUES
  ('question_catalog.question_versions', 'statement', 'question_versions_statement_check', $$id = '00000000-0000-0000-0000-000000000002'$$),
  ('question_catalog.question_alternatives', 'content', 'question_alternatives_content_check', $$id = 'choice-b'$$),
  ('question_grading.question_answers', 'solution', 'question_answers_solution_check', $$version_id = '00000000-0000-0000-0000-000000000001'$$),
  ('question_editorial.supporting_texts', 'content', 'supporting_texts_content_check', $$id = '00000000-0000-0000-0000-000000000001'$$)
) AS body(relation, column_name, constraint_name, filter)
CROSS JOIN (VALUES ('[]', 'array vazio'), ('{}', 'objeto'), ('"texto"', 'texto'),
  ('42', 'número'), ('true', 'booleano'), ('null', 'null JSON')) AS input(json, description)
ORDER BY body.relation, input.description;

SELECT lives_ok($$
  UPDATE question_editorial.supporting_texts SET withdrawn_at = now(), withdrawal_reason = 'Motivo';
  UPDATE question_editorial.content_assets SET withdrawn_at = now(), withdrawal_reason = 'Motivo';
  UPDATE question_catalog.question_versions SET status = 'withdrawn', withdrawn_at = now(), withdrawal_reason = 'Motivo' WHERE id = '00000000-0000-0000-0000-000000000002';
  UPDATE challenge_admin.daily_challenges SET status = 'withdrawn', withdrawn_at = now(), withdrawal_reason = 'Motivo';
$$, 'aceita registros de retirada completos');

SELECT * FROM finish();
ROLLBACK;
\echo ensinamath-pgtap-complete
