import type { Territoire, TerritoireType } from '@/payload/types'
import { developperMembresNiveau, type MembreSelection } from '@/fiche/comparisonContext'

import type { FigureLevel } from './types'

export type MembreGroupeComparaison = MembreSelection

/**
 * Les identités des territoires du groupe de comparaison actif, au niveau de la
 * Figure, résolues depuis la référence (Appartenances : une commune appartient
 * à son EPCI, à son département, à la région) par l'expansion partagée de la
 * fiche. Le territoire focal est toujours inclus, même hors du groupe, puisqu'il
 * est tracé et mis en évidence.
 *
 * `null` = aucun groupe à appliquer (Cahier ouvert, Région sans comparaison,
 * sélection vide ou non résolue) : la Figure garde sa cohorte entière.
 */
export function territoireIdsGroupeComparaison(options: {
  membres: readonly MembreGroupeComparaison[] | null | undefined
  niveau: TerritoireType
  reference: readonly Territoire[]
  focalId?: string | null
}): Set<string> | null {
  const { membres, niveau, reference, focalId } = options
  if (!membres || membres.length === 0) return null
  const ids = new Set(developperMembresNiveau(membres, reference, niveau)
    .map((membre) => membre.territory_id))
  if (focalId) ids.add(focalId)
  return ids
}

export interface ComparaisonFigure {
  /** Identités du groupe à la maille de la Figure ; null garde la cohorte entière. */
  groupTerritoryIds: Set<string> | null
  /** Le territoire focal, marqué seulement quand il est une ligne de la Figure. */
  focusTerritoryId: string | null
}

/**
 * Le groupe et le point focal d'une Figure, décidés À LA FIGURE (#1274) : ils ne
 * s'appliquent que quand la Figure lit à la maille du territoire du Cahier. Un
 * nuage des communes sous un territoire EPCI garde sa cohorte entière et n'a
 * pas de point focal : les identités du groupe EPCI ne sont pas des lignes
 * communales. Chaque Figure décide donc pour elle-même, jamais une fois pour
 * toutes les Pages.
 */
export function comparaisonFigure(options: {
  niveauFigure: FigureLevel
  territoire: Pick<Territoire, 'territoire' | 'type'> | null | undefined
  membres: readonly MembreGroupeComparaison[] | null | undefined
  reference: readonly Territoire[]
}): ComparaisonFigure {
  const { niveauFigure, territoire, membres, reference } = options
  if (!territoire || territoire.type !== niveauFigure) {
    return { groupTerritoryIds: null, focusTerritoryId: null }
  }
  return {
    groupTerritoryIds: territoireIdsGroupeComparaison({
      membres, niveau: niveauFigure, reference, focalId: territoire.territoire,
    }),
    focusTerritoryId: territoire.territoire,
  }
}
