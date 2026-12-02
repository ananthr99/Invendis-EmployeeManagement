import { HTTPException } from 'hono/http-exception';
import type { ContentfulStatusCode } from 'hono/utils/http-status';

export const fail = (status: ContentfulStatusCode, message: string, details?: unknown): never => {
  throw new HTTPException(status, { res: Response.json({ error: message, details }, { status }) });
};

export const istToday = (): string => new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);

export const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
