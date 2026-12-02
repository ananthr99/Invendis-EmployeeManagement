import { Hono } from 'hono';
import { validate } from '../lib/validate';
import { leaveApplySchema, leaveDraftSchema } from '@portal/shared';
import type { AppEnv } from '../env';
import { istToday } from '../lib/http';
import * as leave from '../repos/leave';
import * as service from '../services/leaveService';

const yearParam = (v: string | undefined) => Number(v ?? istToday().slice(0, 4));

export const leaveRoutes = new Hono<AppEnv>()
  .get('/types', async (c) => c.json(await leave.typesFor(c.env.DB, c.get('user').gender)))
  .get('/balances', async (c) =>
    c.json(await leave.balances(c.env.DB, c.get('user').id, yearParam(c.req.query('year')))),
  )
  .get('/requests', async (c) =>
    c.json(await leave.requests(c.env.DB, c.get('user').id, yearParam(c.req.query('year')))),
  )
  .post('/preview', validate('json', leaveDraftSchema), async (c) =>
    c.json(await service.preview(c.env, c.get('user'), c.req.valid('json'))),
  )
  .post('/requests', validate('json', leaveApplySchema), async (c) =>
    c.json(await service.apply(c.env, c.get('user'), c.req.valid('json')), 201),
  )
  .post('/requests/:id/withdraw', async (c) => {
    await service.withdraw(c.env, c.get('user'), Number(c.req.param('id')));
    return c.json({ ok: true });
  });
