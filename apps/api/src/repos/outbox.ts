export const emailStmt = (db: D1Database, event: string, to: string[], subject: string, html: string) =>
  db
    .prepare(`INSERT INTO email_outbox (event, to_addresses, subject, html) VALUES (?, ?, ?, ?)`)
    .bind(event, [...new Set(to.map((t) => t.toLowerCase()))].join(','), subject, html);

export const auditStmt = (
  db: D1Database,
  actorId: number,
  action: string,
  entity: string,
  entityId: string | number,
  detail?: unknown,
) =>
  db
    .prepare(`INSERT INTO audit_log (actor_id, action, entity, entity_id, detail) VALUES (?, ?, ?, ?, ?)`)
    .bind(actorId, action, entity, String(entityId), detail === undefined ? null : JSON.stringify(detail));

export async function setting(db: D1Database, key: string): Promise<string | null> {
  const r = await db.prepare(`SELECT value FROM settings WHERE key = ?`).bind(key).first<{ value: string }>();
  return r?.value ?? null;
}
