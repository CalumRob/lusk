/**
 * Lightweight read-envelope fixture helpers shared by current specs (#1555).
 * Extracted from the legacy API v1 fixture harness so surviving v2 specs no
 * longer load the retired producer theme metadata.
 */

/**
 * Present a hand-built factual payload in the API's one read envelope.
 *
 * Specs describe facts; the envelope is the API's business. This reuses the
 * fixture's single converter so a spec never encodes a second row layout.
 */
export function asReadEnvelope(payload: Record<string, any>,
  target: Record<string, any> = { kind: 'territory', type: 'commune', id: '22001' }): Record<string, any> {
  return readEnvelope(payload, payload.target ?? target)
}

// The one read row of the API contract (api/read_rows.py FACT_ROW_KEYS). The
// fixture fills every key so a missing key in the double can never pass where
// the API would refuse, and so one schema is exercised for every family.
const ROW_KEYS = ['territory', 'cellule', 'value', 'status', 'label', 'unit',
  'observation_period', 'availability', 'completeness', 'denominator_semantics',
  'support_count', 'denominator_count', 'state_role', 'missing_reason', 'anchor_count',
  'anchor', 'relation', 'rider', 'sources'] as const

/** The shared provenance vocabulary: one `name`, never `source_name`. */
function provenanceRows(value: unknown): Record<string, any>[] {
  if (value === undefined || value === null) return []
  if (!Array.isArray(value)) throw new Error('Fixture provenance is not a list')
  return value.map((source) => {
    if (!source || typeof source !== 'object') throw new Error('Fixture provenance row is not an object')
    const { source_name: sourceName, ...rest } = source as Record<string, any>
    return { ...rest, ...(sourceName !== undefined ? { name: sourceName } : {}) }
  })
}

/** One Cellule row; an unknown key is a fixture bug, never a second layout. */
function readRow(values: Record<string, any>): Record<string, any> {
  const row: Record<string, any> = {}
  for (const key of ROW_KEYS) {
    row[key] = key === 'cellule' ? {} : key === 'sources' ? [] : null
  }
  for (const [key, value] of Object.entries(values)) {
    if (!(ROW_KEYS as readonly string[]).includes(key)) {
      throw new Error(`Fixture row carries an undeclared key: ${key}`)
    }
    if (key === 'sources') row.sources = provenanceRows(value)
    else if (key === 'cellule') row.cellule = value ?? {}
    // A key the body does not state is null, never absent: the API emits the
    // whole row schema for every Cellule.
    else row[key] = value === undefined ? null : value
  }
  return row
}

/**
 * One API read row for a spec double, with its whole schema.
 *
 * The row builder mirrors `api/read_rows.py` (a Python contract test pins the
 * key list); `extras` names the reading attributes a family adds beside the
 * schema (AEDAR's `n_addresses`, …), never a second layout.
 */
export function readFactRow(values: Record<string, any>,
  extras: Record<string, any> = {}): Record<string, any> {
  const row = readRow(values)
  for (const [key, value] of Object.entries(extras)) {
    if ((ROW_KEYS as readonly string[]).includes(key)) {
      throw new Error(`Fixture extra key collides with the row schema: ${key}`)
    }
    row[key] = value
  }
  return row
}

function territoryRow(reference: Record<string, any> | undefined, target: Record<string, any>,
  name: string | null): Record<string, any> {
  if (reference) return { id: reference.territoire, type: reference.type, name: reference.nom }
  return { id: target.id, type: target.type, name }
}

/**
 * Present one per-shape fixture payload in the API's one read envelope.
 *
 * Mock servers are written beneath the wire contract: this is the single place
 * the double converts its shape-specific bodies into the `result` row array the
 * real API now emits (`api/read_rows.py`), so no spec can encode a stale
 * container or a `shape` word.
 */
