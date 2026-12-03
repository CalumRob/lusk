/**
 * Le libellé d'une Cellule vient de la déclaration producteur : le nom de sa
 * ressource et les intitulés de ses coordonnées. Aucun libellé métier n'est
 * écrit ici ; une valeur que le producteur ne nomme pas se lit par sa clé.
 *
 * L'unité d'une Cellule est celle de sa coordonnée `detail`/`declared_detail`
 * quand la ressource en déclare une (un profil peut changer d'unité selon la
 * bande), sinon celle de la ressource. Jamais la première unité trouvée au
 * hasard d'une autre coordonnée (un temps de trajet n'est pas l'unité du fait).
 */

import type { FigureCell } from './types'
import type { FigureDiscoveryResource } from './discovery'

export interface CelluleLabel {
  resourceLabel: string
  coordinateLabels: readonly string[]
  unit: string | null
}

const DETAIL_AXES = ['detail', 'declared_detail'] as const

function detailAxis(resource: FigureDiscoveryResource): { name: string } | null {
  for (const name of DETAIL_AXES) {
    const coordinate = resource.cellule?.coordinates.find((candidate) => candidate.name === name)
    if (coordinate) return { name }
  }
  return null
}

export function celluleUnit(
  resource: FigureDiscoveryResource | undefined,
  cell: FigureCell,
): string | null {
  if (!resource) return null
  const detail = detailAxis(resource)
  if (detail) {
    const value = resource.cellule?.coordinates
      .find((candidate) => candidate.name === detail.name)?.values
      .find((candidate) => candidate.value === cell.coordinates[detail.name])
    return value?.unit ?? (resource.unit || null)
  }
  return resource.unit || null
}

export function celluleLabel(
  resource: FigureDiscoveryResource | undefined,
  cell: FigureCell,
): CelluleLabel {
  const coordinateLabels: string[] = []
  for (const coordinate of resource?.cellule?.coordinates ?? []) {
    const bound = cell.coordinates[coordinate.name]
    if (bound === undefined) continue
    const declared = coordinate.values.find((value) => value.value === bound)
    coordinateLabels.push(declared?.label ?? bound)
  }
  return {
    resourceLabel: resource?.label ?? cell.resource,
    coordinateLabels,
    unit: celluleUnit(resource, cell),
  }
}

/** « Structure par âge · 65 à 79 ans · Femmes » */
export function celluleTexte(
  resource: FigureDiscoveryResource | undefined,
  cell: FigureCell,
): string {
  const label = celluleLabel(resource, cell)
  return [label.resourceLabel, ...label.coordinateLabels].join(' · ')
}

/** Le titre d'axe par défaut, unité comprise : « … (%) ». */
export function celluleTitreAxe(
  resource: FigureDiscoveryResource | undefined,
  cell: FigureCell,
): string {
  const label = celluleLabel(resource, cell)
  const texte = [label.resourceLabel, ...label.coordinateLabels].join(' · ')
  return label.unit ? `${texte} (${label.unit})` : texte
}
