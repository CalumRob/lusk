/**
 * Le sous-ensemble de la découverte dont une Figure a besoin, construit par
 * l'Atelier depuis le catalogue v2 (`decouverteDepuisCatalogue`) : ressource,
 * libellé de la table v2, unité, coordonnées déclarées par le descripteur et
 * sources déclarées.
 */

import type { CelluleDeclaration } from '@/payload/semanticResourceClient'
import type { CohortSource } from '@/atelier/types'

import type { FigureLevel } from './types'

/** La déclaration producteur Cellule est celle du client sémantique ; jamais recopiée. */

/** La déclaration producteur d'une ressource adressable par Cellule. */
export interface FigureDiscoveryResource {
  resource_id: string
  theme_id?: string
  label: string
  unit: string
  allowed_levels?: readonly string[]
  sources?: readonly string[]
  /** Sources déclarées par le descripteur v2, citées avant toute lecture (#1305). */
  sourcesDeclarees?: readonly CohortSource[]
  shapes?: readonly string[]
  cellule?: CelluleDeclaration | null
}

export function niveauAutorise(resource: FigureDiscoveryResource, level: FigureLevel): boolean {
  return !resource.allowed_levels || resource.allowed_levels.includes(level)
}
