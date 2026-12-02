SET LOCAL search_path = tap, pg_catalog;
SELECT plan(41);

SELECT throws_ok($$UPDATE question_catalog.question_versions SET primary_subtopic_id = NULL WHERE id = md5('version-1')::uuid$$,
  '23502', NULL, 'rejeita principal nula');
SELECT throws_ok($$INSERT INTO question_catalog.subjects (id, label) VALUES ('Invalid-id', 'Inválido')$$,
  '23514', NULL, 'rejeita ID de assunto inválido');
SELECT throws_ok($$INSERT INTO question_catalog.subtopics (id, subject_id, label) VALUES ('test__bad', 'test_geometry', 'Inválido')$$,
  '23514', NULL, 'rejeita ID de subassunto inválido');
SELECT throws_ok($$INSERT INTO question_catalog.subjects (id, label) VALUES ('test_blank', E' \t')$$,
  '23514', NULL, 'rejeita rótulo de assunto em branco');
SELECT throws_ok($$INSERT INTO question_catalog.subtopics (id, subject_id, label) VALUES ('test_blank', 'test_geometry', '')$$,
  '23514', NULL, 'rejeita rótulo de subassunto em branco');
SELECT throws_ok($$INSERT INTO question_catalog.subjects (id, label) VALUES ('test_geometry', 'Duplicado')$$,
  '23505', NULL, 'rejeita ID de assunto duplicado');
SELECT throws_ok($$INSERT INTO question_catalog.subtopics (id, subject_id, label) VALUES ('test_area', 'test_algebra', 'Duplicado')$$,
  '23505', NULL, 'rejeita subassunto duplicado em outro assunto');
SELECT throws_ok($$INSERT INTO question_catalog.subtopics (id, subject_id, label) VALUES ('test_orphan', 'test_missing', 'Órfão')$$,
  '23503', NULL, 'exige o assunto pai');
SELECT throws_ok($$UPDATE question_catalog.subjects SET deactivated_at = 'infinity' WHERE id = 'test_geometry'$$,
  '23514', NULL, 'rejeita desativação com instante infinito');
SELECT throws_ok($$UPDATE question_catalog.subjects SET id = 'test_new_subject' WHERE id = 'test_algebra'$$,
  '23514', 'taxonomy_identity_frozen', 'congela o ID do assunto');
SELECT throws_ok($$UPDATE question_catalog.subtopics SET id = 'test_new_term' WHERE id = 'test_area'$$,
  '23514', 'taxonomy_identity_frozen', 'congela o ID do subassunto');
SELECT throws_ok($$UPDATE question_catalog.subtopics SET subject_id = 'test_algebra' WHERE id = 'test_area'$$,
  '23514', 'taxonomy_identity_frozen', 'congela o assunto pai');
SELECT throws_ok($$DELETE FROM question_catalog.subtopics WHERE id = 'test_equations'$$,
  '23514', 'taxonomy_identity_frozen', 'reserva IDs de termos mesmo sem vínculos');

SELECT throws_ok($$UPDATE question_catalog.question_versions SET primary_subtopic_id = 'test_missing' WHERE id = md5('version-1')::uuid$$,
  '23503', NULL, 'rejeita classificação principal inexistente');
SELECT lives_ok($$UPDATE question_catalog.question_versions SET primary_subtopic_id = 'test_area' WHERE id = md5('version-1')::uuid$$,
  'permite principal sem secundárias');
SELECT lives_ok($$INSERT INTO question_editorial.question_version_secondary_topics VALUES
  (md5('version-1')::uuid, 'test_angles', 1), (md5('version-1')::uuid, 'test_lines', 2),
  (md5('version-1')::uuid, 'test_solids', 3)$$, 'permite três secundárias do mesmo assunto');
SELECT throws_ok($$INSERT INTO question_editorial.question_version_secondary_topics VALUES
  (md5('version-1')::uuid, 'test_equations', 4)$$, '23514', NULL, 'rejeita a quarta posição');
SELECT throws_ok($$INSERT INTO question_editorial.question_version_secondary_topics VALUES
  (md5('version-1')::uuid, 'test_equations', 3)$$, '23505', NULL, 'rejeita posição repetida');
SELECT throws_ok($$INSERT INTO question_editorial.question_version_secondary_topics VALUES
  (md5('version-2')::uuid, 'test_area', 1), (md5('version-2')::uuid, 'test_area', 2)$$,
  '23505', NULL, 'rejeita a mesma secundária em posições diferentes');
SELECT throws_ok($$INSERT INTO question_editorial.question_version_secondary_topics VALUES
  (md5('version-2')::uuid, 'test_missing', 1)$$, '23503', NULL, 'exige subassunto da secundária');
SELECT throws_ok($$INSERT INTO question_editorial.question_version_secondary_topics VALUES
  (md5('missing-version')::uuid, 'test_area', 1)$$, '23503', NULL, 'exige a versão do vínculo');
SELECT throws_ok($$DELETE FROM question_editorial.question_version_secondary_topics WHERE position = 3;
  INSERT INTO question_editorial.question_version_secondary_topics VALUES (md5('version-1')::uuid, 'test_area', 3)$$,
  '23514', 'taxonomy_repeats_primary', 'rejeita repetir a principal na secundária');
SELECT throws_ok($$UPDATE question_catalog.question_versions SET primary_subtopic_id = 'test_angles' WHERE id = md5('version-1')::uuid$$,
  '23514', 'taxonomy_repeats_primary', 'rejeita trocar a principal por uma secundária');
