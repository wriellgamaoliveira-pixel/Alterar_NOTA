CREATE SCHEMA IF NOT EXISTS portal_control;
CREATE TABLE IF NOT EXISTS portal_control.migrations (version integer PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS portal_control.state (id integer PRIMARY KEY CHECK (id = 1), body jsonb NOT NULL);
INSERT INTO portal_control.state (id, body) VALUES (1, '{"requests":[],"audit":[],"sessions":{},"logins":{}}'::jsonb) ON CONFLICT (id) DO NOTHING;
INSERT INTO portal_control.migrations(version) VALUES (1) ON CONFLICT DO NOTHING;
