import { readSemanticOutcomes, type SemanticResourceDeclaration, type SemanticReadOutcome } from '@/payload/semanticResourceClient'
import { buildTerritoryComparisonIntent, buildTerritoryComparisonItems } from '@/payload/themeAcquisition'
import { parseTerritoryComparisonRead } from '@/payload/themeFactsAdapter'
import type { ThemeSelectionMember } from '@/payload/themeAcquisition'
import type { CahierFigureSpec, FigureLevel } from '@/cahier/figure/types'
import { figureReadLevel } from '@/cahier/figure/read'
import type { CelluleRefRead } from '@/cahier/figure/read'
import type { FigureComparison } from '@/cahier/figure/grammar'
import { cohortKey } from './figureReadPlan'

export type FigureComparisonStatus = 'idle' | 'loading' | 'ready' | 'unavailable' | 'error' | 'none'

export interface FigureComparisonState {
  status: FigureComparisonStatus
  error?: string
  result?: FigureComparison
}

type ComparisonKey = string

function selectionKey(selection: readonly ThemeSelectionMember[] | undefined): string {
  return selection === undefined ? 'default' : JSON.stringify(selection)
}

export function figureComparisonKey(cell: { resource: string; coordinates: Record<string, string> }, level: FigureLevel, selection: readonly ThemeSelectionMember[] | undefined): ComparisonKey {
  return cohortKey(cell, level) + '\u0000' + selectionKey(selection)
}

export function planFigureComparisons(
  specs: readonly CahierFigureSpec[],
  territoireLevel: FigureLevel | null,
  selection: readonly ThemeSelectionMember[] | undefined,
  existing: ReadonlyMap<ComparisonKey, FigureComparisonState>,
): { wantedKeys: Set<ComparisonKey>; missing: CelluleRefRead[] } {
  const wanted = specs.flatMap((spec) => {
    if (spec.rows.kind !== 'territoire') return []
    if (spec.prereglage !== 'nombre' && spec.prereglage !== 'barres-comparees') return []
    const level = figureReadLevel(spec, territoireLevel)
    const cell = spec.encodings.y
    if (!level || !cell) return []
    return [{ cell, level }]
  })
  const wantedKeys = new Set(wanted.map((r) => figureComparisonKey(r.cell, r.level, selection)))
  const missing = wanted.filter((r) => {
    const state = existing.get(figureComparisonKey(r.cell, r.level, selection))
    return !state || state.status === 'error' || state.status === 'idle'
  })
  return { wantedKeys, missing }
}

function asNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

export function comparisonFromOutcome(
  outcome: SemanticReadOutcome,
  expectedTarget: { type: FigureLevel; id: string },
  scopeLabel: string | null,
): FigureComparisonState {
  if (outcome.status === 'publication_unavailable') {
    return { status: 'unavailable', result: { reference: null, rank: null, direction: null, scopeLabel, status: 'unavailable' } }
  }
  try {
    const parsed = parseTerritoryComparisonRead({ resource: outcome.resource, data: outcome.data }, expectedTarget)
    const result = parsed.result as Record<string, unknown>
    const status = result.status === 'available' ? 'ready' : 'unavailable'
    const reference = asNumber(result.mean) !== null
      ? { kind: 'mean' as const, value: asNumber(result.mean) as number }
      : asNumber(result.median) !== null
        ? { kind: 'median' as const, value: asNumber(result.median) as number }
        : null
    const rankPos = asNumber(result.rank)
    const rankSize = asNumber(result.rank_size)
    const rank = rankPos !== null && rankSize !== null ? { position: rankPos, size: rankSize, ties: asNumber(result.rank_ties) } : null
    const direction = result.direction === 'high' ? 'plus-est-mieux' : result.direction === 'low' ? 'moins-est-mieux' : null
    return {
      status,
      result: { reference, rank, direction, scopeLabel, status },
    }
  } catch (error) {
    return { status: 'error', error: error instanceof Error ? error.message : String(error) }
  }
}

export async function acquireFigureComparisons(
  missing: readonly CelluleRefRead[],
  options: {
    target: { type: FigureLevel; id: string }
    selection: readonly ThemeSelectionMember[] | undefined
    scopeLabel: string | null
    discovery: readonly SemanticResourceDeclaration[]
    signal?: AbortSignal
    readOutcomes?: typeof readSemanticOutcomes
  },
): Promise<Map<ComparisonKey, FigureComparisonState>> {
  const intent = buildTerritoryComparisonIntent(options.selection)
  const byResource = new Map(options.discovery.map((r) => [r.resource_id, r]))
  const items = missing.map((read) => {
    const decl = byResource.get(read.cell.resource)
    if (!decl) return null
    const cellCoordinates = Object.fromEntries(
      Object.entries(read.cell.coordinates).map(([axis, value]) => [axis, [value]]),
    )
    const comparisonItems = buildTerritoryComparisonItems(decl, options.target.type, options.target.id, intent)
    const first = comparisonItems[0]
    if (!first) return null
    return { ...first, coordinates: { ...(first.coordinates ?? {}), ...cellCoordinates } }
  })
  const valid: { read: CelluleRefRead; item: NonNullable<typeof items[number]> }[] = []
  missing.forEach((read, i) => { const item = items[i]; if (item) valid.push({ read, item }) })
  const result = new Map<ComparisonKey, FigureComparisonState>()
  if (!valid.length) {
    for (const read of missing) {
      result.set(figureComparisonKey(read.cell, read.level, options.selection), { status: 'unavailable', result: { reference: null, rank: null, direction: null, scopeLabel: options.scopeLabel, status: 'unavailable' } })
    }
    return result
  }
  try {
    const readOutcomes = options.readOutcomes ?? readSemanticOutcomes
    const outcomes = await readOutcomes(valid.map((v) => v.item), { signal: options.signal, coherence: 'figure-comparison:' + selectionKey(options.selection) + ':' + options.target.type + ':' + options.target.id })
    valid.forEach((v, i) => {
      result.set(figureComparisonKey(v.read.cell, v.read.level, options.selection), comparisonFromOutcome(outcomes[i]!, options.target, options.scopeLabel))
    })
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    for (const v of valid) {
      result.set(figureComparisonKey(v.read.cell, v.read.level, options.selection), { status: 'error', error: message })
    }
  }
  return result
}
