/**
 * Les lectures d'une Figure passent par le client sémantique partagé et son
 * ordonnanceur (#1270 « Binding resolver », #1272). Ce module ne possède que
 * la demande : une Cellule liée une fois par niveau, quelle que soit la
 * Figure ou l'encodage qui la nomme. L'acquisition, le regroupement en lots,
 * les délais et le cache de publication restent au client partagé.
 */

import {
  acquireCelluleRefs, planCelluleRefs, type AcquisitionOptions, type CelluleRefRead,
} from '@/atelier/acquisition'
import type { AdmittedCohort, CelluleDemand } from '@/atelier/types'

import { cellulesLiees } from './grammar'
import type { CahierFigureSpec } from './types'

export type { AcquisitionOptions }
export type { CelluleRefRead }

/** Les lectures exactes d'une Figure, sans doublon interne. */
export function figureReads(spec: CahierFigureSpec): CelluleRefRead[] {
  return cellulesLiees(spec).map((cell) => ({ cell, level: spec.rows.level }))
}

/** Toutes les lectures d'un ensemble de Figures, une Cellule par niveau. */
export function planFigureReads(specs: readonly CahierFigureSpec[]): CelluleDemand[] {
  return planCelluleRefs(specs.flatMap(figureReads))
}

/** Acquiert les cohortes de toutes les Figures en une demande dédupliquée. */
export async function acquireFigureCohorts(
  specs: readonly CahierFigureSpec[],
  options: AcquisitionOptions = {},
): Promise<AdmittedCohort[]> {
  return acquireCelluleRefs(specs.flatMap(figureReads), options)
}
