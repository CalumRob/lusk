import type { AdmittedCohort } from '@/atelier/types'
import { figureReads, type FigureReadContext } from '@/cahier/figure/read'
import type { CelluleRefRead } from '@/cahier/figure/read'
import type { CahierFigureSpec } from '@/cahier/figure/types'
import { cohortKey, readKey, territoryKey } from './celluleReadKey'

// L'identité d'une lecture a UN propriétaire (celluleReadKey) ; le plan la
// ré-exporte comme le seam public de l'Atelier.
export { cohortKey, readKey, territoryKey }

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
): { missing: CelluleRefRead[]; kept: AdmittedCohort[] } {
  const wanted = specs.flatMap((spec) => figureReads(spec, context))
  const wantedKeys = new Set(wanted.map(readKey))
  const haveKeys = new Set(cohorts.map((cohort) => cohort.key))
  const missing = wanted.filter((read) => !haveKeys.has(readKey(read)))
  const kept = cohorts.filter((cohort) => wantedKeys.has(cohort.key))
  return { missing, kept }
}
