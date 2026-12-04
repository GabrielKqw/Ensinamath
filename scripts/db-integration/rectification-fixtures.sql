BEGIN;

INSERT INTO question_catalog.questions (id)
SELECT 'rectification-fixture-' || n FROM generate_series(1, 300) AS n;

INSERT INTO question_catalog.question_versions
  (id, question_id, version_no, difficulty, subject, subtopic, statement, content_format,
   status, math_review_evidence, math_review_methods, primary_subtopic_id)
SELECT md5('rectification-version-' || n)::uuid, 'rectification-fixture-' || n, 1,
  (ARRAY['easy', 'medium', 'hard'])[1 + (n - 1) % 3], 'Geometria plana', 'Áreas e perímetros',
  '[{"kind":"text","text":"Enunciado sintético"}]', 1, 'draft',
  'Fixture sintética', ARRAY['computational'], 'areas_and_perimeters'
FROM generate_series(1, 300) AS n;

INSERT INTO question_catalog.question_alternatives (version_id, id, position, content)
SELECT v.id, 'fixture-' || pos, pos, jsonb_build_array(jsonb_build_object('kind', 'text', 'text', 'Opção ' || pos))
FROM question_catalog.question_versions v CROSS JOIN generate_series(1, 2) AS pos;

INSERT INTO question_grading.question_answers (version_id, correct_alternative_id, solution)
SELECT id, 'fixture-1', '[{"kind":"text","text":"Resolução sintética original"},{"kind":"math","latex":"1+1=2"}]'
FROM question_catalog.question_versions;

INSERT INTO question_editorial.question_sources
  (version_id, kind, permission_status, permission_evidence, provenance_reviewer_ref, provenance_reviewed_at)
SELECT id, 'authorial', 'permitted', 'Fixture sintética', 'Registro sintético', now()
FROM question_catalog.question_versions;

SELECT question_editorial.approve_version(id) FROM question_catalog.question_versions;

INSERT INTO challenge_admin.daily_challenges (id, challenge_date, status)
SELECT md5('rectification-day-' || day)::uuid, DATE '2090-06-01' + day, 'draft'
FROM generate_series(0, 99) AS day;

INSERT INTO challenge_admin.daily_challenge_items (id, challenge_id, version_id, question_id, difficulty)
SELECT md5('rectification-item-' || n)::uuid, md5('rectification-day-' || ((n - 1) / 3))::uuid,
  v.id, v.question_id, v.difficulty
FROM generate_series(1, 300) AS n
JOIN question_catalog.question_versions v ON v.id = md5('rectification-version-' || n)::uuid;

SELECT challenge_admin.publish_challenge(id) FROM challenge_admin.daily_challenges;

INSERT INTO auth.users (id) VALUES
  (md5('rectification-learner')::uuid), (md5('historical-rectification-learner')::uuid);

COMMIT;
