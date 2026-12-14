/**
 * Cellule acquisition for the Atelier (ADR-0046, #1075/#1076/#1078).
 *
 * This module owns the DEMAND, the target shape and the join input — never the
 * transport. Coalescing, the 12-item batching, the two-request scheduler,
 * deadlines, typed `publication_unavailable` and the publication-identity cache
 * all belong to the shared semantic client we call into.
 */

import {
  publicationFamilyForResource,
  readSemanticOutcomes,
  type SemanticPublicationFamily,
  type SemanticReadOutcome,
} from '@/payload/semanticResourceClient'

import { cellKey, type AtelierState, type Binding, type CellRef, type FigureSpec } from './state'
import type {
  AdmittedCohort, CelluleDemand, CelluleLevel, CohortSource, CohortValue, DiscoveryResource,
} from './types'
import { readCelluleStatus } from '@/payload/celluleStatus'

type Raw = Record<string, unknown>

const isRecord = (value: unknown): value is Raw =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

function isBinding(value: unknown): value is Binding {
  return isRecord(value) && ('cell' in value || 'formula' in value)
}

/** Every Cellule a figure needs: variables, Formule operands and value thresholds. */
function cellRefsOf(figure: FigureSpec): CellRef[] {
  const bindings: Binding[] = []
  for (const binding of Object.values(figure.variables)) if (isBinding(binding)) bindings.push(binding)
  for (const threshold of figure.population.values ?? []) bindings.push(threshold.variable)
  const refs: CellRef[] = []
  for (const binding of bindings) {
    if ('cell' in binding) refs.push(binding.cell)
    else refs.push(...Object.values(binding.formula.operands))
  }
  return refs
}

/**
 * One whole-level cohort per distinct Cellule at each level. Batching and
 * coalescing are the client's; we simply hand it a deduplicated demand.
 * Shared by every reader that binds published Cellules (legacy page, Figure).
 */
export interface CelluleRefRead {
  cell: CellRef
  level: CelluleLevel
}

export function planCelluleRefs(reads: readonly CelluleRefRead[]): CelluleDemand[] {
  const demand = new Map<string, CelluleDemand>()
  for (const { cell, level } of reads) {
    const key = `${cellKey(cell)}|${level}`
    if (demand.has(key)) continue
    const coordinates = Object.fromEntries(
      Object.entries(cell.coordinates).map(([axis, value]) => [axis, [value]]),
    )
    demand.set(key, {
      key,
      cell,
      level,
      item: {
        resource: cell.resource,
        target: { kind: 'territory_cohort', type: level },
        // A Cellule with no declared coordinate is read unaddressed; sending
        // `{}` is refused by the API (422), so the axis map is omitted.
        ...(Object.keys(coordinates).length ? { coordinates } : {}),
        intent: { kind: 'facts' },
      },
    })
  }
  return [...demand.values()]
}

export function planCelluleDemand(state: AtelierState): CelluleDemand[] {
  const reads: CelluleRefRead[] = []
  for (const block of state.blocks) {
    if (block.kind !== 'figure') continue
    for (const cell of cellRefsOf(block.figure)) reads.push({ cell, level: block.figure.level })
  }
  return planCelluleRefs(reads)
}

/** A stable namespace for the client's publication-identity cache. */
function coherenceOf(discovery: readonly DiscoveryResource[] | undefined): string {
  if (!discovery?.length) return 'atelier-cellule-v1'
  const declarations = discovery
    .map((resource) => [resource.resource_id, resource.shapes, resource.cellule ?? null])
    .sort((a, b) => String(a[0]).localeCompare(String(b[0])))
  return `atelier-cellule-v1:${JSON.stringify(declarations)}`
}

function expectedFamiliesOf(discovery: readonly DiscoveryResource[] | undefined): Map<string, SemanticPublicationFamily> {
  const families = new Map<string, SemanticPublicationFamily>()
  for (const resource of discovery ?? []) families.set(resource.resource_id, publicationFamilyForResource(resource))
  return families
}

