import { Pool, PoolClient } from 'pg';
import * as fs from 'fs';
import * as path from 'path';
import { AsyncLocalStorage } from 'node:async_hooks';

let pool: Pool | null = null;
const transaction = new AsyncLocalStorage<{ client: PoolClient; savepoint: number }>();

function resolveDatabaseUrl(): string {
  const url = process.env.DATABASE_URL?.trim();
  if (url) return url;

  const onHostedRuntime = process.env.NODE_ENV === 'production' || Boolean(process.env.RAILWAY_ENVIRONMENT);
  if (onHostedRuntime) {
    throw new Error(
      'DATABASE_URL is not set. In Railway: add a Postgres database, then reference its DATABASE_URL on this service (Variables → Add reference).'
    );
  }

  return 'postgresql://fitness:fitness@localhost:5432/apex';
}

export function getPool(): Pool {
  if (!pool) {
    pool = new Pool({
      connectionString: resolveDatabaseUrl(),
      connectionTimeoutMillis: 5_000,
    });
  }
  return pool;
}

export async function withUserContext<T>(
  userId: string,
  fn: (client: PoolClient) => Promise<T>
): Promise<T> {
  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    await client.query(`SET LOCAL app.current_user_id = '${userId}'`);
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
}

export async function withTransaction<T>(run: () => Promise<T>): Promise<T> {
  const active = transaction.getStore();
  if (active) {
    const savepoint = `fitness_write_${++active.savepoint}`;
    await active.client.query(`SAVEPOINT ${savepoint}`);
    try {
      const result = await run();
      await active.client.query(`RELEASE SAVEPOINT ${savepoint}`);
      return result;
    } catch (error) {
      await active.client.query(`ROLLBACK TO SAVEPOINT ${savepoint}`);
      await active.client.query(`RELEASE SAVEPOINT ${savepoint}`);
      throw error;
    }
  }

  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    const result = await transaction.run({ client, savepoint: 0 }, run);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

export async function query<T = unknown>(text: string, params?: unknown[]): Promise<T[]> {
  const result = await (transaction.getStore()?.client ?? getPool()).query(text, params);
  return result.rows as T[];
}

export async function queryOne<T = unknown>(text: string, params?: unknown[]): Promise<T | null> {
  const rows = await query<T>(text, params);
  return rows[0] ?? null;
}

export async function runMigrations(): Promise<void> {
  const migrationsDir = path.join(__dirname, '../../../supabase/migrations');
  const files = fs.readdirSync(migrationsDir).filter((f) => f.endsWith('.sql')).sort();

  await getPool().query(`
    CREATE TABLE IF NOT EXISTS _migrations (
      id SERIAL PRIMARY KEY,
      name TEXT UNIQUE NOT NULL,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  for (const file of files) {
    const applied = await queryOne<{ name: string }>(
      'SELECT name FROM _migrations WHERE name = $1',
      [file]
    );
    if (applied) continue;

    const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf-8');
    const client = await getPool().connect();
    try {
      await client.query('BEGIN');
      await client.query(sql);
      await client.query('INSERT INTO _migrations (name) VALUES ($1)', [file]);
      await client.query('COMMIT');
      console.log(`Applied migration: ${file}`);
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    } finally {
      client.release();
    }
  }
}
