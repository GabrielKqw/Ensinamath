SET LOCAL search_path = tap, pg_catalog, pg_temp;
SELECT plan(10);

CREATE OR REPLACE FUNCTION challenge_admin.logical_date() RETURNS date
LANGUAGE sql VOLATILE SET search_path = pg_catalog, pg_temp AS $$ SELECT DATE '2090-05-01' $$;

CREATE FUNCTION pg_temp.calendar_plan(day date, first_version integer) RETURNS jsonb
LANGUAGE sql AS $$
  SELECT jsonb_build_array(jsonb_build_object('date', to_char(day, 'YYYY-MM-DD'), 'versions',
    (SELECT jsonb_agg(md5('version-' || n)::uuid ORDER BY n) FROM generate_series(first_version, first_version + 2) n)));
$$;

GRANT USAGE ON SCHEMA tap TO ensinamath_editor;
SET LOCAL ROLE ensinamath_editor;
SELECT question_editorial.approve_version(md5('version-' || n)::uuid) FROM generate_series(1, 9) n;
SELECT question_editorial.confirm_equivalence('editorial-1', 'editorial-5', 'Ficha', 'Editor');

SELECT challenge_admin.reserve_plan(pg_temp.calendar_plan(DATE '2090-06-01', 1)) IS NOT NULL;
SELECT challenge_admin.publish_challenge(id) FROM challenge_admin.daily_challenges WHERE challenge_date = '2090-06-01';
SELECT challenge_admin.withdraw_challenge(id, 'Retirada antecipada') FROM challenge_admin.daily_challenges
WHERE challenge_date = '2090-06-01';

SELECT lives_ok($$SELECT challenge_admin.reserve_plan(pg_temp.calendar_plan(DATE '2090-09-08', 4))$$,
  'reserva quando a retirada antecipada ainda está fora do histórico');
SELECT throws_ok($$SELECT challenge_admin.publish_challenge(id) FROM challenge_admin.daily_challenges
  WHERE challenge_date = '2090-09-08'$$, '23514', 'schedule_repeats_equivalent_question',
  'bloqueia publicação antecipada cujo conflito entrará no histórico antes da exibição');
SELECT is((SELECT status FROM challenge_admin.daily_challenges WHERE challenge_date = '2090-09-08'),
  'draft', 'a publicação recusada mantém a reserva');

RESET ROLE;
CREATE OR REPLACE FUNCTION challenge_admin.logical_date() RETURNS date
LANGUAGE sql VOLATILE SET search_path = pg_catalog, pg_temp AS $$ SELECT DATE '2090-06-01' $$;
SET LOCAL ROLE ensinamath_editor;
SELECT throws_ok($$SELECT challenge_admin.publish_challenge(id) FROM challenge_admin.daily_challenges
  WHERE challenge_date = '2090-09-08'$$, '23514', 'schedule_repeats_equivalent_question',
  'bloqueia publicação quando a retirada antecipada entra no histórico oficial');
RESET ROLE;
CREATE OR REPLACE FUNCTION challenge_admin.logical_date() RETURNS date
LANGUAGE sql VOLATILE SET search_path = pg_catalog, pg_temp AS $$ SELECT DATE '2090-05-01' $$;

SET LOCAL ROLE ensinamath_editor;
SELECT lives_ok($$SELECT challenge_admin.revise_reservation(id, challenge_date, DATE '2090-09-09')
  FROM challenge_admin.daily_challenges WHERE challenge_date = '2090-09-08'$$, 'reagenda para exatamente 100 dias');

SELECT challenge_admin.reserve_plan(pg_temp.calendar_plan(DATE '2090-06-02', 7)) IS NOT NULL;
SELECT challenge_admin.publish_challenge(id) FROM challenge_admin.daily_challenges WHERE challenge_date = '2090-06-02';
SELECT challenge_admin.withdraw_challenge(id, 'Retirada antecipada') FROM challenge_admin.daily_challenges
WHERE challenge_date = '2090-06-02';

SELECT lives_ok($$SELECT challenge_admin.publish_challenge(
  (SELECT id FROM challenge_admin.daily_challenges WHERE challenge_date = '2090-09-09'))$$,
  'publica com 100 dias de diferença quanto ao par confirmado');
SELECT throws_ok($$SELECT question_editorial.confirm_equivalence('editorial-5', 'editorial-7', 'Ficha', 'Editor')$$,
  '23514', 'schedule_repeats_equivalent_question', 'recusa novo par que tornaria a publicação futura conflitante');
SELECT is((SELECT count(*)::int FROM question_editorial.question_duplicate_candidates
  WHERE question_low_id = 'editorial-5' AND question_high_id = 'editorial-7'), 0, 'a decisão recusada não persiste');

RESET ROLE;
INSERT INTO question_editorial.question_duplicate_candidates (question_low_id, question_high_id, reason, status)
VALUES ('editorial-4', 'editorial-7', 'Ficha', 'pending');
SET LOCAL ROLE ensinamath_editor;
SELECT throws_ok($$SELECT question_editorial.consolidate_questions('editorial-4', 'editorial-7', 'editorial-4', 'Editor')$$,
  '23514', 'schedule_repeats_canonical_question', 'recusa consolidação que criaria conflito canônico na data da publicação');
SELECT is((SELECT status FROM question_editorial.question_duplicate_candidates
  WHERE question_low_id = 'editorial-4' AND question_high_id = 'editorial-7'), 'pending', 'a consolidação recusada não persiste');

RESET ROLE;
SELECT * FROM finish();
ROLLBACK;
\echo ensinamath-pgtap-complete