SELECT is((SELECT count(*)::integer FROM question_editorial.question_version_secondary_topics), 3,
  'falha no segundo comando reverte a remoção da secundária');
SELECT lives_ok($$UPDATE question_catalog.question_versions SET primary_subtopic_id = 'test_equations' WHERE id = md5('version-1')::uuid$$,
  'permite trocar a principal de um rascunho');
SELECT throws_ok($$SELECT question_editorial.approve_version(md5('version-1')::uuid)$$,
  '23514', 'taxonomy_labels_mismatch', 'aprovação exige os rótulos do catálogo');
UPDATE question_catalog.question_versions SET subject = 'Álgebra de teste' WHERE id = md5('version-1')::uuid;
SELECT throws_ok($$SELECT question_editorial.approve_version(md5('version-1')::uuid)$$,
  '23514', 'taxonomy_labels_mismatch', 'aprovação também exige o rótulo correto do subassunto');
UPDATE question_catalog.question_versions SET subtopic = 'Equações de teste' WHERE id = md5('version-1')::uuid;
SELECT lives_ok($$SELECT question_editorial.approve_version(md5('version-1')::uuid)$$,
  'aprova classificação ativa com rótulos coerentes');
SELECT throws_ok($$UPDATE question_catalog.question_versions SET primary_subtopic_id = 'areas_and_perimeters' WHERE id = md5('version-1')::uuid$$,
  '23514', 'version_frozen', 'congela a principal da versão aprovada');
SELECT throws_ok($$UPDATE question_editorial.question_version_secondary_topics SET version_id = md5('version-2')::uuid
  WHERE version_id = md5('version-1')::uuid AND position = 1$$, '23514', 'version_child_frozen', 'congela o lado de origem');
SELECT question_editorial.approve_version(md5('version-4')::uuid);
SELECT throws_ok($$INSERT INTO question_editorial.question_version_secondary_topics VALUES (md5('version-2')::uuid, 'test_area', 1);
  UPDATE question_editorial.question_version_secondary_topics SET version_id = md5('version-4')::uuid WHERE version_id = md5('version-2')::uuid$$,
  '23514', 'version_child_frozen', 'congela o lado de destino');
SELECT lives_ok($$INSERT INTO question_editorial.question_version_secondary_topics VALUES (md5('version-2')::uuid, 'test_equations', 1);
  UPDATE question_editorial.question_version_secondary_topics SET version_id = md5('version-3')::uuid WHERE version_id = md5('version-2')::uuid$$,
  'permite mover vínculos entre rascunhos');
SELECT is((SELECT count(*)::integer FROM question_editorial.question_version_secondary_topics WHERE version_id = md5('version-2')::uuid),
  0, 'o vínculo não permaneceu no rascunho original');

INSERT INTO question_editorial.question_version_secondary_topics VALUES (md5('version-2')::uuid, 'test_lines', 2);
UPDATE question_catalog.subtopics SET deactivated_at = now() WHERE id = 'test_lines';
SELECT throws_ok($$INSERT INTO question_editorial.question_version_secondary_topics VALUES
  (md5('version-3')::uuid, 'test_lines', 2)$$, '23514', 'taxonomy_term_inactive', 'rejeita secundária desativada');
SELECT throws_ok($$SELECT question_editorial.approve_version(md5('version-2')::uuid)$$,
  '23514', 'taxonomy_term_inactive', 'revalida secundária ao aprovar uma principal ativa');
UPDATE question_catalog.question_versions SET primary_subtopic_id = 'test_area' WHERE id = md5('version-3')::uuid;
UPDATE question_catalog.subjects SET deactivated_at = now() WHERE id = 'test_geometry';
SELECT throws_ok($$UPDATE question_catalog.question_versions SET primary_subtopic_id = 'test_area' WHERE id = md5('version-2')::uuid$$,
  '23514', 'taxonomy_term_inactive', 'rejeita principal com assunto desativado');
SELECT throws_ok($$SELECT question_editorial.approve_version(md5('version-3')::uuid)$$,
  '23514', 'taxonomy_term_inactive', 'revalida atividade na aprovação do rascunho');
SELECT is((SELECT count(*)::integer FROM question_editorial.question_version_secondary_topics
  WHERE version_id = md5('version-1')::uuid), 3, 'desativação preserva secundárias históricas');
SELECT lives_ok($$INSERT INTO challenge_admin.daily_challenge_items (id, challenge_id, version_id, question_id, difficulty)
  VALUES (md5('taxonomy-history')::uuid, md5('day-0')::uuid, md5('version-1')::uuid, 'editorial-1', 'easy')$$,
  'calendário admite a versão histórica com termo secundário desativado');
UPDATE question_catalog.subtopics SET label = 'Novo rótulo', deactivated_at = now() WHERE id = 'test_equations';
SELECT is((SELECT subtopic FROM question_catalog.question_versions WHERE id = md5('version-1')::uuid),
  'Equações de teste', 'renomear e desativar o termo preserva o rótulo histórico');
SELECT throws_ok($$TRUNCATE question_editorial.question_version_secondary_topics$$,
  '23514', 'editorial_truncate_forbidden', 'trava comum protege a relação de secundárias');

SELECT * FROM finish();
ROLLBACK;
\echo ensinamath-pgtap-complete
