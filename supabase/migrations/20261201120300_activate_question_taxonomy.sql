SET LOCAL ROLE ensinamath_owner;

-- Keep this snapshot immutable after deployment. The integration suite compares it with the editorial JSON.
DO $seed_taxonomy$
DECLARE
  vocabulary constant jsonb := $taxonomy_v1$
[
  {"id":"algebra","label":"Álgebra","subtopics":[{"id":"algebraic_expressions","label":"Expressões algébricas"},{"id":"algebraic_identities","label":"Produtos notáveis"},{"id":"algebraic_inequalities","label":"Inequações algébricas"},{"id":"equation_systems","label":"Sistemas de equações"},{"id":"factorization","label":"Fatoração"},{"id":"linear_equations","label":"Equações do primeiro grau"},{"id":"polynomial_equations","label":"Equações polinomiais"},{"id":"polynomials","label":"Polinômios"},{"id":"quadratic_equations","label":"Equações do segundo grau"},{"id":"radical_equations","label":"Equações irracionais"}]},
  {"id":"analytic_geometry","label":"Geometria analítica","subtopics":[{"id":"analytic_circles","label":"Circunferência"},{"id":"analytic_intersections","label":"Posições relativas e interseções"},{"id":"analytic_lines","label":"Estudo da reta"},{"id":"conic_sections","label":"Cônicas"},{"id":"coordinate_points_and_distances","label":"Pontos e distâncias"}]},
  {"id":"basic_mathematics","label":"Matemática básica","subtopics":[{"id":"arithmetic_operations","label":"Operações numéricas"},{"id":"divisibility","label":"Divisibilidade"},{"id":"fractions_and_decimals","label":"Frações e decimais"},{"id":"lcm_and_gcd","label":"MMC e MDC"},{"id":"numeral_systems","label":"Sistemas de numeração"},{"id":"powers_and_roots","label":"Potenciação e radiciação"},{"id":"prime_numbers","label":"Números primos"},{"id":"repeating_decimals","label":"Dízimas periódicas"},{"id":"scientific_notation","label":"Notação científica"}]},
  {"id":"combinatorics","label":"Análise combinatória","subtopics":[{"id":"binomial_theorem","label":"Binômio de Newton"},{"id":"combinations","label":"Combinações"},{"id":"constrained_counting","label":"Contagem com restrições"},{"id":"counting_principles","label":"Princípios de contagem"},{"id":"ordered_selections","label":"Arranjos"},{"id":"permutations","label":"Permutações"}]},
  {"id":"complex_numbers","label":"Números complexos","subtopics":[{"id":"complex_algebraic_form","label":"Forma algébrica"},{"id":"complex_operations","label":"Operações"},{"id":"complex_plane","label":"Plano complexo"},{"id":"complex_polar_form","label":"Forma trigonométrica"},{"id":"complex_powers_and_roots","label":"Potenciação e radiciação"}]},
  {"id":"financial_mathematics","label":"Matemática financeira","subtopics":[{"id":"compound_interest","label":"Juros compostos"},{"id":"financial_discounts_and_increases","label":"Descontos e acréscimos financeiros"},{"id":"inflation_and_indices","label":"Inflação e índices"},{"id":"installments_and_financing","label":"Parcelamentos e financiamentos"},{"id":"simple_interest","label":"Juros simples"}]},
  {"id":"functions","label":"Funções","subtopics":[{"id":"absolute_value_equations_and_inequalities","label":"Equações e inequações modulares"},{"id":"absolute_value_functions","label":"Função modular"},{"id":"domain_and_range","label":"Domínio e imagem"},{"id":"exponential_equations_and_inequalities","label":"Equações e inequações exponenciais"},{"id":"exponential_functions","label":"Função exponencial"},{"id":"function_composition_and_inverse","label":"Composição e inversão"},{"id":"function_graphs","label":"Gráficos e transformações"},{"id":"function_properties","label":"Conceitos e propriedades"},{"id":"linear_functions","label":"Função afim"},{"id":"logarithmic_equations_and_inequalities","label":"Equações e inequações logarítmicas"},{"id":"logarithmic_functions","label":"Função logarítmica"},{"id":"piecewise_functions","label":"Funções definidas por partes"},{"id":"quadratic_functions","label":"Função quadrática"},{"id":"rational_functions","label":"Função racional"}]},
  {"id":"matrices_and_determinants","label":"Matrizes e determinantes","subtopics":[{"id":"determinants","label":"Determinantes"},{"id":"matrix_operations","label":"Operações matriciais"},{"id":"matrix_properties","label":"Conceitos de matrizes"}]},
  {"id":"plane_geometry","label":"Geometria plana","subtopics":[{"id":"angles_and_lines","label":"Ângulos e retas"},{"id":"areas_and_perimeters","label":"Áreas e perímetros"},{"id":"circles","label":"Circunferência e círculo"},{"id":"metric_relations","label":"Relações métricas"},{"id":"plane_transformations","label":"Transformações geométricas"},{"id":"polygons","label":"Polígonos"},{"id":"quadrilaterals","label":"Quadriláteros"},{"id":"similarity_and_congruence","label":"Semelhança e congruência"},{"id":"triangles","label":"Triângulos"}]},
  {"id":"probability","label":"Probabilidade","subtopics":[{"id":"classical_probability","label":"Probabilidade clássica"},{"id":"conditional_probability","label":"Probabilidade condicional"},{"id":"event_operations","label":"Operações com eventos"},{"id":"independent_events","label":"Independência de eventos"}]},
  {"id":"quantities_and_measurements","label":"Grandezas e medidas","subtopics":[{"id":"derived_quantities","label":"Grandezas derivadas"},{"id":"dimensional_measurements","label":"Comprimento, área e volume"},{"id":"mass_and_capacity","label":"Massa e capacidade"},{"id":"time_measurement","label":"Tempo"},{"id":"unit_conversion","label":"Conversão de unidades"}]},
  {"id":"ratio_and_proportion","label":"Razão e proporcionalidade","subtopics":[{"id":"compound_rule_of_three","label":"Regra de três composta"},{"id":"percentages","label":"Porcentagem"},{"id":"proportional_quantities","label":"Grandezas proporcionais"},{"id":"ratios_and_proportions","label":"Razões e proporções"},{"id":"scales","label":"Escalas"},{"id":"simple_rule_of_three","label":"Regra de três simples"}]},
  {"id":"sequences_and_progressions","label":"Sequências e progressões","subtopics":[{"id":"arithmetic_progressions","label":"Progressão aritmética"},{"id":"geometric_progressions","label":"Progressão geométrica"},{"id":"geometric_series","label":"Séries geométricas"},{"id":"sequence_patterns","label":"Sequências e padrões"}]},
  {"id":"sets","label":"Conjuntos","subtopics":[{"id":"number_sets","label":"Conjuntos numéricos"},{"id":"real_intervals","label":"Intervalos reais"},{"id":"set_operations","label":"Operações com conjuntos"},{"id":"venn_diagrams","label":"Diagramas de Venn"}]},
  {"id":"solid_geometry","label":"Geometria espacial","subtopics":[{"id":"composite_solids","label":"Sólidos compostos"},{"id":"cones","label":"Cones"},{"id":"cylinders","label":"Cilindros"},{"id":"inscribed_and_circumscribed_solids","label":"Inscrição e circunscrição"},{"id":"polyhedra","label":"Poliedros"},{"id":"prisms","label":"Prismas"},{"id":"pyramids","label":"Pirâmides"},{"id":"solid_nets","label":"Planificação de sólidos"},{"id":"spatial_positions","label":"Geometria de posição"},{"id":"spheres","label":"Esferas"}]},
  {"id":"statistics","label":"Estatística","subtopics":[{"id":"central_tendency","label":"Medidas de tendência central"},{"id":"critical_data_interpretation","label":"Interpretação crítica de dados"},{"id":"dispersion_measures","label":"Medidas de dispersão"},{"id":"frequency_distributions","label":"Distribuições de frequência"},{"id":"sampling","label":"Amostragem"},{"id":"statistical_charts_and_tables","label":"Gráficos e tabelas"}]},
  {"id":"trigonometry","label":"Trigonometria","subtopics":[{"id":"right_triangle_trigonometry","label":"Triângulo retângulo"},{"id":"sine_and_cosine_laws","label":"Lei dos senos e dos cossenos"},{"id":"trigonometric_equations","label":"Equações trigonométricas"},{"id":"trigonometric_functions","label":"Funções trigonométricas"},{"id":"trigonometric_identities","label":"Identidades trigonométricas"},{"id":"unit_circle","label":"Ciclo trigonométrico"}]}
]
$taxonomy_v1$;
BEGIN
  PERFORM question_editorial.lock_writes();
  LOCK TABLE question_catalog.question_versions IN ACCESS EXCLUSIVE MODE;

  INSERT INTO question_catalog.subjects (id, label)
  SELECT id, label FROM jsonb_to_recordset(vocabulary) AS s(id text, label text)
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO question_catalog.subtopics (id, subject_id, label)
  SELECT t.id, s.id, t.label
  FROM jsonb_to_recordset(vocabulary) AS s(id text, subtopics jsonb)
  CROSS JOIN LATERAL jsonb_to_recordset(s.subtopics) AS t(id text, label text)
  ON CONFLICT (id) DO NOTHING;

  IF vocabulary IS DISTINCT FROM (
    SELECT jsonb_agg(jsonb_build_object(
      'id', s.id, 'label', s.label, 'subtopics', (
        SELECT jsonb_agg(jsonb_build_object('id', t.id, 'label', t.label) ORDER BY t.id COLLATE pg_catalog."C")
        FROM question_catalog.subtopics t WHERE t.subject_id = s.id AND t.deactivated_at IS NULL
      )
    ) ORDER BY s.id COLLATE pg_catalog."C")
    FROM question_catalog.subjects s WHERE s.deactivated_at IS NULL
  ) OR EXISTS (SELECT 1 FROM question_catalog.subjects WHERE deactivated_at IS NOT NULL)
    OR EXISTS (SELECT 1 FROM question_catalog.subtopics WHERE deactivated_at IS NOT NULL) THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'taxonomy_catalog_mismatch';
  END IF;
