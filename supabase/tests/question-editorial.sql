SET LOCAL search_path = tap, pg_catalog;
SELECT plan(105);

CREATE FUNCTION pg_temp.schedule(day_offset integer, version_number integer) RETURNS void LANGUAGE sql AS $$
  INSERT INTO challenge_admin.daily_challenge_items (id, challenge_id, version_id, question_id, difficulty)
  SELECT md5(day_offset || ':' || version_number)::uuid, md5('day-' || day_offset)::uuid, id, question_id, difficulty
  FROM question_catalog.question_versions WHERE id = md5('version-' || version_number)::uuid;
$$;

CREATE FUNCTION pg_temp.approve(version_number integer) RETURNS void LANGUAGE sql AS $$
  SELECT question_editorial.approve_version(md5('version-' || version_number)::uuid);
$$;

SELECT throws_ok($$UPDATE question_catalog.question_alternatives SET position = 3
  WHERE version_id = md5('version-1')::uuid AND position = 2;
  UPDATE question_catalog.question_versions SET status = 'approved' WHERE id = md5('version-1')::uuid$$,
  '23514', 'approval_alternative_positions', 'rejeita aprovação com lacuna nas posições');

SELECT throws_ok($$UPDATE challenge_admin.daily_challenges SET status = 'published', published_at = now()
  WHERE id = md5('day-0')::uuid$$,
  '23514', 'publication_item_count', 'rejeita publicação incompleta');

SELECT lives_ok($$UPDATE question_catalog.question_versions SET status = 'approved'
  WHERE id = md5('version-1')::uuid$$, 'aprova versão completa');

SELECT throws_ok($$UPDATE question_catalog.question_alternatives SET content = '[{}]'
  WHERE version_id = md5('version-1')::uuid$$,
  '23514', 'version_child_frozen', 'impede alterações de alternativas após a aprovação');

SELECT throws_ok($$UPDATE question_catalog.question_versions SET status = 'draft'
  WHERE id = md5('version-1')::uuid$$, '23514', 'version_frozen', 'impede voltar a rascunho');

SELECT throws_ok($$INSERT INTO question_catalog.question_versions SELECT md5('direct')::uuid, question_id, 2, difficulty, subject, subtopic,
  statement, content_format, supporting_text_id, 'approved', now(), math_reviewer_ref,
  math_reviewed_at, math_review_evidence, NULL, NULL, primary_subtopic_id FROM question_catalog.question_versions WHERE id = md5('version-1')::uuid$$,
  '23514', 'version_starts_as_draft', 'bloqueia inserção direta de versão aprovada');

SELECT throws_ok($$INSERT INTO challenge_admin.daily_challenges (id, challenge_date, status, published_at)
  VALUES (md5('direct')::uuid, challenge_admin.logical_date() + 121, 'published', now())$$,
  '23514', 'challenge_starts_as_draft', 'bloqueia inserção direta de desafio publicado');

SELECT throws_ok($$SELECT question_editorial.approve_version(md5('absent')::uuid)$$,
  '23514', 'approval_requires_draft', 'exige versão existente para aprovar');

SELECT throws_ok($$SELECT pg_temp.approve(1)$$,
  '23514', 'approval_requires_draft', 'exige rascunho para aprovar');

SELECT throws_ok($$UPDATE question_catalog.question_versions SET math_review_evidence = NULL WHERE id = md5('version-2')::uuid; SELECT pg_temp.approve(2)$$,
  '23514', NULL, 'exige evidência da revisão matemática');

SELECT throws_ok($$UPDATE question_catalog.question_versions SET statement = '[{}]' WHERE id = md5('version-2')::uuid; SELECT pg_temp.approve(2)$$,
  '23514', 'content_block_invalid', 'exige discriminante de bloco válido');

SELECT throws_ok($$UPDATE question_catalog.question_versions SET statement = '[{"kind":"text","text":17}]' WHERE id = md5('version-2')::uuid; SELECT pg_temp.approve(2)$$,
  '23514', 'content_block_invalid', 'exige texto com o tipo correto');

