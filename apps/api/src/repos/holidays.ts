import type { Holiday, HolidayAdminRow, HolidayInput } from '@portal/shared';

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

/** Holidays of a year for the HR admin screen, with the location ids they apply to (empty = all). */
export async function forAdmin(db: D1Database, year: number): Promise<HolidayAdminRow[]> {
  const { results } = await db
    .prepare(
      `SELECT h.id, h.holiday_date AS date, h.name, h.applies_all AS appliesAll, group_concat(hl.location_id) AS ids
       FROM holidays h LEFT JOIN holiday_locations hl ON hl.holiday_id = h.id
       WHERE h.year = ? GROUP BY h.id ORDER BY h.holiday_date`,
    )
    .bind(year)
    .all<{ id: number; date: string; name: string; appliesAll: number; ids: string | null }>();
  return results.map((r) => ({
    id: r.id,
    date: r.date,
    name: r.name,
    locationIds: r.appliesAll ? [] : (r.ids?.split(',').map(Number) ?? []),
  }));
}

export async function exists(db: D1Database, id: number): Promise<boolean> {
  return (await db.prepare(`SELECT 1 FROM holidays WHERE id = ?`).bind(id).first()) !== null;
}

/** Another holiday with the same date and name (the table's unique key). */
export async function duplicateOf(db: D1Database, h: HolidayInput, exceptId: number | null) {
  const r = await db
    .prepare(`SELECT id FROM holidays WHERE holiday_date = ? AND name = ? COLLATE NOCASE AND id IS NOT ?`)
    .bind(h.date, h.name, exceptId)
    .first<{ id: number }>();
  return r?.id ?? null;
}

const locationStmts = (db: D1Database, idSql: string, idArgs: unknown[], locationIds: number[]) =>
  locationIds.map((l) =>
    db
      .prepare(`INSERT INTO holiday_locations (holiday_id, location_id) VALUES (${idSql}, ?)`)
      .bind(...idArgs, l),
  );

/** Insert + its locations as one batch (one transaction). */
export function createStmts(db: D1Database, h: HolidayInput) {
  return [
    db
      .prepare(`INSERT INTO holidays (holiday_date, year, name, applies_all) VALUES (?, ?, ?, ?)`)
      .bind(h.date, Number(h.date.slice(0, 4)), h.name, h.locationIds.length === 0 ? 1 : 0),
    // Look the new row up by its unique key, so this works inside the same batch.
    ...locationStmts(
      db,
      `(SELECT id FROM holidays WHERE holiday_date = ? AND name = ?)`,
      [h.date, h.name],
      h.locationIds,
    ),
  ];
}

export function updateStmts(db: D1Database, id: number, h: HolidayInput) {
  return [
    db
      .prepare(`UPDATE holidays SET holiday_date = ?, year = ?, name = ?, applies_all = ? WHERE id = ?`)
      .bind(h.date, Number(h.date.slice(0, 4)), h.name, h.locationIds.length === 0 ? 1 : 0, id),
    db.prepare(`DELETE FROM holiday_locations WHERE holiday_id = ?`).bind(id),
    ...locationStmts(db, '?', [id], h.locationIds),
  ];
}

export const removeStmt = (db: D1Database, id: number) =>
  db.prepare(`DELETE FROM holidays WHERE id = ?`).bind(id);
