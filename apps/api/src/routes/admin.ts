import { Hono } from 'hono';
import { z } from 'zod';
import type { AppEnv } from '../env';
import { fail, istToday } from '../lib/http';
import { validate } from '../lib/validate';
import { permit } from '../middleware/auth';
import * as yearEnd from '../services/yearEndService';

const yearParam = (v: string | undefined) => {
  const y = Number(v ?? istToday().slice(0, 4));
  if (!Number.isInteger(y) || y < 2000 || y > 2100) fail(400, 'Pick a valid year');
  return y;
};

export const adminRoutes = new Hono<AppEnv>()
  .use(permit('year-end:run'))
  .get('/year-end', async (c) => c.json(await yearEnd.preview(c.env, yearParam(c.req.query('year')))))
  .post(
    '/year-end',
    // The year is typed twice in the UI: a run can't be triggered by a stray click.
    validate('json', z.object({ year: z.number().int(), confirm: z.string() })),
    async (c) => {
      const { year, confirm } = c.req.valid('json');
      if (confirm !== String(year)) fail(400, `Type ${year} to confirm`);
      return c.json(await yearEnd.run(c.env, c.get('user'), yearParam(String(year))));
    },
  );