SELECT throws_ok($$DELETE FROM question_catalog.question_alternatives WHERE version_id = md5('version-2')::uuid AND position = 2; SELECT pg_temp.approve(2)$$,
  '23514', 'approval_alternative_count', 'exige ao menos duas alternativas');

SELECT throws_ok($$INSERT INTO question_catalog.question_alternatives SELECT md5('version-2')::uuid, 'extra-' || n, n, '[{"kind":"text","text":"Opção"}]'
  FROM generate_series(3, 6) AS n; SELECT pg_temp.approve(2)$$,
  '23514', 'approval_alternative_count', 'limita a cinco alternativas');

SELECT throws_ok($$DELETE FROM question_grading.question_answers WHERE version_id = md5('version-2')::uuid; SELECT pg_temp.approve(2)$$,
  '23514', 'approval_answer_missing', 'exige gabarito e resolução');

SELECT throws_ok($$UPDATE question_grading.question_answers SET solution = '[{}]' WHERE version_id = md5('version-2')::uuid; SELECT pg_temp.approve(2)$$,
  '23514', 'content_block_invalid', 'exige resolução estruturalmente válida');

SELECT throws_ok($$UPDATE question_editorial.question_sources SET provenance_reviewer_ref = NULL WHERE version_id = md5('version-2')::uuid; SELECT pg_temp.approve(2)$$,
  '23514', 'approval_source_unverified', 'exige identificação do revisor de procedência');

SELECT throws_ok($$UPDATE question_editorial.question_sources SET permission_status = 'unverified', permission_evidence = NULL WHERE version_id = md5('version-2')::uuid; SELECT pg_temp.approve(2)$$,
  '23514', 'approval_source_unverified', 'exige permissão e evidência');

SELECT throws_ok($$UPDATE question_catalog.question_versions SET statement = '[{"kind":"image","assetId":"incorreto","alt":"Figura"}]' WHERE id = md5('version-2')::uuid; SELECT pg_temp.approve(2)$$,
  '23514', 'content_asset_reference_invalid', 'rejeita assetId malformado');

SELECT throws_ok($$UPDATE question_catalog.question_versions SET statement = '[{"kind":"image","alt":"Figura"}]' WHERE id = md5('version-2')::uuid; SELECT pg_temp.approve(2)$$,
  '23514', 'content_asset_reference_invalid', 'exige assetId no bloco de imagem');

SELECT throws_ok($$UPDATE question_catalog.question_versions SET statement = jsonb_build_array(jsonb_build_object('kind', 'image', 'assetId', md5('asset-9')::uuid, 'alt', 'Figura')) WHERE id = md5('version-2')::uuid; SELECT pg_temp.approve(2)$$,
  '23514', 'content_asset_ineligible', 'exige recurso existente');

SELECT throws_ok($$UPDATE question_catalog.question_versions SET statement = jsonb_build_array(jsonb_build_object('kind', 'image', 'assetId', md5('asset-3')::uuid, 'alt', 'Figura')) WHERE id = md5('version-2')::uuid; SELECT pg_temp.approve(2)$$,
  '23514', 'content_asset_ineligible', 'exige recurso autorizado');

SELECT throws_ok($$UPDATE question_catalog.question_versions SET statement = jsonb_build_array(jsonb_build_object('kind', 'image', 'assetId', md5('asset-2')::uuid, 'alt', 'Figura')) WHERE id = md5('version-2')::uuid; SELECT pg_temp.approve(2)$$,
  '23514', 'content_asset_ineligible', 'rejeita recurso de resolução no enunciado');

SELECT throws_ok($$UPDATE question_catalog.question_alternatives SET content = jsonb_build_array(jsonb_build_object('kind', 'image', 'assetId', md5('asset-2')::uuid, 'alt', 'Figura')) WHERE version_id = md5('version-2')::uuid; SELECT pg_temp.approve(2)$$,
  '23514', 'content_asset_ineligible', 'rejeita recurso de resolução na alternativa');

