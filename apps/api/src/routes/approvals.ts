import { Hono } from 'hono';
import { validate } from '../lib/validate';
import { approvalActionSchema, can } from '@portal/shared';
import type { AppEnv } from '../env';
import { permit } from '../middleware/auth';
import * as approvals from '../repos/approvals';
import * as service from '../services/approvalService';

export const approvalRoutes = new Hono<AppEnv>()
  .use(permit('approvals:act'))
  .get('/', async (c) => {
    const user = c.get('user');
    const scope = c.req.query('scope') === 'all' && can(user.roles, 'approvals:override') ? 'all' : 'mine';
    return c.json(await approvals.queue(c.env.DB, user, scope));
  })
  .post('/:stepId', validate('json', approvalActionSchema), async (c) =>
    c.json(await service.act(c.env, c.get('user'), Number(c.req.param('stepId')), c.req.valid('json'))),
  );
