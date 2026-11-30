BEGIN;
SET LOCAL search_path = tap, pg_catalog;
SELECT plan(12);
SELECT has_table('fixture_public', 'presentation', 'existe apresentação');
SELECT has_table('fixture_private', 'answer', 'existe gabarito');
SELECT col_is_pk('fixture_public', 'presentation', 'id', 'chave primária da apresentação');
SELECT col_is_pk('fixture_private', 'answer', 'id', 'chave primária do gabarito');
SELECT col_is_unique('fixture_public', 'presentation', 'title', 'título único');
SELECT fk_ok('fixture_private', 'answer', 'id', 'fixture_public', 'presentation', 'id', 'gabarito referencia apresentação');
SELECT throws_ok($$INSERT INTO fixture_public.presentation VALUES (2, 'Demonstração')$$,
  '23505', NULL, 'rejeita título repetido');
SELECT throws_ok($$INSERT INTO fixture_private.answer VALUES (2, 10)$$,
  '23503', NULL, 'rejeita gabarito órfão');
SELECT throws_ok($$INSERT INTO fixture_public.presentation VALUES (2, '')$$,
  '23514', NULL, 'rejeita título vazio');
SELECT throws_ok($$UPDATE fixture_private.answer SET answer = 0$$,
  '23514', NULL, 'rejeita resposta fora do domínio sintético');
SELECT ok(NOT has_schema_privilege('public', 'fixture_private', 'USAGE'), 'PUBLIC não acessa o schema privado');
SELECT ok(NOT has_table_privilege('public', 'fixture_private.answer', 'SELECT'), 'PUBLIC não lê o gabarito');
SELECT * FROM finish();
ROLLBACK;
\echo ensinamath-pgtap-complete
