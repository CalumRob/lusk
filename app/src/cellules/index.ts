/**
 * Public surface of the shared Cellule acquisition (#1366 Q6 amended, #1540):
 * every surface (Atelier, map, cahiers) reads published Cellules through this
 * module; none calls the v2 data layer's value reads itself.
 */

export {
  acquireCelluleRefs, cleDemandeCellule, planCelluleRefs, prefetchCelluleRefs, type AcquisitionOptions,
} from './acquisition'
export { cellKey } from './identite'
export type { AdmittedCohort, CelluleLevel, CelluleRefRead, CelluleScope, CohortValue } from './types'
