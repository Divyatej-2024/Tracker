-- Provision once in a dedicated Tracker database; no existing data is modified.
CREATE TABLE IF NOT EXISTS tracker_applications (id text PRIMARY KEY, payload jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS tracker_logs (id text PRIMARY KEY, payload jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS tracker_documents (id text PRIMARY KEY, payload jsonb NOT NULL, content bytea NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
