-- Applied by the restricted migrator inside the CLI migration transaction.
-- Align editorial validation with challenge_access.project_content. Before this
-- change a table with no headers, ragged rows or non-string cells passed approval
-- but projected to NULL, so read_today dropped the whole challenge and grade_item
-- returned no correction. Approved versions stay frozen. Scheduling and publication
-- revalidate them, so a frozen version with such a table can no longer be scheduled.
SET LOCAL ROLE ensinamath_owner;

CREATE OR REPLACE FUNCTION question_editorial.validate_content(body jsonb, in_solution boolean) RETURNS void
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  block jsonb;
  asset uuid;
BEGIN
  IF jsonb_typeof(body) IS DISTINCT FROM 'array' OR body = '[]' THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'content_blocks_invalid';
  END IF;

  FOR block IN SELECT value FROM jsonb_array_elements(body) LOOP
    IF (CASE block ->> 'kind'
      WHEN 'text' THEN jsonb_typeof(block -> 'text') = 'string' AND block ->> 'text' ~ '[^[:space:]]'
      WHEN 'math' THEN jsonb_typeof(block -> 'latex') = 'string' AND block ->> 'latex' ~ '[^[:space:]]'
      WHEN 'table' THEN CASE
        WHEN jsonb_typeof(block -> 'headers') = 'array' AND jsonb_typeof(block -> 'rows') = 'array'
        THEN jsonb_array_length(block -> 'headers') > 0
          AND NOT jsonb_path_exists(block, 'strict $.headers[*] ? (@.type() != "string")', '{}', true)
          AND NOT EXISTS (
            SELECT 1 FROM jsonb_array_elements(block -> 'rows') AS row(cells)
            WHERE CASE WHEN jsonb_typeof(cells) = 'array'
              THEN jsonb_array_length(cells) <> jsonb_array_length(block -> 'headers')
              ELSE true END
          )
          AND NOT jsonb_path_exists(block, 'strict $.rows[*][*] ? (@.type() != "string")', '{}', true)
        ELSE false END
      WHEN 'image' THEN jsonb_typeof(block -> 'alt') = 'string'
        AND (NOT block ? 'caption' OR jsonb_typeof(block -> 'caption') = 'string')
      ELSE false
    END) IS NOT TRUE OR (block ? 'assetId' AND block ->> 'kind' <> 'image') THEN
      RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'content_block_invalid';
    END IF;

    IF block ->> 'kind' = 'image' THEN
      IF (jsonb_typeof(block -> 'assetId') = 'string'
        AND block ->> 'assetId' ~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
        AND NOT block ? 'src') IS NOT TRUE THEN
        RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'content_asset_reference_invalid';
      END IF;
      asset := (block ->> 'assetId')::uuid;
      IF NOT EXISTS (
        SELECT 1 FROM question_editorial.content_assets a
        WHERE a.id = asset AND a.withdrawn_at IS NULL AND (in_solution OR a.visibility = 'presentation')
          AND question_editorial.verified_permission(
            a.permission_status, a.permission_evidence, a.provenance_reviewer_ref, a.provenance_reviewed_at)
      ) THEN
        RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'content_asset_ineligible';
      END IF;
    END IF;
  END LOOP;
END;
$$;

RESET ROLE;
