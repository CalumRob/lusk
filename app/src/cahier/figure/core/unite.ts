/**
 * L'unité verrouillée d'un ensemble de segments (#1575) : celle de son premier
 * segment, lue dans la découverte. Partagée par les Barres et l'Anneau ; le
 * message de refus reste `raisonUniteDifferente`.
 */
import { celluleUnit, resourceForCell } from '@/atelier/celluleLabels'
import type { DiscoveryResource } from '@/atelier/types'
import {
  figureSansUniteAnneauLabel, figureSansUniteLabel, figureUniteDifferenteAnneauLabel, figureUniteDifferenteLabel,
  figureUniteDifferenteSansUniteAnneauLabel, figureUniteDifferenteSansUniteLabel,
} from '../../content'
import type { FigureCell } from '../types'

/** L'unité d'un segment (sa Cellule et ses coordonnées), lue dans la découverte. */
export function uniteSegment(
  segment: { cell: FigureCell } | undefined,
  discovery: readonly DiscoveryResource[],
): string | null {
  if (!segment) return null
  return celluleUnit(resourceForCell(discovery, segment.cell.resource), segment.cell)
}

/** L'unité du premier segment d'une liste, ou null si la liste est vide. */
export function unitePremierSegment(
  segments: readonly { cell: FigureCell }[] | undefined,
  discovery: readonly DiscoveryResource[],
): string | null {
  return uniteSegment(segments?.[0], discovery)
}

/**
 * La raison d'un indicateur grisé : son unité diffère de celle de la première
 * part. « Sans unité déclarée » est sa propre classe d'unité (#1369) : une
 * figure sans unité n'accepte que des Cellules sans unité, une figure avec
 * unité refuse les sans-unité ; une figure vide accepte les deux. Le verrou
 * lit la découverte, jamais la valeur lue. La portée nomme ce qui porte le
 * verrou : la figure (échelle commune, Barres) ou un anneau seul (#1581).
 *
 * TEMPORAIRE jusqu'à ce que v2 déclare les unités (ADR-0053, #1378) : AEDAR
 * mélange des parts et des durées dans son « sans unité », que ce verrou ne
 * sait pas distinguer d'ici là.
 */
export type PorteeUnite = 'figure' | 'anneau'

export function raisonUniteDifferente(
  verrouillee: string | null,
  unite: string | null,
  figureVide = false,
  portee: PorteeUnite = 'figure',
): string | null {
  if (unite === verrouillee) return null
  if (figureVide) return null
  if (verrouillee === null) {
    return portee === 'anneau' ? figureUniteDifferenteSansUniteAnneauLabel() : figureUniteDifferenteSansUniteLabel()
  }
  if (unite === null) {
    return portee === 'anneau' ? figureSansUniteAnneauLabel(verrouillee) : figureSansUniteLabel(verrouillee)
  }
  return portee === 'anneau' ? figureUniteDifferenteAnneauLabel(verrouillee) : figureUniteDifferenteLabel(verrouillee)
}

/** L'unité d'un indicateur à son point par défaut (ce que la liste montre). */
export function uniteIndicateur(
  resource: DiscoveryResource | undefined,
  resourceId: string,
  defaultPoint: Record<string, string> | null | undefined,
): string | null {
  if (!resource) return null
  return celluleUnit(resource, { resource: resourceId, coordinates: defaultPoint ?? {} })
}
