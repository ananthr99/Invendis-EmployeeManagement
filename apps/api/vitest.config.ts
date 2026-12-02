import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { cloudflareTest, readD1Migrations } from '@cloudflare/vitest-plugin';
import { defineConfig } from 'vitest/config';

const root = (p: string) => fileURLToPath(new URL(p, import.meta.url));

/** seed.sql split into statements (it has no semicolons inside strings except at statement ends). */
const seedStatements = () =>
  readFileSync(root('../../db/seed.sql'), 'utf8')
    .split(/;\s*\n/)
    .map((s) => s.replace(/^\s*--.*$/gm, '').trim())
    .filter(Boolean);

export default defineConfig(async () => ({
  plugins: [
    cloudflareTest({
      miniflare: {
        compatibilityDate: '2026-11-01',
        d1Databases: ['DB'],
        r2Buckets: ['FILES'],
        bindings: {
          ENVIRONMENT: 'local',
          APP_URL: 'http://localhost:5173',
          ENTRA_TENANT_ID: '00000000-0000-0000-0000-000000000000',
          ENTRA_CLIENT_ID: '00000000-0000-0000-0000-000000000000',
          TEST_MIGRATIONS: await readD1Migrations(root('../../db/migrations')),
          TEST_SEED: seedStatements(),
        },
      },
    }),
  ],
  test: {
    include: ['test/**/*.test.ts', 'src/**/*.test.ts'],
    setupFiles: ['./test/setup.ts'],
  },
}));
