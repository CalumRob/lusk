/**
 * Figure-spec side of the Atelier acquisition: which Cellules a legacy
 * figure spec binds, and the Demand plan for a page. The reading itself is
 * the one shared Cellule acquisition (`@/cellules`).
 */

import { acquireCelluleRefs, planCelluleRefs } from '@/cellules'
import type { AcquisitionOptions, CelluleRefRead } from '@/cellules'
import { pageFigures, type Cahier, type CahierPage } from '@/cahier/cahier'
import type { FigureDiscoveryResource } from '@/cahier/figure/discovery'
import { figureReads } from '@/cahier/figure/read'
import type { FigureLevel } from '@/cahier/figure/types'
import { cellulesLuesConditions } from '@/cahier/regles/registreConditions'
import { cohortKey, planifierLecturesFigures } from './figureReadPlan'
import type { AtelierState, CellRef, FigureSpec } from './state'
import type { AdmittedCohort, CelluleDemand } from './types'

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

function isBinding(value: unknown): boolean {
  return isRecord(value) && ('cell' in value || 'formula' in value)
}

/** Every Cellule a legacy figure needs: variables, Formule operands and thresholds. */
function cellRefsOf(figure: FigureSpec): CellRef[] {
  const bindings: unknown[] = []
  for (const binding of Object.values(figure.variables)) if (isBinding(binding)) bindings.push(binding)
  for (const threshold of figure.population.values ?? []) bindings.push(threshold.variable)
  const refs: CellRef[] = []
  for (const binding of bindings) {
    if (!isRecord(binding)) continue
    if ('cell' in binding && isRecord(binding.cell) && typeof binding.cell.resource === 'string') {
      refs.push(binding.cell as unknown as CellRef)
    } else if ('formula' in binding && isRecord(binding.formula) && isRecord(binding.formula.operands)) {
      for (const operand of Object.values(binding.formula.operands)) {
        if (isRecord(operand) && typeof operand.resource === 'string') refs.push(operand as unknown as CellRef)
      }
    }
  }
  return refs
}

export function planCelluleDemand(state: AtelierState): CelluleDemand[] {
  const reads: CelluleRefRead[] = []
  for (const block of state.blocks) {
    if (block.kind !== 'figure') continue
    for (const cell of cellRefsOf(block.figure)) reads.push({ cell, level: block.figure.level })
  }
  return planCelluleRefs(reads)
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

/**
 * Per-page plan for an Atelier document page (#1544): which Cellules the page
 * still misses, from the figure-spec side's one planner
 * (`planifierLecturesFigures`, reading `figureReads`). The visible page plans
 * with this first; the other pages prefetch from the same plan.
 */
/**
 * Les Cellules lues par la Règle de Page (#1631) : l'évaluation d'une Page ne
 * peut être Oui/Non/Inconnu que si ses Conditions Valeur sont acquises — elles
 * entrent donc dans le plan de la Page au même titre que ses Figures, et un
 * contrôleur de lecture qui ne les chargerait pas jugerait sur du vent.
 */
function lecturesReglePage(page: CahierPage): CelluleRefRead[] {
  if (!page.regle) return []
  return cellulesLuesConditions(page.regle.conditions).map((lecture) => ({ cell: lecture.cell, level: lecture.level }))
}

export function planifierLecturesPage(
  page: CahierPage,
  cohorts: readonly AdmittedCohort[],
  niveauCahier?: FigureLevel | null,
  discovery?: readonly FigureDiscoveryResource[],
): { missing: CelluleRefRead[] } {
  const { missing } = planifierLecturesFigures(pageFigures(page), cohorts, niveauCahier, discovery)
  const have = new Set(cohorts.map((c) => cohortKey(c.cell, c.level)))
  const vues = new Set(missing.map((r) => cohortKey(r.cell, r.level)))
  const regleManquantes = lecturesReglePage(page).filter((r) => {
    const cle = cohortKey(r.cell, r.level)
    if (have.has(cle) || vues.has(cle)) return false
    vues.add(cle)
    return true
  })
  return { missing: [...missing, ...regleManquantes] }
}

/**
 * Every page's Cellules for the PDF export (#1544): one deduplicated demand
 * across the document, waited to completion before the export starts.
 * `pages` borne le Format (#1631) : l'appelant PDF passe `pagesPourFormat` —
 * une Page masquée par sa Règle n'y est ni composée ni acquise. À défaut,
 * toutes les Pages du Cahier, Figures et Conditions de Règle comprises.
 */
export function acquireDocumentCellules(
  cahier: Cahier,
  options: AcquisitionOptions = {},
  niveauCahier?: FigureLevel | null,
  discovery?: readonly FigureDiscoveryResource[],
  pages?: readonly CahierPage[],
): Promise<AdmittedCohort[]> {
  const retenues = pages ?? cahier.pages
  const reads: CelluleRefRead[] = []
  const vues = new Set<string>()
  const ajoute = (read: CelluleRefRead): void => {
    const cle = cohortKey(read.cell, read.level)
    if (vues.has(cle)) return
    vues.add(cle)
    reads.push(read)
  }
  for (const page of retenues) {
    for (const spec of pageFigures(page)) {
      for (const read of figureReads(spec, niveauCahier, discovery)) ajoute(read)
    }
    for (const read of lecturesReglePage(page)) ajoute(read)
  }
  return acquireCelluleRefs(reads, options)
}
