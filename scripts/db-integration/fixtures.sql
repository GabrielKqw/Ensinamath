CREATE SCHEMA fixture_public;
CREATE SCHEMA fixture_private;
CREATE TABLE fixture_public.presentation (
  id integer PRIMARY KEY,
  title text NOT NULL UNIQUE CHECK (length(title) > 0)
);
CREATE TABLE fixture_private.answer (
  id integer PRIMARY KEY REFERENCES fixture_public.presentation (id),
  answer integer NOT NULL CHECK (answer > 0)
);
INSERT INTO fixture_public.presentation VALUES (1, 'Demonstração');
INSERT INTO fixture_private.answer VALUES (1, 42);
REVOKE ALL ON SCHEMA fixture_public, fixture_private FROM PUBLIC;
REVOKE ALL ON ALL TABLES IN SCHEMA fixture_public, fixture_private FROM PUBLIC;
