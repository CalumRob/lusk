/**
 * Les PrǸrǸglages de figure : des donnǸes sur la grammaire (CONTEXT.md
 * « PrǸrǸglage de figure »). Le constructeur les offre d'abord ; ouvrir la
 * grammaire ne change que les encodages, jamais un type de figure codǸ en dur.
 */

import { displayedByDefault, type FigureEncoding, type FigureLevel, type FigureMark, type CahierFigureSpec } from './types'

export interface FigurePrereglage {
  id: string
  label: string
  description: string
  mark: FigureMark
  /** Les encodages que ce PrǸrǸglage demande de lier. */
  encodings: readonly FigureEncoding[]
}

export const PREREGLAGE_NUAGE = 'nuage'

export const FIGURE_PREREGLAGES: readonly FigurePrereglage[] = [
  {
    id: PREREGLAGE_NUAGE,
    label: 'Nuage de points',
    description: 'Comparer deux indicateurs : chaque territoire est un point.',
    mark: 'point',
    encodings: ['x', 'y'],
  },
]

export function prereglageParId(id: string): FigurePrereglage | undefined {
  return FIGURE_PREREGLAGES.find((prereglage) => prereglage.id === id)
}

/** Le spec de dǸpart d'un PrǸrǸglage : rien n'est encore liǸ. */
export function figurePourPrereglage(id: string, level: FigureLevel): CahierFigureSpec | null {
  const prereglage = prereglageParId(id)
  if (!prereglage) return null
  return {
    prereglage: prereglage.id,
    mark: prereglage.mark,
    rows: { kind: 'level', level },
    encodings: {},
    display: displayedByDefault(),
    texts: {},
  }
}
