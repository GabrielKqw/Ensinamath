-- Keep the public block shape compatible with the table renderer.
SET LOCAL ROLE ensinamath_owner;

CREATE OR REPLACE FUNCTION challenge_access.project_content(body jsonb, allow_solution_assets boolean)
RETURNS jsonb LANGUAGE sql STABLE STRICT SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE WHEN count(*) = count(projected) THEN jsonb_agg(projected ORDER BY ordinal) END
  FROM jsonb_array_elements(body) WITH ORDINALITY AS entry(block, ordinal)
  CROSS JOIN LATERAL (
    SELECT CASE block ->> 'kind'
      WHEN 'text' THEN CASE WHEN jsonb_typeof(block -> 'text') = 'string'
        THEN jsonb_build_object('kind', 'text', 'text', block ->> 'text') END
      WHEN 'math' THEN CASE WHEN jsonb_typeof(block -> 'latex') = 'string'
        THEN jsonb_build_object('kind', 'math', 'latex', block ->> 'latex') END
      WHEN 'table' THEN CASE WHEN CASE
        WHEN jsonb_typeof(block -> 'headers') = 'array' AND jsonb_typeof(block -> 'rows') = 'array'
        THEN jsonb_array_length(block -> 'headers') > 0 AND NOT EXISTS (
          SELECT 1 FROM jsonb_array_elements(block -> 'rows') AS row(cells)
          WHERE CASE WHEN jsonb_typeof(cells) = 'array'
            THEN jsonb_array_length(cells) <> jsonb_array_length(block -> 'headers')
            ELSE true END
        ) END
        AND NOT jsonb_path_exists(block, 'strict $.headers[*] ? (@.type() != "string")', '{}', true)
        AND NOT jsonb_path_exists(block, 'strict $.rows[*][*] ? (@.type() != "string")', '{}', true)
        THEN jsonb_build_object(
          'kind', 'table',
          'headers', jsonb_path_query_array(block, 'strict $.headers[*] ? (@.type() == "string")'),
          'rows', (SELECT coalesce(jsonb_agg(
            jsonb_path_query_array(cells, 'strict $[*] ? (@.type() == "string")') ORDER BY position), '[]'::jsonb)
            FROM jsonb_array_elements(block -> 'rows') WITH ORDINALITY AS row(cells, position))
        ) END
      WHEN 'image' THEN (
        SELECT jsonb_strip_nulls(jsonb_build_object(
          'kind', 'image', 'assetId', a.id, 'alt', block ->> 'alt',
          'caption', CASE WHEN jsonb_typeof(block -> 'caption') = 'string' THEN block ->> 'caption' END,
          'resource', jsonb_build_object('mimeType', a.mime_type, 'width', a.width, 'height', a.height,
            'sourceLabel', a.source_label, 'sourceUrl', a.source_url)
        ))
        FROM question_editorial.content_assets a
        WHERE a.id = CASE WHEN block ->> 'assetId' ~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
          THEN (block ->> 'assetId')::uuid END
          AND jsonb_typeof(block -> 'alt') = 'string'
          AND a.permission_status = 'permitted' AND a.withdrawn_at IS NULL
          AND (a.visibility = 'presentation' OR allow_solution_assets)
      )
    END AS projected
  ) AS projection;
$$;

RESET ROLE;
