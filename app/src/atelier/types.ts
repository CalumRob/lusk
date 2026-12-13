/**
 * Input contracts of the Atelier model — synthetic fixtures and the discovery
 * projection are shaped here. No framework, no derived value, no direction.
 */

import type { CelluleStatus } from '@/payload/celluleStatus'
import type { CelluleDeclaration } from '@/payload/semanticResourceClient'
import type { AtelierLevel, CellRef } from './state'

/** Un niveau de lecture de cohorte : les trois niveaux de l'Atelier plus la région. */
export type CelluleLevel = AtelierLevel | 'region'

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

/** One dataset actually used by an observation, keyed by producer identity. */
export interface CohortSource {
  sourceId: string
  name: string
  vintageId?: string
  version?: string
  referenceDate?: string
  publicationDate?: string
  url?: string
  licence?: string
  attribution?: string
}

export interface CohortValue {
  /** Territory identity from the published cohort member. */
  territory: string
  type: string
  nom: string
  /** Absent, suppressed, non-finite or uncovered: null, never zero. */
  value: number | null
  /** The published Statut de Cellule; a value exists if and only if it is `measured`. */
  status: CelluleStatus
  sources: CohortSource[]
  /** Composante portée par la ligne quand la lecture la sert (#1089) : la loi
   * poolée partagée les consomme telles quelles, jamais reconstruites. */
  numerateur?: number
  denominateur?: number
}

export type CohortAvailability =
  | { status: 'available' }
  | { status: 'publication_unavailable'; reason: string; family: string }
  | { status: 'unsupported_shape'; shape: string }

/**
 * One whole-level cohort admitted for one Cellule at one level. The key is
 * `${cellKey}|${level}`: a Cellule bound twice at the same level is one cohort;
 * the same Cellule at another level is a different whole-level read.
 */
export interface AdmittedCohort {
  key: string
  cell: CellRef
  level: CelluleLevel
  availability: CohortAvailability
  values: CohortValue[]
}

/** The exact semantic read the acquisition asks the shared client for. */
export interface CelluleDemand {
  key: string
  cell: CellRef
  level: CelluleLevel
  item: {
    resource: string
    target: { kind: 'territory_cohort'; type: CelluleLevel }
    /** Omitted when the Cellule declares no coordinate (the API refuses `{}`). */
    coordinates?: Record<string, string[]>
    intent: { kind: 'facts' }
  }
}
