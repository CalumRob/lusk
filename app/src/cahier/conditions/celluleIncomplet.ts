import { resourceForCell } from '@/atelier/celluleLabels'

import type { FigureDiscoveryResource } from '../figure/discovery'
import type { FigureCell } from '../figure/types'

/**
 * Les coordonnées requises d'une Cellule absentes de ses coordonnées et sans
 * défaut publié (#1654 revue) : une cohorte complète ne viendra jamais pour
 * cette Cellule tant que l'auteur n'a pas choisi les coordonnées — le détail
 * le dit nommément plutôt que « aucune valeur pour l'instant ».
 */
export function coordonneesManquantes(cellule: FigureCell, discovery: readonly FigureDiscoveryResource[]): string[] {
  const ressource = resourceForCell(discovery, cellule.resource)
  if (!ressource) return []
  const defauts = ressource.cellule?.default_point ?? {}
  return (ressource.cellule?.coordinates ?? [])
    .filter((c) => !cellule.coordinates[c.name] && !defauts[c.name])
    .map((c) => c.label ?? c.name)
}
