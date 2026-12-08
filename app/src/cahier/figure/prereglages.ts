/**
 * Les Préréglages de figure : des données sur la grammaire (CONTEXT.md
 * « Préréglage de figure »). Le constructeur les offre d'abord ; ouvrir la
 * grammaire ne change que les encodages, jamais un type de figure codé en dur.
 */

import { displayedByDefault, type FigureEncoding, type FigureLevel, type FigureMark, type CahierFigureSpec } from './types'

export interface FigurePrereglage {
  id: string
  label: string
  description: string
  mark: FigureMark
  /** Les encodages que ce Préréglage demande de lier. */
  encodings: readonly FigureEncoding[]
}

export const PREREGLAGE_NUAGE = 'nuage'

export const PREREGLAGE_NOMBRE = 'nombre'
export const PREREGLAGE_BARRES_COMPAREES = 'barres-comparees'

export const FIGURE_PREREGLAGES: readonly FigurePrereglage[] = [
  {
    id: PREREGLAGE_NUAGE,
    label: 'Nuage de points',
    description: 'Comparer deux indicateurs : chaque territoire est un point.',
    mark: 'point',
    encodings: ['x', 'y'],
  },
  {
    id: PREREGLAGE_NOMBRE,
    label: 'Nombre',
    description: 'Afficher la valeur publiée pour le territoire choisi.',
    mark: 'number',
    encodings: ['y'],
  },
  {
    id: PREREGLAGE_BARRES_COMPAREES,
    label: 'Barres comparées',
    description: 'Comparer la valeur du territoire au groupe comparé.',
    mark: 'bar',
    encodings: ['y'],
  },
]

export function prereglageParId(id: string): FigurePrereglage | undefined {
  return FIGURE_PREREGLAGES.find((prereglage) => prereglage.id === id)
}

/** Le spec de départ d'un Préréglage : rien n'est encore lié. */
export function figurePourPrereglage(id: string, level: FigureLevel): CahierFigureSpec | null {
  const prereglage = prereglageParId(id)
  if (!prereglage) return null
  const rows = id === PREREGLAGE_NOMBRE || id === PREREGLAGE_BARRES_COMPAREES
    ? { kind: 'territoire' as const }
    : { kind: 'level' as const, level }
  return {
    prereglage: prereglage.id,
    mark: prereglage.mark,
    rows,
    encodings: {},
    display: displayedByDefault(),
    texts: {},
  }
}