SELECT throws_ok($$UPDATE question_catalog.question_versions SET statement = jsonb_build_array(jsonb_build_object('kind', 'image', 'assetId', md5('asset-1')::uuid, 'alt', 'Figura', 'src', '/arquivo')) WHERE id = md5('version-2')::uuid; SELECT pg_temp.approve(2)$$,
  '23514', 'content_asset_reference_invalid', 'rejeita referência que leva src próprio');

SELECT throws_ok($$INSERT INTO question_editorial.supporting_texts (id, content, content_format, source_label, permission_status)
  VALUES (md5('pending-support')::uuid, jsonb_build_array(jsonb_build_object('kind', 'image', 'assetId', md5('asset-1')::uuid, 'alt', 'Figura')), 1, 'Apoio', 'unverified');
  UPDATE question_catalog.question_versions SET supporting_text_id = md5('pending-support')::uuid WHERE id = md5('version-2')::uuid; SELECT pg_temp.approve(2)$$,
  '23514', 'approval_support_ineligible', 'exige apoio autorizado e revisado');

SELECT throws_ok($$INSERT INTO question_editorial.supporting_texts (id, content, content_format, source_label, permission_status, permission_evidence,
  provenance_reviewer_ref, provenance_reviewed_at) VALUES
  (md5('bad-support')::uuid, jsonb_build_array(jsonb_build_object('kind', 'image', 'assetId', md5('asset-2')::uuid, 'alt', 'Figura')), 1, 'Apoio', 'permitted', 'Ficha', 'Revisor', now());
  UPDATE question_catalog.question_versions SET supporting_text_id = md5('bad-support')::uuid WHERE id = md5('version-2')::uuid; SELECT pg_temp.approve(2)$$,
  '23514', 'content_asset_ineligible', 'rejeita recurso de resolução em apoio compartilhado');

SELECT throws_ok($$INSERT INTO question_editorial.question_duplicate_candidates (question_low_id, question_high_id, reason, status)
  VALUES ('editorial-2', 'editorial-7', 'Triagem', 'pending'); SELECT pg_temp.approve(2)$$,
  '23514', 'editorial_duplicate_pending', 'bloqueia aprovação de candidato pendente');

SELECT throws_ok($$SELECT pg_temp.schedule(0, 2)$$,
  '23514', 'schedule_requires_approved_version', 'bloqueia agendamento de rascunho');

SELECT is((SELECT status FROM question_catalog.question_versions WHERE id = md5('version-2')::uuid), 'draft', 'falhas de validação mantêm a versão em rascunho');

SELECT lives_ok($$INSERT INTO question_editorial.supporting_texts
  (id, content, content_format, source_label, permission_status, permission_evidence,
   provenance_reviewer_ref, provenance_reviewed_at)
  SELECT md5('independent-support')::uuid, '[{"kind":"text","text":"Apoio"}]', content_format,
    source_label, permission_status, permission_evidence, provenance_reviewer_ref, provenance_reviewed_at
  FROM question_editorial.supporting_texts WHERE id = md5('support')::uuid;
  UPDATE question_catalog.question_versions SET supporting_text_id = md5('independent-support')::uuid
    WHERE id = md5('version-5')::uuid;
  UPDATE question_catalog.question_alternatives SET content =
    jsonb_build_array(jsonb_build_object('kind', 'image', 'assetId', upper(md5('asset-1')::uuid::text), 'alt', 'Figura'))
    WHERE version_id = md5('version-6')::uuid$$, 'prepara dependências diretas e de apoio independente');

SELECT lives_ok($$UPDATE question_grading.question_answers SET solution = jsonb_build_array(jsonb_build_object('kind', 'image', 'assetId', md5('asset-1')::uuid, 'alt', 'Figura')) WHERE version_id = md5('version-2')::uuid; SELECT pg_temp.approve(n) FROM generate_series(2, 9) AS n$$, 'aprova catálogo completo com recursos de ambas as visibilidades em resoluções');