function finite(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

export function normaliseSource(raw: unknown): CohortSource | null {
  if (!isRecord(raw) || typeof raw.source_id !== 'string' || !raw.source_id) return null
  return {
    sourceId: raw.source_id,
    name: typeof raw.name === 'string' ? raw.name : raw.source_id,
    ...(typeof raw.vintage_id === 'string' ? { vintageId: raw.vintage_id } : {}),
    ...(typeof raw.version === 'string' ? { version: raw.version } : {}),
    ...(typeof raw.reference_date === 'string' ? { referenceDate: raw.reference_date } : {}),
    ...(typeof raw.publication_date === 'string' ? { publicationDate: raw.publication_date } : {}),
    ...(typeof raw.source_url === 'string' && raw.source_url ? { url: raw.source_url } : {}),
    ...(typeof raw.licence === 'string' && raw.licence ? { licence: raw.licence } : {}),
    ...(typeof raw.attribution === 'string' && raw.attribution ? { attribution: raw.attribution } : {}),
  }
}

function sourcesOf(entry: Raw): CohortSource[] {
  if (!Array.isArray(entry.sources)) return []
  return entry.sources.map(normaliseSource).filter((source): source is CohortSource => source !== null)
}

function territoryOf(entry: Raw): { id: string; type: string; nom: string } | null {
  const territory = entry.territory
  if (!isRecord(territory)) return null
  const id = territory.id ?? territory.territoire
  const nom = territory.name ?? territory.nom
  if (typeof id !== 'string' || typeof nom !== 'string') return null
  return { id, type: typeof territory.type === 'string' ? territory.type : '', nom }
}

function valueOf(entry: Raw): number | null {
  // An absent, suppressed, uncovered or non-finite reading is null, never zero.
  return finite(entry.value)
}

function normaliseEntry(entry: unknown): CohortValue | null {
  if (!isRecord(entry)) return null
  const territory = territoryOf(entry)
  if (!territory) return null
  // Pas de composantes ici (#1089 revue B4) : `numerateur`/`denominateur` ne
  // sont pas des champs du contrat de lecture v1, et les compteurs génériques
  // servis (`support_count`/`denominator_count`) ne sont pas des composantes
  // déclarées — les mapper devinerait la sémantique. Quand le catalogue v2
  // déclarera les composantes d'une Cellule, elles se mapperont ici.
  return {
    territory: territory.id,
    type: territory.type,
    nom: territory.nom,
    value: valueOf(entry),
    status: readCelluleStatus(entry.status, 'atelier.cohort'),
    sources: sourcesOf(entry),
  }
}

/** One row per territory from the single read row schema; the first row wins. */
function normaliseValues(data: Raw): { values: CohortValue[] } | null {
  if (!Array.isArray(data.result)) return null
  const byTerritory = new Map<string, CohortValue>()
  for (const row of data.result) {
    const entry = normaliseEntry(row)
    if (!entry || byTerritory.has(entry.territory)) continue
    byTerritory.set(entry.territory, entry)
  }
  return { values: [...byTerritory.values()] }
}

function toCohort(demand: CelluleDemand, outcome: SemanticReadOutcome): AdmittedCohort {
  const base = { key: demand.key, cell: demand.cell, level: demand.level, values: [] as CohortValue[] }
  if (outcome.status === 'publication_unavailable') {
    return { ...base, availability: { status: 'publication_unavailable', reason: outcome.reason, family: outcome.family } }
  }
  let normalised: { values: CohortValue[] } | null
  try {
    normalised = normaliseValues(outcome.data)
  } catch {
    // A row outside the Statut de Cellule set is a contract breach, never an absence.
    return { ...base, availability: { status: 'unsupported_shape', shape: 'status_invalid' } }
  }
  if (!normalised) {
    return { ...base, availability: { status: 'unsupported_shape', shape: 'result_absent' } }
  }
  return { ...base, availability: { status: 'available' }, values: normalised.values }
}

export interface AcquisitionOptions {
  /** Injected by specs; defaults to the browser fetch. */
  fetcher?: typeof fetch
  /** Producer declarations, for the typed family of an absent publication and the cache identity. */
  discovery?: readonly DiscoveryResource[]
  signal?: AbortSignal
}

/** Acquire every needed Cellule once, through the one shared semantic client. */
export async function acquireCelluleRefs(
  reads: readonly CelluleRefRead[],
  options: AcquisitionOptions = {},
): Promise<AdmittedCohort[]> {
  const demand = planCelluleRefs(reads)
  if (!demand.length) return []
  const outcomes = await readSemanticOutcomes(
    demand.map((entry) => entry.item),
    {
      ...(options.fetcher ? { fetcher: options.fetcher } : {}),
      ...(options.signal ? { signal: options.signal } : {}),
      coherence: coherenceOf(options.discovery),
      expectedFamilies: expectedFamiliesOf(options.discovery),
    },
  )
  return demand.map((entry, index) => toCohort(entry, outcomes[index]!))
}

/** Acquire every needed Cellule of a legacy page once. */
export async function acquireCellules(state: AtelierState, options: AcquisitionOptions = {}): Promise<AdmittedCohort[]> {
  const reads: CelluleRefRead[] = []
  for (const block of state.blocks) {
    if (block.kind !== 'figure') continue
    for (const cell of cellRefsOf(block.figure)) reads.push({ cell, level: block.figure.level })
  }
  return acquireCelluleRefs(reads, options)
}
