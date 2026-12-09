import type { AdmittedCohort } from '@/atelier/types'
import { figureReads, readKey, type FigureReadContext } from '@/cahier/figure/read'
import type { CelluleRefRead } from '@/cahier/figure/read'
import type { CahierFigureSpec } from '@/cahier/figure/types'

/** L'identité d'une cohorte de niveau : la Cellule et son niveau. */
export function cohortKey(cell: { resource: string; coordinates: Record<string, string> }, level: string): string {
  return cell.resource + String.fromCharCode(0) + JSON.stringify(cell.coordinates) + String.fromCharCode(0) + level
}

/**
 * Ne relit que ce qui a changé (#1327) : les lectures voulues par les Figures,
 * comparées aux cohortes déjà admises. Une lecture d'étapes porte sa clé
 * complète (territoire, axe) ; une lecture de niveau reste identifiée par sa
 * Cellule et son niveau.
 */
export function planifierLecturesFigures(
  specs: readonly CahierFigureSpec[],
  cohorts: readonly AdmittedCohort[],
  context: FigureReadContext = {},
): { wantedKeys: Set<string>; missing: CelluleRefRead[]; kept: AdmittedCohort[] } {
  const wanted = specs.flatMap((spec) => figureReads(spec, context))
  const wantedLevelKeys = new Set(wanted.filter((read) => !read.steps).map((read) => cohortKey(read.cell, read.level)))
  const wantedStepKeys = new Set(wanted.filter((read) => read.steps).map(readKey))
  const wantedKeys = new Set([...wantedLevelKeys, ...wantedStepKeys])
  const haveKeys = new Set(cohorts.map((cohort) => cohort.key))
  const haveLevelKeys = new Set(cohorts.map((cohort) => cohortKey(cohort.cell, cohort.level)))
  const missing = wanted.filter((read) => read.steps
    ? !haveKeys.has(readKey(read))
    : !haveLevelKeys.has(cohortKey(read.cell, read.level)))
  const kept = cohorts.filter((cohort) =>
    wantedLevelKeys.has(cohortKey(cohort.cell, cohort.level)) || wantedStepKeys.has(cohort.key))
  return { wantedKeys, missing, kept }
}