SELECT throws_ok($$UPDATE question_catalog.question_versions SET subject = 'Outro' WHERE id = md5('version-1')::uuid$$,
  '23514', 'version_frozen', 'congela classificação da versão aprovada');

SELECT throws_ok($$UPDATE question_catalog.question_versions SET math_reviewer_ref = 'Outro' WHERE id = md5('version-1')::uuid$$,
  '23514', 'version_frozen', 'congela revisão matemática');

SELECT throws_ok($$UPDATE question_catalog.question_versions SET supporting_text_id = NULL WHERE id = md5('version-1')::uuid$$,
  '23514', 'version_frozen', 'congela o vínculo com apoio');

SELECT throws_ok($$INSERT INTO question_catalog.question_alternatives VALUES (md5('version-1')::uuid, 'extra', 3, '[{"kind":"text","text":"Extra"}]')$$,
  '23514', 'version_child_frozen', 'bloqueia inserção de alternativa em versão congelada');

SELECT throws_ok($$DELETE FROM question_grading.question_answers WHERE version_id = md5('version-1')::uuid$$,
  '23514', 'version_child_frozen', 'bloqueia exclusão do gabarito congelado');

SELECT throws_ok($$UPDATE question_editorial.question_sources SET permission_evidence = 'Outra ficha' WHERE version_id = md5('version-1')::uuid$$,
  '23514', 'version_child_frozen', 'congela a evidência de procedência');

SELECT throws_ok($$UPDATE question_editorial.question_sources SET permission_status = 'denied' WHERE version_id = md5('version-1')::uuid$$,
  '23514', 'source_revocation_requires_withdrawal', 'exige retirada para revogar fonte');

SELECT lives_ok($$INSERT INTO question_catalog.question_versions
  SELECT md5('version-11')::uuid, question_id, 2, difficulty, subject, subtopic, statement, content_format,
  supporting_text_id, 'draft', now(), math_reviewer_ref, math_reviewed_at, math_review_evidence, NULL, NULL, primary_subtopic_id
  FROM question_catalog.question_versions WHERE id = md5('version-1')::uuid$$, 'cria nova revisão preservando a versão histórica');

SELECT throws_ok($$UPDATE question_catalog.question_alternatives SET version_id = md5('version-11')::uuid WHERE version_id = md5('version-1')::uuid AND position = 2$$,
  '23514', 'version_child_frozen', 'bloqueia saída de filho da versão aprovada');

SELECT throws_ok($$INSERT INTO question_catalog.question_alternatives VALUES (md5('version-11')::uuid, 'option-3', 3, '[{"kind":"text","text":"Outra"}]');
  UPDATE question_catalog.question_alternatives SET version_id = md5('version-1')::uuid WHERE version_id = md5('version-11')::uuid$$,
  '23514', 'version_child_frozen', 'bloqueia movimento de filho para versão aprovada');

SELECT lives_ok($$INSERT INTO question_catalog.question_alternatives SELECT md5('version-11')::uuid, id, position, content FROM question_catalog.question_alternatives WHERE version_id = md5('version-1')::uuid;
  INSERT INTO question_grading.question_answers SELECT md5('version-11')::uuid, correct_alternative_id, solution FROM question_grading.question_answers WHERE version_id = md5('version-1')::uuid;
  INSERT INTO question_editorial.question_sources (version_id, kind, permission_status, permission_evidence, provenance_reviewer_ref, provenance_reviewed_at)
  SELECT md5('version-11')::uuid, kind, permission_status, permission_evidence, provenance_reviewer_ref, provenance_reviewed_at
  FROM question_editorial.question_sources WHERE version_id = md5('version-1')::uuid; SELECT pg_temp.approve(11)$$, 'aprova nova versão da mesma identidade');

