/**
 * Les Préréglages de figure : des données sur la grammaire (CONTEXT.md
 * « Préréglage de figure »). Le constructeur les offre d'abord ; ouvrir la
 * grammaire ne change que les encodages, jamais un type de figure codé en dur.
 */

import { FIGURE_BARRES_DESCRIPTION, FIGURE_BARRES_LABEL, FIGURE_COURBE_DESCRIPTION, FIGURE_COURBE_LABEL } from '../content'
import { barresVides } from './barres/brouillon'
import { courbeVide } from './courbe/brouillon'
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
export const PREREGLAGE_BARRES = 'barres'
export const PREREGLAGE_COURBE = 'courbe'

export const FIGURE_PREREGLAGES: readonly FigurePrereglage[] = [
  {
    id: PREREGLAGE_NUAGE,
    label: 'Nuage de points',
    description: 'Comparer deux indicateurs : chaque territoire est un point.',
    mark: 'point',
    encodings: ['x', 'y'],
  },
  {
    id: PREREGLAGE_BARRES,
    label: FIGURE_BARRES_LABEL,
    description: FIGURE_BARRES_DESCRIPTION,
    mark: 'bar',
    encodings: [],
  },
  {
    id: PREREGLAGE_COURBE,
    label: FIGURE_COURBE_LABEL,
    description: FIGURE_COURBE_DESCRIPTION,
    mark: 'line',
    encodings: [],
  },
]

export function prereglageParId(id: string): FigurePrereglage | undefined {
  return FIGURE_PREREGLAGES.find((prereglage) => prereglage.id === id)
}

/** Le spec de départ d'un Préréglage : rien n'est encore lié. */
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
    ...(prereglage.mark === 'bar' ? { bars: barresVides() } : {}),
    ...(prereglage.mark === 'line' ? { courbe: courbeVide() } : {}),
  }
}
