INSERT INTO question_catalog.questions (id)
SELECT 'editorial-' || n FROM generate_series(1, 9) AS n;

INSERT INTO question_editorial.content_assets
  (id, visibility, storage_kind, object_key, mime_type, width, height, sha256, source_label,
   permission_status, permission_evidence, provenance_reviewer_ref, provenance_reviewed_at)
VALUES
  (md5('asset-1')::uuid, 'presentation', 'local', 'approved.png', 'image/png', 1, 1,
   decode(repeat('ab', 32), 'hex'), 'Interna', 'permitted', 'Ficha', 'Revisor', now()),
  (md5('asset-2')::uuid, 'solution_only', 'local', 'solution.png', 'image/png', 1, 1,
   decode(repeat('ab', 32), 'hex'), 'Interna', 'permitted', 'Ficha', 'Revisor', now()),
  (md5('asset-3')::uuid, 'presentation', 'local', 'pending.png', 'image/png', 1, 1,
   decode(repeat('ab', 32), 'hex'), 'Interna', 'unverified', NULL, NULL, NULL);

INSERT INTO question_editorial.supporting_texts
  (id, content, content_format, source_label, permission_status, permission_evidence,
   provenance_reviewer_ref, provenance_reviewed_at)
VALUES (md5('support')::uuid,
  jsonb_build_array(jsonb_build_object('kind', 'image', 'assetId', md5('asset-1')::uuid, 'alt', 'Diagrama')),
  1, 'Interna', 'permitted', 'Ficha', 'Revisor', now());

-- The upgrade seeds the pre-taxonomy row type and preserves its legacy labels.
WITH taxonomy AS (
  SELECT EXISTS (
    SELECT 1 FROM pg_catalog.pg_attribute WHERE attrelid = 'question_catalog.question_versions'::regclass
      AND attname = 'primary_subtopic_id' AND attnotnull
  ) AS active
)
INSERT INTO question_catalog.question_versions
SELECT version.*
FROM generate_series(1, 9) AS n CROSS JOIN taxonomy
CROSS JOIN LATERAL jsonb_populate_record(NULL::question_catalog.question_versions, jsonb_build_object(
  'id', md5('version-' || n)::uuid, 'question_id', 'editorial-' || n, 'version_no', 1,
  'difficulty', (ARRAY['easy', 'medium', 'hard'])[1 + (n - 1) % 3],
  'subject', CASE WHEN active THEN 'Geometria plana' ELSE 'Tema' END,
  'subtopic', CASE WHEN active THEN 'Áreas e perímetros' ELSE 'Subtema' END,
  'primary_subtopic_id', CASE WHEN active THEN 'areas_and_perimeters' END,
  'statement', '[{"kind":"text","text":"Enunciado"}]'::jsonb, 'content_format', 1,
  'supporting_text_id', CASE WHEN n IN (1, 4) THEN md5('support')::uuid END,
  'status', 'draft', 'created_at', now(),
  'math_reviewer_ref', 'Revisor', 'math_reviewed_at', now(), 'math_review_evidence', 'Ficha'
)) AS version;

INSERT INTO question_catalog.question_alternatives (version_id, id, position, content)
SELECT v.id, 'option-' || pos, pos, '[{"kind":"text","text":"Alternativa"}]'
FROM question_catalog.question_versions v CROSS JOIN generate_series(1, 2) AS pos
WHERE v.question_id LIKE 'editorial-%';

INSERT INTO question_grading.question_answers (version_id, correct_alternative_id, solution)
SELECT id, 'option-1',
  jsonb_build_array(jsonb_build_object('kind', 'image', 'assetId', md5('asset-2')::uuid, 'alt', 'Diagrama'))
FROM question_catalog.question_versions WHERE question_id LIKE 'editorial-%';

INSERT INTO question_editorial.question_sources
  (version_id, kind, permission_status, permission_evidence, provenance_reviewer_ref, provenance_reviewed_at)
SELECT id, 'authorial', 'permitted', 'Ficha', 'Revisor', now()
FROM question_catalog.question_versions WHERE question_id LIKE 'editorial-%';

INSERT INTO challenge_admin.daily_challenges (id, challenge_date, status)
SELECT md5('day-' || offset_days)::uuid, (now() AT TIME ZONE 'America/Sao_Paulo')::date + offset_days, 'draft'
FROM unnest(ARRAY[-1, 0, 10, 20, 30, 40, 50, 60, 98, 99, 110, 120, 170]) AS offset_days;