SELECT throws_ok($$UPDATE question_editorial.supporting_texts SET content = '[{}]' WHERE id = md5('support')::uuid$$,
  '23514', 'shared_content_frozen', 'congela conteúdo de apoio autorizado');

SELECT throws_ok($$UPDATE question_editorial.content_assets SET object_key = 'outro.png' WHERE id = md5('asset-1')::uuid$$,
  '23514', 'shared_content_frozen', 'congela caminho do recurso autorizado');

SELECT throws_ok($$UPDATE question_editorial.content_assets SET visibility = 'presentation' WHERE id = md5('asset-2')::uuid$$,
  '23514', 'shared_content_frozen', 'congela visibilidade do recurso autorizado');

SELECT throws_ok($$DELETE FROM question_editorial.content_assets WHERE id = md5('asset-2')::uuid$$,
  '23514', 'shared_content_frozen', 'protege recurso referenciado só em JSONB');

SELECT throws_ok($$TRUNCATE question_grading.question_answers$$,
  '23514', 'editorial_truncate_forbidden', 'bloqueia apagar gabaritos via TRUNCATE');

SELECT throws_ok($$INSERT INTO question_editorial.question_duplicate_candidates (question_low_id, question_high_id, reason, status)
  VALUES ('editorial-2', 'editorial-7', 'Triagem', 'pending'); SELECT pg_temp.schedule(0, 2)$$,
  '23514', 'editorial_duplicate_pending', 'bloqueia um novo agendamento com triagem pendente');

SELECT lives_ok($$SELECT pg_temp.schedule(-1, 1);
  SELECT pg_temp.schedule(-1, 2);
  SELECT pg_temp.schedule(-1, 3)$$, 'compõe desafio completo');

SELECT throws_ok($$INSERT INTO question_editorial.question_duplicate_candidates (question_low_id, question_high_id, reason, status)
  VALUES ('editorial-2', 'editorial-7', 'Triagem', 'pending'); SELECT challenge_admin.publish_challenge(md5('day--1')::uuid)$$,
  '23514', 'editorial_duplicate_pending', 'revalida triagem no momento de publicar');

SELECT lives_ok($$SELECT challenge_admin.publish_challenge(md5('day--1')::uuid)$$, 'publica composição completa independente da janela operacional');

SELECT is((SELECT confdeltype::text FROM pg_constraint
  WHERE conrelid = 'challenge_admin.daily_challenge_items'::regclass AND conname = 'daily_challenge_items_version_identity_fkey'),
  'r', 'a FK do item restringe a exclusão da versão');

SELECT throws_ok($$DELETE FROM challenge_admin.daily_challenge_items WHERE challenge_id = md5('day--1')::uuid$$,
  '23514', 'challenge_items_frozen', 'impede exclusão de itens publicados');

SELECT throws_ok($$UPDATE challenge_admin.daily_challenge_items SET challenge_id = md5('day-0')::uuid WHERE challenge_id = md5('day--1')::uuid$$,
  '23514', 'challenge_items_frozen', 'impede mover itens para fora de desafio publicado');

SELECT throws_ok($$UPDATE challenge_admin.daily_challenge_items SET version_id = md5('version-11')::uuid WHERE challenge_id = md5('day--1')::uuid AND difficulty = 'easy'$$,
  '23514', 'challenge_items_frozen', 'impede troca silenciosa de versão no item');

SELECT throws_ok($$SELECT pg_temp.schedule(0, 4); UPDATE challenge_admin.daily_challenge_items SET challenge_id = md5('day--1')::uuid WHERE challenge_id = md5('day-0')::uuid$$,
  '23505', NULL, 'impede mover item para desafio publicado com dificuldade ocupada');

SELECT throws_ok($$UPDATE challenge_admin.daily_challenges SET challenge_date = challenge_date - 200 WHERE id = md5('day--1')::uuid$$,
  '23514', 'challenge_frozen', 'congela a data publicada');

