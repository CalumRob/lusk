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

import type { CelluleDeclaration } from '@/payload/semanticResourceClient'
import { LIBELLES_SEXE } from '@/payload/types'

import type { DiscoveryResource } from './types'
import { FIGURE_DETAIL_FALLBACK_LABEL, LIBELLES_COORDONNEES_CELLULES, LIBELLES_RESSOURCES_CELLULES } from '@/cahier/content'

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

/** Une étape d'un axe déclaré : sa valeur producteur, son intitulé, son unité. */
export interface CelluleEtape {
  value: string
  label: string
  unit: string | null
}

/**
 * Les étapes d'un axe d'une ressource, dans l'ORDRE du producteur (#1368).
 * Vide quand la ressource ou l'axe n'est pas déclaré : aucune étape inventée.
 */
export function celluleEtapes(
  resource: DiscoveryResource | undefined,
  coordinateName: string,
): CelluleEtape[] {
  const coordinate = resource?.cellule?.coordinates.find((candidate) => candidate.name === coordinateName)
  if (!coordinate) return []
  return coordinate.values.map((value) => ({
    value: value.value,
    label: celluleCoordinateLabel(resource, coordinateName, value.value),
    unit: value.unit ?? resource?.unit ?? null,
  }))
}

function readerResourceLabel(resource: DiscoveryResource | undefined): string {
  if (!resource) return ''
  // Producer label first (if ever declared as reader-facing), then app map.
  if (resource.theme_id === '') {
    return LIBELLES_RESSOURCES_CELLULES[resource.resource_id] ?? ''
  }
  return sentenceCaseLabel(resource.label)
}


/** Nom de coordonnée lecteur : producteur API, puis map app, puis repli générique. */
export function celluleCoordinateName(
  resource: DiscoveryResource | undefined,
  coordinateName: string,
): string {
  const coordinate = resource?.cellule?.coordinates.find((candidate) => candidate.name === coordinateName)
  const raw = (coordinate as { label?: string } | undefined)?.label
  if (raw && raw.trim()) return sentenceCaseLabel(raw)
  const byResource = resource ? LIBELLES_COORDONNEES_CELLULES[resource.resource_id]?.[coordinateName] : undefined
  if (byResource) return byResource
  const global = LIBELLES_COORDONNEES_CELLULES['*']?.[coordinateName]
  if (global) return global
  return FIGURE_DETAIL_FALLBACK_LABEL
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

function isBareCoordinateLabel(label: string | undefined, value: string): boolean {
  const normalize = (text: string): string =>
    text.normalize('NFD').replace(/\p{M}/gu, '').trim().toLocaleLowerCase('fr-FR')
  return !label?.trim() || normalize(label) === normalize(value)
}

/**
 * The reader title of a Cellule. When the producer only repeats the raw code
 * as the value's label (DPE « A », a year « 2022 »), the code is not a reader
 * label: name the indicator, then the coordinate — never a bare code after a
 * dot. This is still built only from contract labels.
 */
export function celluleTitreFigure(
  resource: DiscoveryResource | undefined,
  cell: CelluleReference,
): string {
  const label = celluleLabel(resource, cell)
  const bare = resource?.cellule?.coordinates.some((coordinate) => {
    const bound = cell.coordinates[coordinate.name]
    if (bound === undefined) return false
    return isBareCoordinateLabel(
      coordinate.values.find((value) => value.value === bound)?.label,
      bound,
    )
  }) ?? false
  if (bare && label.resourceLabel) {
    return `${label.resourceLabel} : ${label.coordinateLabels.join(' · ')}`
  }
  return [label.resourceLabel, ...label.coordinateLabels].filter((part) => part.length > 0).join(' · ')
}

/** Le titre d'axe par défaut, unité comprise : « … (%) ». */
export function celluleTitreAxe(
  resource: DiscoveryResource | undefined,
  cell: CelluleReference,
): string {
  const texte = celluleTitreFigure(resource, cell)
  const unit = celluleUnit(resource, cell)
  return unit ? `${texte} (${unit})` : texte
}
