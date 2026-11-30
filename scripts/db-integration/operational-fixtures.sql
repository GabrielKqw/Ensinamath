UPDATE question_catalog.question_versions SET math_review_evidence = 'SEGREDO_REVISAO',
  statement = '[
    {"kind":"text","text":"Enunciado","extra":{"secret":"SEGREDO_ENUNCIADO"}},
    {"kind":"math","latex":"1+1","extra":"SEGREDO_FORMULA"},
    {"kind":"table","headers":["Coluna","Valor"],"rows":[["A","1"],["B","2"]],"extra":{"nested":"SEGREDO_TABELA"}}
  ]'::jsonb || jsonb_build_array(jsonb_build_object(
    'kind','image','assetId',md5('asset-1')::uuid,'alt','Figura','caption','Legenda',
    'storage',jsonb_build_object('objectKey','SEGREDO_STORAGE')))
WHERE id = md5('version-1')::uuid;
UPDATE question_catalog.question_versions SET supporting_text_id = md5('support')::uuid
WHERE id = md5('version-2')::uuid;
UPDATE question_editorial.question_sources SET permission_evidence = 'SEGREDO_PERMISSAO',
  author = 'Autoria de teste', document_reference = 'SEGREDO_DOCUMENTO', import_batch_ref = 'SEGREDO_LOTE'
WHERE version_id = md5('version-1')::uuid;
UPDATE question_editorial.question_sources SET kind = 'external', original_reference = '12-B'
WHERE version_id = md5('version-2')::uuid;
UPDATE question_catalog.question_alternatives SET content =
  '[{"kind":"text","text":"Alternativa","answer":"SEGREDO_ALTERNATIVA"}]'
WHERE version_id = md5('version-1')::uuid;
UPDATE question_grading.question_answers SET correct_alternative_id = 'option-2'
WHERE version_id = md5('version-1')::uuid;
UPDATE question_catalog.question_alternatives SET id = 'GABARITO_SENTINELA'
WHERE version_id = md5('version-1')::uuid AND position = 1;
UPDATE question_grading.question_answers SET correct_alternative_id = 'GABARITO_SENTINELA',
  solution = '[{"kind":"text","text":"SEGREDO_RESOLUCAO","extra":"SEGREDO_RESOLUCAO_EXTRA"}]'::jsonb || solution
WHERE version_id = md5('version-1')::uuid;
UPDATE question_catalog.question_alternatives SET id = 'option-foreign'
WHERE version_id = md5('version-7')::uuid AND position = 2;