SELECT throws_ok($$SELECT pg_temp.schedule(10, 11)$$,
  '23514', 'schedule_repeats_canonical_question', 'reconhece outra versão como a mesma identidade');

SELECT throws_ok($$SELECT pg_temp.schedule(98, 11)$$,
  '23514', 'schedule_repeats_canonical_question', 'rejeita distância de 99 dias');

SELECT lives_ok($$SELECT pg_temp.schedule(99, 11);
  DELETE FROM challenge_admin.daily_challenge_items WHERE challenge_id = md5('day-99')::uuid$$,
  'aceita distância exata de 100 dias para a verificação de repetição');

SELECT lives_ok($$SELECT pg_temp.schedule(110, 11)$$, 'o controle de 100 dias admite uma reserva fora da janela');

SELECT throws_ok($$UPDATE challenge_admin.daily_challenges SET challenge_date = challenge_admin.logical_date() + 11 WHERE id = md5('day-110')::uuid$$,
  '23514', 'schedule_repeats_canonical_question', 'revalida reservas após mover uma data');

SELECT throws_ok($$SELECT pg_temp.schedule(30, 7);
  SELECT pg_temp.schedule(30, 8);
  SELECT pg_temp.schedule(30, 9); SELECT pg_temp.schedule(20, 7)$$,
  '23514', 'schedule_repeats_canonical_question', 'detecta reserva em data futura');

SELECT lives_ok($$SELECT pg_temp.schedule(10, 4);
  SELECT pg_temp.schedule(10, 5);
  SELECT pg_temp.schedule(10, 6); SELECT challenge_admin.publish_challenge(md5('day-10')::uuid)$$, 'publica uma composição futura completa');

SELECT lives_ok($$INSERT INTO question_editorial.question_duplicate_candidates (question_low_id, question_high_id, reason, status)
  VALUES ('editorial-1', 'editorial-4', 'Triagem', 'pending'); SELECT question_editorial.consolidate_questions('editorial-1', 'editorial-4', 'editorial-4', 'Revisor')$$, 'consolida duas raízes sob a raiz escolhida');

SELECT is((SELECT status FROM challenge_admin.daily_challenges WHERE id = md5('day-10')::uuid), 'withdrawn', 'retira publicação futura que passa a repetir questão histórica');

SELECT is((SELECT status FROM challenge_admin.daily_challenges WHERE id = md5('day--1')::uuid), 'published', 'preserva estado de publicação encerrada na consolidação');

SELECT lives_ok($$SELECT question_editorial.withdraw_support(md5('independent-support')::uuid, 'Apoio retirado')$$,
  'retira apoio que ainda está em uso por versão aprovada');

SELECT is((SELECT status FROM question_catalog.question_versions WHERE id = md5('version-5')::uuid),
  'withdrawn', 'retirada de apoio alcança a versão dependente');

SELECT is((SELECT canonical_question_id FROM question_catalog.questions WHERE id = 'editorial-1'), 'editorial-4', 'preserva o ID original sob a raiz escolhida');

SELECT throws_ok($$SELECT pg_temp.schedule(20, 11)$$,
  '23514', 'schedule_requires_canonical_root', 'impede agendamento pela identidade equivalente');

SELECT throws_ok($$SELECT pg_temp.schedule(20, 4)$$,
  '23514', 'schedule_repeats_canonical_question', 'a raiz reconhece usos históricos dos IDs equivalentes');

SELECT throws_ok($$UPDATE question_catalog.questions SET canonical_question_id = 'editorial-7' WHERE id = 'editorial-4'$$,
  '23514', 'canonical_merge_requires_whole_groups', 'rejeita mover somente a raiz de um grupo');

SELECT throws_ok($$UPDATE question_catalog.questions SET canonical_question_id = NULL WHERE id = 'editorial-1'$$,
  '23514', 'canonical_merge_requires_whole_groups', 'rejeita separar membro de seu grupo');

