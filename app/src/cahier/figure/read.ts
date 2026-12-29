/**
 * Les lectures d'une Figure (#1270 « Binding resolver », #1272, #1504). Ce
 * module ne possède que la demande : une Cellule liée une fois par niveau,
 * quelle que soit la Figure ou l'encodage qui la nomme. L'acquisition passe
 * par la couche v2 et la loi (`@/cellules`).
 *
 * Une Figure de Barres (#1369) lit chaque Cellule au niveau du territoire
 * qu'elle déclare : celui du Cahier (sa région à défaut) ou un territoire fixé.
 * Le dispatch par marque (facette de composition) décide du plan exact.
 */

import {
  acquireCelluleRefs, planCelluleRefs, type AcquisitionOptions, type CelluleRefRead,
} from '@/cellules'
import type { AdmittedCohort, CelluleDemand } from '@/atelier/types'

import { figureSpecInvalidPath } from '../document'
import { compositionMarquePourSpec } from './core/registreCompositions'
import type { FigureDiscoveryResource } from './discovery'
import type { CahierFigureSpec, FigureLevel } from './types'


export type { CelluleRefRead }

/** Niveau de lecture effectif d'une Figure (le territoire du Cahier porte son propre type). */
export function figureReadLevel(spec: CahierFigureSpec): FigureLevel {
  return spec.rows.level
}

/** Les lectures exactes d'une Figure, sans doublon interne. */
export function figureReads(
  spec: CahierFigureSpec,
  niveauCahier?: FigureLevel | null,
  discovery?: readonly FigureDiscoveryResource[],
): CelluleRefRead[] {
  // Spec invalide (document corrompu, copie reconstruite) : aucune lecture,
  // jamais d'exception — les appelants montrent l'état invalide de la Figure.
  if (figureSpecInvalidPath(spec) !== null) return []
  return compositionMarquePourSpec(spec).lectures(spec, niveauCahier, discovery)
}

/** Toutes les lectures d'un ensemble de Figures, une Cellule par niveau. */
export function planFigureReads(
  specs: readonly CahierFigureSpec[],
  niveauCahier?: FigureLevel | null,
  discovery?: readonly FigureDiscoveryResource[],
): CelluleDemand[] {
  return planCelluleRefs(specs.flatMap((spec) => figureReads(spec, niveauCahier, discovery)))
}

/** Acquiert les cohortes de toutes les Figures en une demande dédupliquée. */
export async function acquireFigureCohorts(
  specs: readonly CahierFigureSpec[],
  options: AcquisitionOptions = {},
  niveauCahier?: FigureLevel | null,
  discovery?: readonly FigureDiscoveryResource[],
): Promise<AdmittedCohort[]> {
  return acquireCelluleRefs(specs.flatMap((spec) => figureReads(spec, niveauCahier, discovery)), options)
}
