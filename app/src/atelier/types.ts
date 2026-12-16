/**
 * Input contracts of the Atelier model — synthetic fixtures and the discovery
 * projection are shaped here. No framework, no derived value, no direction.
 *
 * The Cellule reading contracts live in the shared module
 * (`@/cellules/types`) and are re-exported here for existing consumers.
 */

import type { CelluleDeclaration } from '@/donnees'

export type {
  AdmittedCohort, CelluleDemand, CelluleLevel, CelluleRefRead, CelluleScope,
  CohortAvailability, CohortSource, CohortValue,
} from '@/cellules/types'

/** Structural subset of a discovery resource the Atelier consumes. */
export interface DiscoveryResource {
  resource_id: string
  theme_id?: string
  label: string
  unit: string
  sources?: readonly string[]
  shapes?: readonly string[]
  cellule?: CelluleDeclaration | null
}
