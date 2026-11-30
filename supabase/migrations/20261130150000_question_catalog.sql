CREATE SCHEMA question_catalog;
CREATE SCHEMA question_editorial;

REVOKE ALL ON SCHEMA question_catalog, question_editorial FROM PUBLIC, anon, authenticated, service_role;

CREATE TABLE question_catalog.questions (
  id text PRIMARY KEY,
  canonical_question_id text,
  ingest_key text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT questions_id_check CHECK (id ~ '[^[:space:]]'),
  CONSTRAINT questions_canonical_id_check CHECK (canonical_question_id <> id),
  CONSTRAINT questions_canonical_id_fkey FOREIGN KEY (canonical_question_id)
    REFERENCES question_catalog.questions (id) ON DELETE RESTRICT,
  CONSTRAINT questions_ingest_key_check CHECK (ingest_key IS NULL OR ingest_key ~ '[^[:space:]]'),
  CONSTRAINT questions_ingest_key_key UNIQUE (ingest_key)
);

CREATE INDEX questions_canonical_question_id_idx ON question_catalog.questions (canonical_question_id);

CREATE TABLE question_editorial.supporting_texts (
  id uuid PRIMARY KEY,
  content jsonb NOT NULL,
  content_format smallint NOT NULL,
  source_label text NOT NULL,
  source_url text,
  permission_status text NOT NULL,
  permission_evidence text,
  provenance_reviewer_ref text,
  provenance_reviewed_at timestamptz,
  withdrawn_at timestamptz,
  withdrawal_reason text,
  CONSTRAINT supporting_texts_content_check CHECK (
    CASE WHEN jsonb_typeof(content) = 'array' THEN jsonb_array_length(content) > 0 ELSE false END
  ),
  CONSTRAINT supporting_texts_content_format_check CHECK (content_format = 1),
  CONSTRAINT supporting_texts_source_label_check CHECK (source_label ~ '[^[:space:]]'),
  CONSTRAINT supporting_texts_permission_status_check CHECK (permission_status IN ('unverified', 'permitted', 'denied')),
  CONSTRAINT supporting_texts_permission_evidence_check CHECK (
    permission_status <> 'permitted' OR (permission_evidence IS NOT NULL AND permission_evidence ~ '[^[:space:]]')
  ),
  CONSTRAINT supporting_texts_withdrawal_check CHECK (
    (withdrawn_at IS NULL AND withdrawal_reason IS NULL) OR
    (withdrawn_at IS NOT NULL AND withdrawal_reason IS NOT NULL AND withdrawal_reason ~ '[^[:space:]]')
  )
);

CREATE TABLE question_catalog.question_versions (
  id uuid PRIMARY KEY,
  question_id text NOT NULL,
  version_no integer NOT NULL,
  difficulty text NOT NULL,
  subject text NOT NULL,
  subtopic text NOT NULL,
  statement jsonb NOT NULL,
  content_format smallint NOT NULL,
  supporting_text_id uuid,
  status text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  math_reviewer_ref text,
  math_reviewed_at timestamptz,
  math_review_evidence text,
  withdrawn_at timestamptz,
  withdrawal_reason text,
  CONSTRAINT question_versions_question_id_fkey FOREIGN KEY (question_id)
    REFERENCES question_catalog.questions (id) ON DELETE RESTRICT,
  CONSTRAINT question_versions_supporting_text_id_fkey FOREIGN KEY (supporting_text_id)
    REFERENCES question_editorial.supporting_texts (id) ON DELETE RESTRICT,
  CONSTRAINT question_versions_question_version_key UNIQUE (question_id, version_no),
  CONSTRAINT question_versions_identity_key UNIQUE (id, question_id, difficulty),
  CONSTRAINT question_versions_version_no_check CHECK (version_no > 0),
  CONSTRAINT question_versions_difficulty_check CHECK (difficulty IN ('easy', 'medium', 'hard')),
  CONSTRAINT question_versions_subject_check CHECK (subject ~ '[^[:space:]]'),
  CONSTRAINT question_versions_subtopic_check CHECK (subtopic ~ '[^[:space:]]'),
  CONSTRAINT question_versions_statement_check CHECK (
    CASE WHEN jsonb_typeof(statement) = 'array' THEN jsonb_array_length(statement) > 0 ELSE false END
  ),
  CONSTRAINT question_versions_content_format_check CHECK (content_format = 1),
  CONSTRAINT question_versions_status_check CHECK (status IN ('draft', 'approved', 'withdrawn')),
  CONSTRAINT question_versions_math_review_check CHECK (
    status <> 'approved' OR (
      math_reviewer_ref IS NOT NULL AND math_reviewer_ref ~ '[^[:space:]]' AND
      math_reviewed_at IS NOT NULL AND
      math_review_evidence IS NOT NULL AND math_review_evidence ~ '[^[:space:]]'
    )
  ),
  CONSTRAINT question_versions_withdrawal_check CHECK (
    status <> 'withdrawn' OR
    (withdrawn_at IS NOT NULL AND withdrawal_reason IS NOT NULL AND withdrawal_reason ~ '[^[:space:]]')
  )
);

CREATE INDEX question_versions_supporting_text_id_idx ON question_catalog.question_versions (supporting_text_id);

CREATE TABLE question_catalog.question_alternatives (
  version_id uuid NOT NULL,
  id text NOT NULL,
  position smallint NOT NULL,
  content jsonb NOT NULL,
  CONSTRAINT question_alternatives_pkey PRIMARY KEY (version_id, id),
  CONSTRAINT question_alternatives_version_id_fkey FOREIGN KEY (version_id)
    REFERENCES question_catalog.question_versions (id) ON DELETE RESTRICT,
  CONSTRAINT question_alternatives_version_position_key UNIQUE (version_id, position),
  CONSTRAINT question_alternatives_id_check CHECK (id ~ '[^[:space:]]'),
  CONSTRAINT question_alternatives_position_check CHECK (position > 0),
  CONSTRAINT question_alternatives_content_check CHECK (
    CASE WHEN jsonb_typeof(content) = 'array' THEN jsonb_array_length(content) > 0 ELSE false END
  )
);

