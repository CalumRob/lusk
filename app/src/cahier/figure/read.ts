/**
 * Les lectures d'une Figure passent par le client sémantique partagé et son
 * ordonnanceur (#1270 « Binding resolver », #1272). Ce module ne possède que
 * la demande : une Cellule liée une fois par niveau, quelle que soit la
 * Figure ou l'encodage qui la nomme. L'acquisition, le regroupement en lots,
 * les délais et le cache de publication restent au client partagé.
 *
 * Une Figure de Barres (#1369) lit chaque Cellule au niveau du territoire
 * qu'elle déclare : celui du Cahier (sa région à défaut) ou un territoire fixé.
 */

import {
  acquireCelluleRefs, planCelluleRefs, type AcquisitionOptions, type CelluleRefRead,
} from '@/atelier/acquisition'
import { cellKey } from '@/atelier/state'
import type { AdmittedCohort, CelluleDemand } from '@/atelier/types'

import { cellulesLiees } from './grammar'
import type { CahierFigureSpec, FigureLevel } from './types'

export type { AcquisitionOptions }
export type { CelluleRefRead }

/** Niveau de lecture effectif d'une Figure (le territoire du Cahier porte son propre type). */
export function figureReadLevel(spec: CahierFigureSpec): FigureLevel {
  return spec.rows.level
}

/** Les lectures exactes d'une Figure, sans doublon interne. */
export function figureReads(spec: CahierFigureSpec, niveauCahier?: FigureLevel | null): CelluleRefRead[] {
  if (spec.bars) {
    const niveauDefaut = niveauCahier ?? 'region'
    const seen = new Set<string>()
    const reads: CelluleRefRead[] = []
    for (const barre of spec.bars.bars) {
      for (const segment of barre.segments) {
        const level = segment.territory.kind === 'fixed' ? segment.territory.type : niveauDefaut
        const key = `${cellKey(segment.cell)}|${level}`
        if (seen.has(key)) continue
        seen.add(key)
        reads.push({ cell: segment.cell, level })
      }
    }
    return reads
  }
  return cellulesLiees(spec).map((cell) => ({ cell, level: figureReadLevel(spec) }))
}

/** Toutes les lectures d'un ensemble de Figures, une Cellule par niveau. */
export function planFigureReads(specs: readonly CahierFigureSpec[], niveauCahier?: FigureLevel | null): CelluleDemand[] {
  return planCelluleRefs(specs.flatMap((spec) => figureReads(spec, niveauCahier)))
}

/** Acquiert les cohortes de toutes les Figures en une demande dédupliquée. */
export async function acquireFigureCohorts(
  specs: readonly CahierFigureSpec[],
  options: AcquisitionOptions = {},
  niveauCahier?: FigureLevel | null,
): Promise<AdmittedCohort[]> {
  return acquireCelluleRefs(specs.flatMap((spec) => figureReads(spec, niveauCahier)), options)
}
