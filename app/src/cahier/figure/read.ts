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
import type { CahierFigureSpec, FigureLevel } from './types'

export type { AcquisitionOptions }
export type { CelluleRefRead }

/** Niveau de lecture effectif d'une Figure (le territoire du Cahier porte son propre type). */
export function figureReadLevel(spec: CahierFigureSpec, territoireLevel: FigureLevel | null): FigureLevel | null {
  return spec.rows.kind === 'level' ? spec.rows.level : territoireLevel
}

/** Les lectures exactes d'une Figure, sans doublon interne. */
export function figureReads(spec: CahierFigureSpec, territoireLevel: FigureLevel | null = null): CelluleRefRead[] {
  const level = figureReadLevel(spec, territoireLevel)
  if (!level) return []
  return cellulesLiees(spec).map((cell) => ({ cell, level }))
}

/** Toutes les lectures d'un ensemble de Figures, une Cellule par niveau. */
export function planFigureReads(specs: readonly CahierFigureSpec[], territoireLevel: FigureLevel | null = null): CelluleDemand[] {
  return planCelluleRefs(specs.flatMap((spec) => figureReads(spec, territoireLevel)))
}

/** Acquiert les cohortes de toutes les Figures en une demande dédupliquée. */
export async function acquireFigureCohorts(
  specs: readonly CahierFigureSpec[],
  options: AcquisitionOptions & { territoireLevel?: FigureLevel | null } = {},
): Promise<AdmittedCohort[]> {
  const { territoireLevel = null, ...rest } = options
  return acquireCelluleRefs(specs.flatMap((spec) => figureReads(spec, territoireLevel)), rest)
}
