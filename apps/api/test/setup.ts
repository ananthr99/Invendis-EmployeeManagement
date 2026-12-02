// Runs in the Workers runtime before each test file: real schema (db/migrations) + demo data (db/seed.sql).
import { applyD1Migrations, env } from 'cloudflare:test';

await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);
const seeded = await env.DB.prepare(`SELECT COUNT(*) AS n FROM employees`).first<{ n: number }>();
if (!seeded?.n) await env.DB.batch(env.TEST_SEED.map((sql) => env.DB.prepare(sql)));
