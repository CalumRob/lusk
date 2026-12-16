/**
 * Contrats de l'acquisition partagée des Cellules (#1366 Q6 amendé, #1540).
 *
 * Une demande de Cellule porte la ressource, toutes ses coordonnées, le
 * niveau demandé et une portée : le niveau entier (figures qui comparent :
 * groupes, rangs, carte) ou des cibles nommées (figures d'un seul territoire,
 * lues par `ressourcePourCibles`). Les statistiques de groupe, les Cohortes et
 * les rangs restent dans la loi (`comparaison/loi.ts`), appliqués à ce que
 * l'acquisition retourne.
 */

import type { CombinaisonValeur } from '@/comparaison/loi'
import type { TypeTerritoire } from '@/donnees'
import type { CelluleStatus } from '@/payload/celluleStatus'
import type { CellRef } from './identite'

/** Un niveau de lecture de cohorte : les sept types de la Référence territoriale vivante v2. */
export type CelluleLevel = TypeTerritoire

/**
 * Portée d'une demande de Cellule : le niveau entier, ou des cibles nommées
 * (`type:code` de la référence) pour une figure d'un seul territoire.
 */
export type CelluleScope =
  | { readonly kind: 'niveau' }
  | { readonly kind: 'cibles'; readonly cibles: readonly string[] }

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
 * the same Cellule at another level is a different whole-level read. A named-
 * targets scope names its ordered cibles in the key so it never collides with
 * the whole-level read or another target list.
 */
export interface AdmittedCohort {
  key: string
  cell: CellRef
  level: CelluleLevel
  availability: CohortAvailability
  values: CohortValue[]
  /**
   * Échelle de l'unité lue par la loi (`echelleUnite`) : la Moyenne poolée
   * des composantes l'applique une seule fois (défaut 1, fixtures directes).
   */
  echelle?: number
  /**
   * Combinaison déclarée par le producteur pour une ressource valeur
   * (`combinaisonLigne`) : les agrégats filtrés la lisent par la loi.
   */
  combinaison?: CombinaisonValeur
}

/** One Cellule read requested from the shared acquisition. */
export interface CelluleRefRead {
  readonly cell: CellRef
  readonly level: CelluleLevel
  /** Defaults to the whole level when omitted. */
  readonly scope?: CelluleScope
}

/** One Cellule read planned for the v2 acquisition: identity, level and scope. */
export interface CelluleDemand {
  readonly key: string
  readonly cell: CellRef
  readonly level: CelluleLevel
  readonly scope: CelluleScope
}
