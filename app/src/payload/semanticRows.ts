/**
 * The API's one read row, as the app's transport boundary reads it (#1228 T1).
 *
 * Every semantic read answers with one `result` container. For the `facts` and
 * cohort intents it is a list of Cellule rows in one schema (`api/read_rows.py`):
 * `territory`, `cellule` (the resource's declared coordinate values), `value`,
 * `status`, `label`, `unit`, `observation_period`, `availability`,
 * `completeness`, `denominator_semantics`, `support_count`, `denominator_count`,
 * `state_role`, `missing_reason`, `anchor_count`, `anchor`, `relation`, `rider`,
 * `sources`. The comparison intent answers with its one comparison result.
 *
 * This module is the only place that knows that layout. Feature adapters ask it
 * for rows, for one coordinate value, and for a row's provenance; none of them
 * branches on a storage shape.
 */

export type Row = Record<string, unknown>

export function isRecord(value: unknown): value is Row {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function isText(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0
}

/** The one row list of a read body, or a refusal naming the offending field. */
export function readRows(payload: unknown, field: string): Row[] {
  if (!isRecord(payload) || !Array.isArray(payload.result)) {
    throw new Error(`Réponse sémantique sans lignes : ${field}`)
  }
  return payload.result.map((row) => {
    if (!isRecord(row)) throw new Error(`Ligne sémantique invalide : ${field}`)
    return row
  })
}

/** One declared coordinate value of a row (never a storage axis name). */
export function rowCoordinate(row: Row, axis: string): unknown {
  return isRecord(row.cellule) ? row.cellule[axis] : undefined
}

/** A row's provenance in the shared source/vintage vocabulary. */
export function rowSources(row: Row): Row[] {
  if (row.sources === undefined || row.sources === null) return []
  if (!Array.isArray(row.sources)) throw new Error('Provenance de ligne sémantique invalide')
  return row.sources.map((source) => {
    if (!isRecord(source)) throw new Error('Provenance de ligne sémantique invalide')
    return source
  })
}

export interface TerritoryRows {
  territory: Row
  rows: Row[]
}

/**
 * Group rows by their territory, in the published cohort order when the
 * envelope carries one. A member with no row keeps an empty group: absence is
 * a reading, not a missing key (ADR-0050 decision 2 / T2 keeps the wording).
 */
export function groupRowsByTerritory(rows: Row[], members?: unknown): TerritoryRows[] {
  const groups = new Map<string, TerritoryRows>()
  const order: string[] = []
  const push = (territory: Row): TerritoryRows => {
    const id = String(territory.id ?? '')
    let group = groups.get(id)
    if (!group) {
      group = { territory, rows: [] }
      groups.set(id, group)
      order.push(id)
    }
    return group
  }
  if (Array.isArray(members)) {
    for (const member of members) {
      if (isRecord(member) && isText(member.id)) push(member)
    }
  }
  for (const row of rows) {
    if (!isRecord(row.territory)) throw new Error('Ligne sémantique sans territoire')
    push(row.territory).rows.push(row)
  }
  return order.map((id) => groups.get(id)!)
}

/** A territory's reading availability, derived from its rows and its membership. */
export function readingAvailability(group: TerritoryRows, rowsLabel: string): 'observed' | 'no_record' | 'complete' | 'incomplete' {
  if (group.rows.length === 0) return 'no_record'
  const declared = group.rows[0]!.availability
  if (declared === 'observed' || declared === 'no_record' || declared === 'complete' || declared === 'incomplete') {
    return declared
  }
  if (declared !== undefined && declared !== null) throw new Error(`Disponibilité de lecture invalide : ${rowsLabel}`)
  return group.rows.every((row) => row.status === 'measured') ? 'complete' : 'incomplete'
}

/** A territory-level reading value carried by every one of its rows. */
export function territoryReading(group: TerritoryRows, key: string, rowsLabel: string): unknown {
  const values = new Set(group.rows.map((row) => row[key]))
  if (values.size > 1) throw new Error(`Lecture territoriale incohérente : ${rowsLabel}`)
  return group.rows.length ? group.rows[0]![key] : null
}
