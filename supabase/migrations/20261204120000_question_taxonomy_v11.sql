SET LOCAL ROLE ensinamath_owner;

INSERT INTO question_catalog.subtopics (id, subject_id, label) VALUES
  ('modular_arithmetic_and_congruences', 'basic_mathematics', 'Aritmética modular e congruências'),
  ('constrained_optimization', 'algebra', 'Otimização com restrições'),
  ('functional_equations', 'functions', 'Equações funcionais'),
  ('recurrences', 'sequences_and_progressions', 'Recorrências'),
  ('analytic_cartesian_transformations', 'analytic_geometry', 'Transformações no plano cartesiano'),
  ('vectors_and_dot_product', 'analytic_geometry', 'Vetores e produto escalar'),
  ('solid_cross_sections', 'solid_geometry', 'Secções planas de sólidos'),
  ('cavalieri_principle', 'solid_geometry', 'Princípio de Cavalieri'),
  ('trigonometric_inequalities', 'trigonometry', 'Inequações trigonométricas'),
  ('symmetry_counting', 'combinatorics', 'Contagem por simetrias'),
  ('geometric_probability', 'probability', 'Probabilidade geométrica'),
  ('total_probability_and_bayes', 'probability', 'Probabilidade total e teorema de Bayes');

RESET ROLE;
