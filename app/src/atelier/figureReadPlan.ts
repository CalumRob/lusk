import type { AdmittedCohort } from '@/atelier/types'
import { figureReads } from '@/cahier/figure/read'
import type { CelluleRefRead } from '@/cahier/figure/read'
import type { CahierFigureSpec, FigureLevel } from '@/cahier/figure/types'

export function cohortKey(cell: { resource: string; coordinates: Record<string, string> }, level: string): string {
  return cell.resource + String.fromCharCode(0) + JSON.stringify(cell.coordinates) + String.fromCharCode(0) + level
}

export function planifierLecturesFigures(
  specs: readonly CahierFigureSpec[],
  cohorts: readonly AdmittedCohort[],
  territoireLevel: FigureLevel | null = null,
): { wantedKeys: Set<string>; missing: CelluleRefRead[]; kept: AdmittedCohort[] } {
  const wanted = specs.flatMap((spec) => figureReads(spec, territoireLevel))
  const wantedKeys = new Set(wanted.map((r) => cohortKey(r.cell, r.level)))
  const have = new Set(cohorts.map((c) => cohortKey(c.cell, c.level)))
  const missing = wanted.filter((r) => !have.has(cohortKey(r.cell, r.level)))
  const kept = cohorts.filter((c) => wantedKeys.has(cohortKey(c.cell, c.level)))
  return { wantedKeys, missing, kept }
}
