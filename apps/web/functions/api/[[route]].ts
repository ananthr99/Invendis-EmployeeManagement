// Every /api/* request is handled by the Hono app in apps/api.
import { handle } from 'hono/cloudflare-pages';
import app from '@portal/api';

export const onRequest = handle(app);
