/**
 * Le seul propriétaire du libellé et de l'unité d'une Cellule (#1075/#1272).
 *
 * Un libellé vient de la déclaration producteur : ressource, puis intitulés de
 * coordonnées. Une ressource sans thème (`theme_id: ''`, l'AEDAR) n'a pas de
 * libellé lecteur et n'est pas nommée par son identifiant technique. Les
 * intitulés tout en capitales sont mis en casse de phrase ; un intitulé déjà
 * lisible est laissé tel quel. La convention INSEE F/M est celle de
 * `fiche/pyramideAge.ts`, et ne s'applique qu'à la coordonnée `sex`.
 *
 * L'unité est celle de la coordonnée `detail`/`declared_detail` quand la
 * ressource en déclare une (un profil peut changer d'unité selon la bande),
 * sinon celle de la ressource. Jamais une autre coordonnée (un temps de trajet
 * n'est pas l'unité du fait).
 */

import { LIBELLES_SEXE } from '@/fiche/pyramideAge'
import type { CelluleDeclaration } from '@/payload/semanticResourceClient'

import type { DiscoveryResource } from './types'

export interface CelluleReference {
  resource: string
  coordinates: Record<string, string>
}

export interface CelluleLabelParts {
  /** Vide quand le producteur ne déclare aucun libellé lecteur. */
  resourceLabel: string
  coordinateLabels: readonly string[]
  unit: string | null
}

const DETAIL_AXES = ['detail', 'declared_detail'] as const

export function resourceForCell(
  discovery: readonly DiscoveryResource[],
  resourceId: string,
): DiscoveryResource | undefined {
  return discovery.find((resource) => resource.resource_id === resourceId)
}

/** Casse de phrase : « MÉDECIN GÉNÉRALISTE » → « Médecin généraliste ». */
export function sentenceCaseLabel(label: string): string {
  const trimmed = label.trim()
  if (!trimmed) return ''
  const hasLower = trimmed !== trimmed.toLocaleUpperCase('fr-FR')
  const base = hasLower ? trimmed : trimmed.toLocaleLowerCase('fr-FR')
  return base.charAt(0).toLocaleUpperCase('fr-FR') + base.slice(1)
}

function detailCoordinate(resource: DiscoveryResource): CelluleDeclaration['coordinates'][number] | undefined {
  for (const name of DETAIL_AXES) {
    const coordinate = resource.cellule?.coordinates.find((candidate) => candidate.name === name)
    if (coordinate) return coordinate
  }
  return undefined
}

export function celluleUnit(
  resource: DiscoveryResource | undefined,
  cell: CelluleReference,
): string | null {
  if (!resource) return null
  const detail = detailCoordinate(resource)
  if (detail) {
    const value = detail.values.find((candidate) => candidate.value === cell.coordinates[detail.name])
    return value?.unit ?? (resource.unit || null)
  }
  return resource.unit || null
}

/** L'intitulé lecteur d'une valeur de coordonnée, jamais sa clé brute seule. */
export function celluleCoordinateLabel(
  resource: DiscoveryResource | undefined,
  coordinateName: string,
  value: string,
): string {
  if (coordinateName === 'sex' && (value === 'F' || value === 'M')) {
    return LIBELLES_SEXE[value]
  }
  const coordinate = resource?.cellule?.coordinates.find((candidate) => candidate.name === coordinateName)
  const declared = coordinate?.values.find((candidate) => candidate.value === value)
  return sentenceCaseLabel(declared?.label ?? value)
}

function readerResourceLabel(resource: DiscoveryResource | undefined): string {
  if (!resource) return ''
  // `theme_id: ''` is the producer's admission that this resource has no
  // theme/reader-facing label (the AEDAR aggregates). Never show its id.
  if (resource.theme_id === '') return ''
  return sentenceCaseLabel(resource.label)
}

export function celluleLabel(
  resource: DiscoveryResource | undefined,
  cell: CelluleReference,
): CelluleLabelParts {
  const coordinateLabels: string[] = []
  for (const coordinate of resource?.cellule?.coordinates ?? []) {
    const bound = cell.coordinates[coordinate.name]
    if (bound === undefined) continue
    coordinateLabels.push(celluleCoordinateLabel(resource, coordinate.name, bound))
  }
  return {
    resourceLabel: readerResourceLabel(resource),
    coordinateLabels,
    unit: celluleUnit(resource, cell),
  }
}

/** « Structure par âge · 65 à 79 ans · Femmes » */
export function celluleTexte(
  resource: DiscoveryResource | undefined,
  cell: CelluleReference,
): string {
  const label = celluleLabel(resource, cell)
  return [label.resourceLabel, ...label.coordinateLabels].filter((part) => part.length > 0).join(' · ')
}

/** Le titre d'axe par défaut, unité comprise : « … (%) ». */
export function celluleTitreAxe(
  resource: DiscoveryResource | undefined,
  cell: CelluleReference,
): string {
  const texte = celluleTexte(resource, cell)
  const unit = celluleUnit(resource, cell)
  return unit ? `${texte} (${unit})` : texte
}