CREATE TABLE question_editorial.question_sources (
  version_id uuid PRIMARY KEY,
  kind text NOT NULL,
  author text,
  source_name text,
  institution text,
  exam_name text,
  exam_year integer,
  phase text,
  original_reference text,
  official_url text,
  document_reference text,
  document_pages integer[],
  document_sha256 bytea,
  import_batch_ref text,
  permission_status text NOT NULL,
  permission_evidence text,
  provenance_reviewer_ref text,
  provenance_reviewed_at timestamptz,
  CONSTRAINT question_sources_version_id_fkey FOREIGN KEY (version_id)
    REFERENCES question_catalog.question_versions (id) ON DELETE RESTRICT,
  CONSTRAINT question_sources_kind_check CHECK (kind IN ('authorial', 'external')),
  CONSTRAINT question_sources_authorial_check CHECK (
    kind <> 'authorial' OR (
      institution IS NULL AND exam_name IS NULL AND exam_year IS NULL AND phase IS NULL AND
      original_reference IS NULL AND official_url IS NULL
    )
  ),
  CONSTRAINT question_sources_document_sha256_check CHECK (
    document_sha256 IS NULL OR octet_length(document_sha256) = 32
  ),
  CONSTRAINT question_sources_permission_status_check CHECK (permission_status IN ('unverified', 'permitted', 'denied')),
  CONSTRAINT question_sources_permission_evidence_check CHECK (
    permission_status <> 'permitted' OR (permission_evidence IS NOT NULL AND permission_evidence ~ '[^[:space:]]')
  )
);

CREATE TABLE question_editorial.content_assets (
  id uuid PRIMARY KEY,
  visibility text NOT NULL,
  storage_kind text NOT NULL,
  object_key text NOT NULL,
  mime_type text NOT NULL,
  width integer NOT NULL,
  height integer NOT NULL,
  sha256 bytea NOT NULL,
  source_label text NOT NULL,
  source_url text,
  permission_status text NOT NULL,
  permission_evidence text,
  provenance_reviewer_ref text,
  provenance_reviewed_at timestamptz,
  withdrawn_at timestamptz,
  withdrawal_reason text,
  CONSTRAINT content_assets_visibility_check CHECK (visibility IN ('presentation', 'solution_only')),
  CONSTRAINT content_assets_storage_kind_check CHECK (storage_kind IN ('local', 'object')),
  CONSTRAINT content_assets_storage_object_key UNIQUE (storage_kind, object_key),
  CONSTRAINT content_assets_object_key_check CHECK (object_key ~ '[^[:space:]]'),
  CONSTRAINT content_assets_mime_type_check CHECK (mime_type ~ '[^[:space:]]'),
  CONSTRAINT content_assets_dimensions_check CHECK (width > 0 AND height > 0),
  CONSTRAINT content_assets_sha256_check CHECK (octet_length(sha256) = 32),
  CONSTRAINT content_assets_source_label_check CHECK (source_label ~ '[^[:space:]]'),
  CONSTRAINT content_assets_permission_status_check CHECK (permission_status IN ('unverified', 'permitted', 'denied')),
  CONSTRAINT content_assets_permission_evidence_check CHECK (
    permission_status <> 'permitted' OR (permission_evidence IS NOT NULL AND permission_evidence ~ '[^[:space:]]')
  ),
  CONSTRAINT content_assets_withdrawal_check CHECK (
    (withdrawn_at IS NULL AND withdrawal_reason IS NULL) OR
    (withdrawn_at IS NOT NULL AND withdrawal_reason IS NOT NULL AND withdrawal_reason ~ '[^[:space:]]')
  )
);

CREATE TABLE question_editorial.question_duplicate_candidates (
  question_low_id text NOT NULL,
  question_high_id text NOT NULL,
  reason text NOT NULL,
  status text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  reviewer_ref text,
  reviewed_at timestamptz,
  CONSTRAINT question_duplicate_candidates_pkey PRIMARY KEY (question_low_id, question_high_id),
  CONSTRAINT question_duplicate_candidates_low_id_fkey FOREIGN KEY (question_low_id)
    REFERENCES question_catalog.questions (id) ON DELETE RESTRICT,
  CONSTRAINT question_duplicate_candidates_high_id_fkey FOREIGN KEY (question_high_id)
    REFERENCES question_catalog.questions (id) ON DELETE RESTRICT,
  CONSTRAINT question_duplicate_candidates_order_check CHECK (
    question_low_id COLLATE pg_catalog."C" < question_high_id COLLATE pg_catalog."C"
  ),
  CONSTRAINT question_duplicate_candidates_reason_check CHECK (reason ~ '[^[:space:]]'),
  CONSTRAINT question_duplicate_candidates_status_check CHECK (status IN ('pending', 'same', 'distinct')),
  CONSTRAINT question_duplicate_candidates_review_check CHECK (
    status = 'pending' OR (reviewer_ref IS NOT NULL AND reviewer_ref ~ '[^[:space:]]' AND reviewed_at IS NOT NULL)
  )
);

CREATE INDEX question_duplicate_candidates_high_id_idx ON question_editorial.question_duplicate_candidates (question_high_id);

REVOKE ALL ON ALL TABLES IN SCHEMA question_catalog, question_editorial FROM PUBLIC, anon, authenticated, service_role;
