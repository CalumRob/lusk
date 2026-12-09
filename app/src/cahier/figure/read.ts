/**
 * Les lectures d'une Figure passent par le client sémantique partagé et son
 * ordonnanceur (#1270 « Binding resolver », #1272). Ce module ne possède que
 * la demande : une Cellule liée une fois par niveau, quelle que soit la
 * Figure ou l'encodage qui la nomme. L'acquisition, le regroupement en lots,
 * les délais et le cache de publication restent au client partagé.
 *
 * #1368 : une Figure dont les lignes sont les étapes d'un axe lit UN territoire
 * avec l'axe développé en coordonnées multi-valeurs (la lecture focale déjà
 * servie par le même client). Sans territoire, elle ne lit rien.
 */

import {
  acquireCelluleRefs, planCelluleRefs, type AcquisitionOptions, type CelluleRefRead,
} from '@/atelier/acquisition'
import { celluleEtapes } from '@/atelier/celluleLabels'
import type { AdmittedCohort, CelluleDemand, DiscoveryResource } from '@/atelier/types'

import { cellulesLiees } from './grammar'
import type { CahierFigureSpec, FigureLevel } from './types'

export type { AcquisitionOptions, CelluleRefRead }
export { readKey, territoryKey } from '@/atelier/celluleReadKey'

/** Le territoire du Cahier, tel que les lectures en ont besoin. */
export interface FigureReadTerritory {
  id: string
  type: FigureLevel
}

export interface FigureReadContext {
  /** Le territoire du Cahier ; absent = Cahier ouvert. */
  territory?: FigureReadTerritory | null
  /** La découverte producteur : les axes déclarés et leurs valeurs, dans l'ordre producteur. */
  discovery?: readonly DiscoveryResource[] | null
}

/** Les lectures exactes d'une Figure, sans doublon interne. */
export function figureReads(spec: CahierFigureSpec, context: FigureReadContext = {}): CelluleRefRead[] {
  if (spec.rows.kind === 'level') {
    const level = spec.rows.level
    return cellulesLiees(spec).map((cell) => ({ cell, level }))
  }
  const territory = context.territory
  if (!territory) return []
  const stepsRows = spec.rows
  const discovery = context.discovery
  const rowsResource = discovery?.find((candidate) => candidate.resource_id === stepsRows.resource)
  const values = celluleEtapes(rowsResource, stepsRows.coordinate).map((etape) => etape.value)
  if (!values.length) return []
  const reads: CelluleRefRead[] = []
  for (const cell of cellulesLiees(spec)) {
    // L'axe n'est développé que là où le producteur le déclare : on n'envoie
    // jamais une coordonnée inconnue de la ressource de l'encodage.
    const cellResource = discovery?.find((candidate) => candidate.resource_id === cell.resource)
    if (!celluleEtapes(cellResource, stepsRows.coordinate).length) continue
    for (const value of values) {
      reads.push({
        cell: { resource: cell.resource, coordinates: { ...cell.coordinates, [stepsRows.coordinate]: value } },
        level: territory.type,
        territory: territory.id,
      })
    }
  }
  return reads
}

/** Toutes les lectures d'un ensemble de Figures, une Cellule par niveau (et par territoire d'étapes). */
export function planFigureReads(
  specs: readonly CahierFigureSpec[],
  context: FigureReadContext = {},
): CelluleDemand[] {
  return planCelluleRefs(specs.flatMap((spec) => figureReads(spec, context)))
}

export interface FigureAcquisitionOptions extends AcquisitionOptions {
  /** Le territoire du Cahier ; absent = Cahier ouvert. */
  territory?: FigureReadTerritory | null
}

/** Acquiert les cohortes de toutes les Figures en une demande dédupliquée. */
export async function acquireFigureCohorts(
  specs: readonly CahierFigureSpec[],
  options: FigureAcquisitionOptions = {},
): Promise<AdmittedCohort[]> {
  const { territory = null, ...rest } = options
  const reads = specs.flatMap((spec) => figureReads(spec, { territory, discovery: rest.discovery }))
  return acquireCelluleRefs(reads, rest)
}
