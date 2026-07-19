-- Run as PostgreSQL superuser (postgres)
-- Creates app user + database for Apex

DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'fitness') THEN
    CREATE USER fitness WITH PASSWORD 'fitness';
  END IF;
END
$$;

SELECT 'CREATE DATABASE apex OWNER fitness'
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'apex')\gexec

GRANT ALL PRIVILEGES ON DATABASE apex TO fitness;
