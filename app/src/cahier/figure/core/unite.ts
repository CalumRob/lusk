/**
 * L'unité verrouillée d'un ensemble de segments (#1575) : celle de son premier
 * segment, lue dans la découverte. Partagée par les Barres et l'Anneau ; le
 * message de refus reste `raisonUniteDifferente`.
 */
import { celluleUnit, resourceForCell } from '@/atelier/celluleLabels'
import type { DiscoveryResource } from '@/atelier/types'
import type { FigureSegment } from './segment'

/** L'unité du premier segment d'une liste, ou null si la liste est vide. */
export function unitePremierSegment(
  segments: readonly FigureSegment[] | undefined,
  discovery: readonly DiscoveryResource[],
): string | null {
  const premier = segments?.[0]
  if (!premier) return null
  return celluleUnit(resourceForCell(discovery, premier.cell.resource), premier.cell)
}
