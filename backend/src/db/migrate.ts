import 'dotenv/config';
import { getPool, runMigrations } from './client';

async function main() {
  console.log('Running migrations...');
  await runMigrations();
  console.log('Migrations complete.');
  await getPool().end();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
