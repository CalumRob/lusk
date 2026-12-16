/**
 * Figure-spec side of the Atelier acquisition: which Cellules a legacy
 * figure spec binds, and the Demand plan for a page. The reading itself is
 * the one shared Cellule acquisition (`@/cellules`).
 */

import { acquireCelluleRefs, planCelluleRefs } from '@/cellules'
import type { AcquisitionOptions, CelluleRefRead } from '@/cellules'
import { acquireFigureCohorts } from '@/cahier/figure/read'
import { cahierFigures, pageFigures, type Cahier, type CahierPage } from '@/cahier/cahier'
import type { FigureDiscoveryResource } from '@/cahier/figure/discovery'
import type { FigureLevel } from '@/cahier/figure/types'
import { planifierLecturesFigures } from './figureReadPlan'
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
 * still misses and which existing cohorts it keeps, from the figure-spec side's
 * one planner (`planifierLecturesFigures`, reading `figureReads`). The visible
 * page plans with this first; the other pages prefetch from the same plan.
 */
export function planifierLecturesPage(
  page: CahierPage,
  cohorts: readonly AdmittedCohort[],
  niveauCahier?: FigureLevel | null,
  discovery?: readonly FigureDiscoveryResource[],
): { wantedKeys: Set<string>; missing: CelluleRefRead[]; kept: AdmittedCohort[] } {
  return planifierLecturesFigures(pageFigures(page), cohorts, niveauCahier, discovery)
}

/**
 * Every page's Cellules for the PDF export (#1544): one deduplicated demand
 * across the document, waited to completion before the export starts.
 */
export function acquireDocumentCellules(
  cahier: Cahier,
  options: AcquisitionOptions = {},
  niveauCahier?: FigureLevel | null,
  discovery?: readonly FigureDiscoveryResource[],
): Promise<AdmittedCohort[]> {
  return acquireFigureCohorts(cahierFigures(cahier), options, niveauCahier, discovery)
}