END;
$seed_taxonomy$;

DO $require_mapping$
BEGIN
  IF EXISTS (SELECT 1 FROM question_catalog.question_versions WHERE primary_subtopic_id IS NULL) THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'taxonomy_legacy_mapping_required';
  END IF;
END;
$require_mapping$;

ALTER TABLE question_catalog.question_versions ALTER COLUMN primary_subtopic_id SET NOT NULL;

GRANT SELECT (label) ON question_catalog.subjects, question_catalog.subtopics TO ensinamath_editor_exec;

CREATE OR REPLACE FUNCTION question_editorial.guard_primary_taxonomy() RETURNS trigger
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF TG_OP = 'INSERT' OR NEW.primary_subtopic_id IS DISTINCT FROM OLD.primary_subtopic_id
    OR (OLD.status = 'draft' AND NEW.status = 'approved') THEN
    PERFORM question_editorial.require_active_subtopic(NEW.primary_subtopic_id);
    IF EXISTS (SELECT 1 FROM question_editorial.question_version_secondary_topics t
      WHERE t.version_id = NEW.id AND t.subtopic_id = NEW.primary_subtopic_id) THEN
      RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'taxonomy_repeats_primary';
    END IF;
  END IF;
  IF TG_OP = 'UPDATE' AND OLD.status = 'draft' AND NEW.status = 'approved' THEN
    IF NOT EXISTS (
      SELECT 1 FROM question_catalog.subtopics t JOIN question_catalog.subjects s ON s.id = t.subject_id
      WHERE t.id = NEW.primary_subtopic_id
        AND s.label COLLATE pg_catalog."C" = NEW.subject
        AND t.label COLLATE pg_catalog."C" = NEW.subtopic
    ) THEN
      RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'taxonomy_labels_mismatch';
    END IF;
    PERFORM question_editorial.require_active_subtopic(t.subtopic_id)
    FROM question_editorial.question_version_secondary_topics t WHERE t.version_id = NEW.id;
  END IF;
  RETURN NULL;
END;
$$;

RESET ROLE;
