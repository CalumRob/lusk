/**
 * Figure-spec side of the Atelier acquisition: which Cellules a legacy
 * figure spec binds, and the Demand plan for a page. The reading itself is
 * the one shared Cellule acquisition (`@/cellules`), re-exported here for
 * the Atelier's existing callers (figures, data dialog, page).
 */

import { acquireCelluleRefs, planCelluleRefs } from '@/cellules'
import type { AcquisitionOptions, CelluleRefRead } from '@/cellules'
import type { AtelierState, CellRef, FigureSpec } from './state'
import type { AdmittedCohort, CelluleDemand } from './types'

export { acquireCelluleRefs, planCelluleRefs }
export type { AcquisitionOptions, CelluleRefRead }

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
