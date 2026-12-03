CREATE SCHEMA IF NOT EXISTS portal_bk;
CREATE TABLE IF NOT EXISTS portal_bk.migrations (version integer PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS portal_bk.identity (id integer PRIMARY KEY CHECK (id = 1), tenant_id uuid NOT NULL UNIQUE);
CREATE TABLE IF NOT EXISTS portal_bk.revision (id integer PRIMARY KEY CHECK (id = 1), revision bigint NOT NULL DEFAULT 0);
INSERT INTO portal_bk.revision(id) VALUES (1) ON CONFLICT DO NOTHING;
CREATE TABLE IF NOT EXISTS portal_bk.documents (identity text PRIMARY KEY, body jsonb NOT NULL);
INSERT INTO portal_bk.migrations(version) VALUES (1) ON CONFLICT DO NOTHING;
