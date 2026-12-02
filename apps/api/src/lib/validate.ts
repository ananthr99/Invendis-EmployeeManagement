import { zValidator } from '@hono/zod-validator';
import type { ValidationTargets } from 'hono';
import type { ZodType } from 'zod';

/**
 * zValidator with the API's standard error shape: { error: string, details: { path, message }[] }.
 * The web client shows `error` and lists `details`, so users see "Invalid email address", not a Zod dump.
 */
export const validate = <Target extends keyof ValidationTargets, T extends ZodType>(
  target: Target,
  schema: T,
) =>
  zValidator(target, schema, (result, c) => {
    if (result.success) return;
    const details = result.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message }));
    return c.json({ error: details[0]?.message ?? 'Invalid request', details }, 400);
  });
