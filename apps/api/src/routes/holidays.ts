import { Hono } from 'hono';
import type { AppEnv } from '../env';
import { istToday } from '../lib/http';
import * as holidays from '../repos/holidays';

export const holidayRoutes = new Hono<AppEnv>().get('/', async (c) => {
  const year = Number(c.req.query('year') ?? istToday().slice(0, 4));
  return c.json(await holidays.forYear(c.env.DB, year, c.get('user').locationId));
});
