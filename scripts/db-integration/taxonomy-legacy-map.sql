CREATE TEMP TABLE legacy_taxonomy_map (
  version_id uuid PRIMARY KEY,
  expected_subject text NOT NULL,
  expected_subtopic text NOT NULL,
  subtopic_id text NOT NULL
) ON COMMIT DROP;

-- These UUIDs and labels belong exclusively to the synthetic upgrade fixture.
INSERT INTO pg_temp.legacy_taxonomy_map VALUES
  (md5('version-1')::uuid, 'Tema', 'Subtema', 'areas_and_perimeters'),
  (md5('version-2')::uuid, 'Tema', 'Subtema', 'areas_and_perimeters'),
  (md5('version-3')::uuid, 'Tema', 'Subtema', 'areas_and_perimeters'),
  (md5('version-4')::uuid, 'Tema', 'Subtema', 'areas_and_perimeters'),
  (md5('version-5')::uuid, 'Tema', 'Subtema', 'areas_and_perimeters'),
  (md5('version-6')::uuid, 'Tema', 'Subtema', 'areas_and_perimeters'),
  (md5('version-7')::uuid, 'Tema', 'Subtema', 'areas_and_perimeters'),
  (md5('version-8')::uuid, 'Tema', 'Subtema', 'areas_and_perimeters'),
  (md5('version-9')::uuid, 'Tema', 'Subtema', 'areas_and_perimeters'),
  (md5('legacy-100')::uuid, 'Tema', 'Subtema', 'areas_and_perimeters');
