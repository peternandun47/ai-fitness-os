-- Run as PostgreSQL superuser (postgres)
-- Creates app user + database for AI Fitness OS

DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'fitness') THEN
    CREATE USER fitness WITH PASSWORD 'fitness';
  END IF;
END
$$;

SELECT 'CREATE DATABASE ai_fitness_os OWNER fitness'
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'ai_fitness_os')\gexec

GRANT ALL PRIVILEGES ON DATABASE ai_fitness_os TO fitness;