export function readEnvelope(payload: Record<string, any>, target: Record<string, any>): Record<string, any> {
  const response: Record<string, any> = { ...payload }
  delete response.shape
  if (response.scalar_facet && typeof response.scalar_facet === 'object') delete response.scalar_facet.shape
  if (response.contract === 'indicator-comparison-v1') return response
  if (Array.isArray(response.facts) && response.limit !== undefined) {
    response.result = response.facts
    delete response.facts
    return response
  }
  if (Array.isArray(response.values)) {
    response.result = response.values
    delete response.values
    return response
  }
  if (Array.isArray(response.profiles)) {
    response.result = response.profiles.flatMap((member: Record<string, any>) =>
      (member.cells as Array<Record<string, any>>).map((cell) => readRow({
        territory: member.territory, cellule: { detail: cell.detail, sex: cell.sex },
        value: cell.value, status: cell.status, unit: cell.unit,
        denominator_semantics: cell.denominator_semantics, sources: cell.sources })))
    delete response.profiles
    return response
  }
  if (Array.isArray(response.series)) {
    response.result = response.series.flatMap((member: Record<string, any>) =>
      (member.points as Array<Record<string, any>>).map((point) => readRow({
        territory: member.territory, cellule: { axis: point.axis }, value: point.value,
        status: point.status, unit: response.descriptor?.unit,
        observation_period: point.observation_period, availability: member.availability,
        completeness: response.descriptor?.completeness, missing_reason: point.missing_reason,
        state_role: point.state_role, sources: point.provenance })))
    delete response.series
    return response
  }
  for (const reference of response.named_references ?? []) {
    if (Array.isArray(reference.points)) {
      reference.points = reference.points.map((point: Record<string, any>) => ({
        ...point, sources: provenanceRows(point.provenance), provenance: undefined }))
      for (const point of reference.points) delete point.provenance
    }
  }
  if (response.context && Array.isArray(response.context.points)) {
    response.context.points = response.context.points.map((point: Record<string, any>) => ({
      ...point, sources: provenanceRows(point.provenance) }))
    for (const point of response.context.points) delete point.provenance
  }
  if (Array.isArray(response.observations)) {
    const territory = territoryRow(undefined, target, null)
    response.result = response.observations.map((observation: Record<string, any>) => readRow({
      territory: observation.territory ?? territory,
      cellule: observation.detail !== undefined || observation.sex !== undefined
        ? { detail: observation.detail ?? null, sex: observation.sex ?? null } : {},
      value: observation.value, status: observation.status, unit: observation.unit,
      denominator_semantics: observation.denominator_semantics,
      support_count: observation.support_count, denominator_count: observation.denominator_count,
      sources: observation.sources }))
    delete response.observations
    return response
  }
  if (Array.isArray(response.points)) {
    const territory = response.territory ?? territoryRow(undefined, target, null)
    const availability = response.availability ?? null
    response.result = response.points.map((point: Record<string, any>) => readRow({
      territory, cellule: { axis: point.axis }, value: point.value, status: point.status,
      unit: response.unit, observation_period: point.observation_period,
      availability, completeness: response.completeness,
      missing_reason: point.missing_reason, state_role: point.state_role,
      sources: point.provenance ?? (point.sources ? [point.sources] : []) }))
    delete response.points
    return response
  }
  if (Array.isArray(response.entries) || Array.isArray(response.relationships)) {
    const name = territoryRow(undefined, target, null)
    // A collection body keeps its own availability/completeness: the API's
    // collection read publishes them beside its rows, and the reader answers
    // `no_record` from them.
    const collection = typeof response.kind === 'string'
    const rows: Record<string, any>[] = []
    for (const entry of response.entries ?? []) {
      rows.push(readRow({ territory: name, cellule: { detail: entry.detail },
        label: entry.label, unit: response.unit, status: entry.status ?? null,
        observation_period: entry.observation_period, availability: response.availability,
        completeness: response.completeness, rider: entry.rider ?? null,
        value: entry.value ?? null, sources: entry.sources }))
    }
    for (const relationship of response.relationships ?? []) {
      rows.push(readRow({ territory: name, cellule: { detail: relationship.detail },
        label: relationship.label, unit: response.unit, rider: relationship.rider ?? null,
        availability: response.availability, completeness: response.completeness,
        anchor: relationship.anchor ?? null, relation: relationship.relation ?? null,
        sources: relationship.sources }))
    }
    response.result = rows
    delete response.entries
    delete response.relationships
    delete response.summaries
    if (!collection) {
      delete response.availability
      delete response.completeness
    }
    return response
  }
  if ('value' in response || 'status' in response) {
    // A focal scalar fact: the envelope carries the descriptor and one row.
    const territory = { id: response.territory_id ?? target.id, type: response.territory_type ?? target.type,
      name: null }
    const descriptor = { label: response.label, unit: response.unit, direction: response.direction,
      ...(response.comparison_facet !== undefined ? { comparison_facet: response.comparison_facet } : {}),
      descriptor_version: response.descriptor_version }
    response.result = [readRow({ territory, value: response.value, status: response.status,
      unit: response.unit, sources: response.sources })]
    for (const key of ['territory_id', 'territory_type', 'label', 'unit', 'direction',
      'comparison_facet', 'descriptor_version', 'value', 'status', 'sources']) {
      delete response[key]
    }
    response.descriptor = descriptor
    return response
  }
  return response
}
