INSERT INTO question_catalog.subjects (id, label) VALUES
  ('test_geometry', 'Geometria de teste'), ('test_algebra', 'Álgebra de teste');

INSERT INTO question_catalog.subtopics (id, subject_id, label) VALUES
  ('test_area', 'test_geometry', 'Área de teste'),
  ('test_angles', 'test_geometry', 'Ângulos de teste'),
  ('test_lines', 'test_geometry', 'Retas de teste'),
  ('test_solids', 'test_geometry', 'Sólidos de teste'),
  ('test_equations', 'test_algebra', 'Equações de teste');