SELECT throws_ok($$UPDATE question_catalog.questions SET canonical_question_id = 'editorial-1' WHERE id = 'editorial-7'$$,
  '23514', 'canonical_merge_requires_whole_groups', 'rejeita cadeia canônica');

SELECT throws_ok($$UPDATE question_catalog.questions SET canonical_question_id = 'editorial-1' WHERE id = 'editorial-4'$$,
  '23514', 'canonical_merge_requires_whole_groups', 'rejeita ciclo canônico');

SELECT throws_ok($$UPDATE question_catalog.questions SET canonical_question_id = 'editorial-7' WHERE id = 'editorial-9'$$,
  '23514', 'canonical_merge_requires_review', 'exige confirmação da equivalência');

SELECT throws_ok($$INSERT INTO question_catalog.questions (id, canonical_question_id)
  VALUES ('new-alias', 'editorial-7')$$, '23514', 'question_starts_as_root',
  'impede inserir equivalente sem consolidação');

SELECT throws_ok($$INSERT INTO question_catalog.questions (id) VALUES ('editorial-empty');
  INSERT INTO question_editorial.question_duplicate_candidates (question_low_id, question_high_id, reason, status)
    VALUES ('editorial-4', 'editorial-empty', 'Triagem', 'pending');
  SELECT question_editorial.consolidate_questions('editorial-4', 'editorial-empty', 'editorial-empty', 'Revisor')$$,
  '23514', 'canonical_root_requires_approved_version', 'impede absorver grupo aprovado em raiz sem aprovação própria');

SELECT throws_ok($$INSERT INTO question_editorial.question_duplicate_candidates (question_low_id, question_high_id, reason, status)
  VALUES ('editorial-1', 'editorial-9', 'Triagem', 'pending');
  SELECT pg_temp.schedule(120, 4)$$, '23514', 'editorial_duplicate_pending',
  'candidato pendente que aponta a um membro bloqueia agendamento da raiz');

SELECT throws_ok($$INSERT INTO question_editorial.question_duplicate_candidates (question_low_id, question_high_id, reason, status)
  VALUES ('editorial-7', 'editorial-9', 'Triagem', 'pending'); UPDATE question_editorial.question_duplicate_candidates SET status = 'same', reviewed_at = now(), reviewer_ref = 'Revisor' WHERE question_low_id = 'editorial-7' AND question_high_id = 'editorial-9';
  SET CONSTRAINTS question_editorial.duplicate_confirmation IMMEDIATE$$,
  '23514', 'duplicate_confirmation_requires_merge', 'bloqueia confirmar par sem consolidar grupos');

SELECT lives_ok($$SELECT pg_temp.schedule(20, 7);
  SELECT pg_temp.schedule(20, 8);
  SELECT pg_temp.schedule(20, 9); INSERT INTO question_editorial.question_duplicate_candidates (question_low_id, question_high_id, reason, status)
  VALUES ('editorial-7', 'editorial-8', 'Triagem', 'pending'); SELECT question_editorial.consolidate_questions('editorial-7', 'editorial-8', 'editorial-7', 'Revisor')$$, 'consolida equivalentes em composição ainda em rascunho');

SELECT throws_ok($$SELECT challenge_admin.publish_challenge(md5('day-20')::uuid)$$,
  '23514', 'publication_duplicate_identity', 'bloqueia publicação quando dois itens se tornaram equivalentes');

SELECT lives_ok($$INSERT INTO question_editorial.question_duplicate_candidates (question_low_id, question_high_id, reason, status)
  VALUES ('editorial-1', 'editorial-7', 'Triagem', 'pending'); SELECT question_editorial.consolidate_questions('editorial-1', 'editorial-7', 'editorial-7', 'Revisor')$$, 'une grupos inteiros, inclusive quando o candidato nomeia um membro');

SELECT is((SELECT string_agg(id, ',' ORDER BY id) FROM question_catalog.questions WHERE canonical_question_id = 'editorial-7'), 'editorial-1,editorial-4,editorial-8', 'todos os membros apontam diretamente para a nova raiz');

