/**
 * Le sous-ensemble de la découverte producteur dont une Figure a besoin.
 *
 * `GET /api/resources` déclare, pour chaque ressource Cellule-éligible, ses
 * coordonnées, les valeurs autorisées, leurs intitulés et unités, les
 * combinaisons valides et le point par défaut. Rien ici n'est recopié : c'est
 * la forme publique de cette déclaration (api/ENDPOINTS.md).
 */

import type { FigureLevel } from './types'

export interface CelluleCoordinateValue {
  value: string
  label: string
  unit?: string | null
}

export interface CelluleCoordinate {
  name: string
  values: readonly CelluleCoordinateValue[]
}

export interface CelluleDeclaration {
  coordinates: readonly CelluleCoordinate[]
  valid_combinations?: readonly Record<string, string>[]
  default_point?: Record<string, string> | null
}

/** La déclaration producteur d'une ressource adressable par Cellule. */
export interface FigureDiscoveryResource {
  resource_id: string
  label: string
  unit: string
  allowed_levels?: readonly string[]
  sources?: readonly string[]
  shapes?: readonly string[]
  cellule?: CelluleDeclaration | null
}

export function ressourcePourCellule(
  discovery: readonly FigureDiscoveryResource[],
  resourceId: string,
): FigureDiscoveryResource | undefined {
  return discovery.find((resource) => resource.resource_id === resourceId)
}

export function niveauAutorise(resource: FigureDiscoveryResource, level: FigureLevel): boolean {
  return !resource.allowed_levels || resource.allowed_levels.includes(level)
}
