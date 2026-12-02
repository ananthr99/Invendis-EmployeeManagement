import type { Holiday, HolidayInput } from '@portal/shared';

interface Row {
  id: number;
  date: string;
  name: string;
  locations: string | null;
  locationIds: string | null;
  appliesAll: number;
}

export async function forYear(db: D1Database, year: number, locationId: number | null): Promise<Holiday[]> {
  const { results } = await db
    .prepare(
      `SELECT h.id, h.holiday_date AS date, h.name, h.applies_all AS appliesAll,
              group_concat(l.name) AS locations, group_concat(l.id) AS locationIds
       FROM holidays h
       LEFT JOIN holiday_locations hl ON hl.holiday_id = h.id
       LEFT JOIN locations l ON l.id = hl.location_id
       WHERE h.year = ?
       GROUP BY h.id
       ORDER BY h.holiday_date`,
    )
    .bind(year)
    .all<Row>();
  return results.map((r) => ({
    id: r.id,
    date: r.date,
    name: r.name,
    locations: r.appliesAll ? [] : (r.locations?.split(',') ?? []),
    appliesToMe:
      r.appliesAll === 1 ||
      (locationId !== null && (r.locationIds?.split(',').map(Number) ?? []).includes(locationId)),
  }));
}

/** Holiday dates that apply to a location within a range. */
export async function datesFor(
  db: D1Database,
  from: string,
  to: string,
  locationId: number | null,
): Promise<Set<string>> {
  const { results } = await db
    .prepare(
      `SELECT h.holiday_date AS d FROM holidays h
       WHERE h.holiday_date BETWEEN ? AND ?
         AND (h.applies_all = 1 OR EXISTS (SELECT 1 FROM holiday_locations hl WHERE hl.holiday_id = h.id AND hl.location_id = ?))`,
    )
    .bind(from, to, locationId)
    .all<{ d: string }>();
  return new Set(results.map((r) => r.d));
}

export async function create(db: D1Database, h: HolidayInput): Promise<number> {
  const row = await db
    .prepare(`INSERT INTO holidays (holiday_date, year, name, applies_all) VALUES (?, ?, ?, ?) RETURNING id`)
    .bind(h.date, Number(h.date.slice(0, 4)), h.name, h.locationIds.length === 0 ? 1 : 0)
    .first<{ id: number }>();
  const id = row!.id;
  if (h.locationIds.length)
    await db.batch(
      h.locationIds.map((l) => db.prepare(`INSERT INTO holiday_locations VALUES (?, ?)`).bind(id, l)),
    );
  return id;
}

export const removeStmt = (db: D1Database, id: number) =>
  db.prepare(`DELETE FROM holidays WHERE id = ?`).bind(id);