SELECT throws_ok($$SELECT question_editorial.withdraw_asset(md5('asset-1')::uuid, ' ')$$,
  '23514', NULL, 'retirada sem motivo falha');

SELECT is((SELECT status FROM question_catalog.question_versions WHERE id = md5('version-4')::uuid), 'approved', 'falha da retirada preserva versão dependente');

SELECT lives_ok($$SELECT question_editorial.withdraw_asset(md5('asset-1')::uuid, 'Autorização retirada')$$, 'retira recurso e versões dependentes por apoio ou resolução');

SELECT is((SELECT string_agg(version_no::text || ':' || status, ',' ORDER BY question_id, version_no)
  FROM question_catalog.question_versions WHERE question_id IN ('editorial-1','editorial-2','editorial-4')), '1:withdrawn,2:withdrawn,1:withdrawn,1:withdrawn', 'retirada alcança versões distintas e compartilhadas');

SELECT is((SELECT status FROM question_catalog.question_versions WHERE id = md5('version-6')::uuid),
  'withdrawn', 'retirada encontra assetId em alternativa com letras maiúsculas');

SELECT is((SELECT status FROM challenge_admin.daily_challenges WHERE id = md5('day--1')::uuid), 'withdrawn', 'retirada de recurso torna indisponível desafio fixado');

SELECT throws_ok($$UPDATE question_catalog.question_versions SET status = 'approved', withdrawn_at = NULL, withdrawal_reason = NULL WHERE id = md5('version-1')::uuid$$,
  '23514', 'version_frozen', 'retirada é terminal');

SELECT throws_ok($$UPDATE question_editorial.content_assets SET withdrawn_at = NULL, withdrawal_reason = NULL
  WHERE id = md5('asset-1')::uuid$$, '23514', 'shared_content_frozen', 'recurso retirado não volta a ser elegível');

SELECT lives_ok($$SELECT question_editorial.withdraw_support(md5('support')::uuid, 'Apoio retirado')$$, 'retira apoio sem sobrescrever retiradas anteriores');

SELECT is((SELECT withdrawal_reason FROM question_catalog.question_versions WHERE id = md5('version-1')::uuid), 'Autorização retirada', 'preserva motivo da primeira retirada');

SELECT lives_ok($$SELECT question_editorial.revoke_source(md5('version-3')::uuid, 'Licença revogada')$$, 'revoga fonte da versão e registra retirada');

SELECT is((SELECT permission_status || ':' || permission_evidence FROM question_editorial.question_sources WHERE version_id = md5('version-3')::uuid), 'denied:Ficha', 'retém evidência original após revogação');

SELECT lives_ok($$SELECT challenge_admin.withdraw_challenge(md5('day-20')::uuid, 'Composição cancelada')$$, 'retira desafio em preparação de forma explícita');

SELECT throws_ok($$UPDATE challenge_admin.daily_challenges SET status = 'draft', withdrawn_at = NULL, withdrawal_reason = NULL WHERE id = md5('day-20')::uuid$$,
  '23514', 'challenge_frozen', 'impede reabertura de desafio retirado');

SELECT is((
  SELECT count(*)::int FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname IN ('question_catalog', 'question_editorial', 'question_grading', 'challenge_admin')
    AND p.prosecdef
), 14, 'somente treze operações editoriais e a entrada de ingestão executam com privilégios dos executores');

SELECT ok(NOT EXISTS (
  SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname IN ('question_catalog', 'question_editorial', 'question_grading', 'challenge_admin')
    AND has_function_privilege(role, p.oid, 'EXECUTE')
), role || ' sem EXECUTE nas funções editoriais')
FROM unnest(ARRAY['public', 'anon', 'authenticated', 'service_role']) AS role;

SELECT * FROM finish();
ROLLBACK;
\echo ensinamath-pgtap-complete
