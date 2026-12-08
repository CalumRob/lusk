import type { AdmittedCohort } from '@/atelier/types'
import { figureReadLevel, figureReads } from '@/cahier/figure/read'
import type { CelluleRefRead } from '@/cahier/figure/read'
import type { CahierFigureSpec, FigureLevel } from '@/cahier/figure/types'

export function cohortKey(cell: { resource: string; coordinates: Record<string, string> }, level: string): string {
  return cell.resource + String.fromCharCode(0) + JSON.stringify(cell.coordinates) + String.fromCharCode(0) + level
}

export function planifierLecturesFigures(
  specs: readonly CahierFigureSpec[],
  cohorts: readonly AdmittedCohort[],
  territoireLevel: FigureLevel | null = null,
  discovery: readonly import('@/cahier/figure/discovery').FigureDiscoveryResource[] = [],
): { wantedKeys: Set<string>; missing: CelluleRefRead[]; kept: AdmittedCohort[] } {
  const wanted = specs.flatMap((spec) => figureReads(spec, territoireLevel))
    .filter((read) => publishedAtLevel(discovery, read.cell.resource, read.level))
  const wantedKeys = new Set(wanted.map((r) => cohortKey(r.cell, r.level)))
  const have = new Set(cohorts.map((c) => cohortKey(c.cell, c.level)))
  const missing = wanted.filter((r) => !have.has(cohortKey(r.cell, r.level)))
  const kept = cohorts.filter((c) => wantedKeys.has(cohortKey(c.cell, c.level)))
  return { wantedKeys, missing, kept }
}


/** Un niveau non publiǸ par la ressource ne se lit pas : l'ǸlǸment sera absent. */
function publishedAtLevel(
  discovery: readonly import('@/cahier/figure/discovery').FigureDiscoveryResource[],
  resourceId: string,
  level: string,
): boolean {
  const resource = discovery.find((candidate) => candidate.resource_id === resourceId)
  const allowed = (resource as { allowed_levels?: readonly string[] } | undefined)?.allowed_levels
  return !Array.isArray(allowed) || allowed.includes(level)
}

export type FigureComparisonSelection = readonly import('@/payload/themeAcquisition').ThemeSelectionMember[] | undefined
export interface FigureComparisonStateLike { status: string }
export function figureComparisonKey(
  cell: { resource: string; coordinates: Record<string, string> },
  level: string,
  selection: FigureComparisonSelection,
): string {
  return cohortKey(cell, level) + String.fromCharCode(0) + (selection === undefined ? 'default' : JSON.stringify(selection))
}

export function planifierComparaisonsFigures(
  specs: readonly CahierFigureSpec[],
  territoireLevel: FigureLevel | null,
  selection: FigureComparisonSelection,
  existing: ReadonlyMap<string, FigureComparisonStateLike>,
  discovery: readonly import('@/cahier/figure/discovery').FigureDiscoveryResource[] = [],
): { wantedKeys: Set<string>; missing: CelluleRefRead[] } {
  const wanted = specs.flatMap((spec) => {
    if (spec.rows.kind !== 'territoire') return []
    if (spec.mark !== 'number' && spec.mark !== 'bar') return []
    const level = figureReadLevel(spec, territoireLevel)
    const cell = spec.encodings.y
    if (!level || !cell) return []
    if (!publishedAtLevel(discovery, cell.resource, level)) return []
    return [{ cell, level }]
  })
  const wantedKeys = new Set(wanted.map((r) => figureComparisonKey(r.cell, r.level, selection)))
  const missing = wanted.filter((r) => {
    const state = existing.get(figureComparisonKey(r.cell, r.level, selection))
    return !state || state.status === 'error' || state.status === 'idle' || state.status === 'unavailable'
  })
  return { wantedKeys, missing }
}
