/**
 * Les Préréglages de figure : des données sur la grammaire (CONTEXT.md
 * « Préréglage de figure »). Le constructeur les offre d'abord ; ouvrir la
 * grammaire ne change que les encodages, jamais un type de figure codé en dur.
 */

import { FIGURE_ANNEAU_DESCRIPTION, FIGURE_ANNEAU_LABEL, FIGURE_BARRES_DESCRIPTION, FIGURE_BARRES_LABEL, FIGURE_COURBE_DESCRIPTION, FIGURE_COURBE_LABEL } from '../content'
import { descripteurMarqueOptionnel } from './operations/registreMarques'
import type { FigureEncoding, FigureLevel, FigureMark, CahierFigureSpec } from './types'

export interface FigurePrereglage {
  id: string
  label: string
  description: string
  mark: FigureMark
  /** Les encodages que ce Préréglage demande de lier. */
  encodings: readonly FigureEncoding[]
}

const PREREGLAGE_NUAGE = 'nuage'
const PREREGLAGE_BARRES = 'barres'
const PREREGLAGE_COURBE = 'courbe'
const PREREGLAGE_ANNEAU = 'anneau'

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
  {
    id: PREREGLAGE_ANNEAU,
    label: FIGURE_ANNEAU_LABEL,
    description: FIGURE_ANNEAU_DESCRIPTION,
    mark: 'arc',
    encodings: [],
  },
]

function prereglageParId(id: string): FigurePrereglage | undefined {
  return FIGURE_PREREGLAGES.find((prereglage) => prereglage.id === id)
}

/** Le spec de départ d'un Préréglage : rien n'est encore lié. */
export function figurePourPrereglage(id: string, level: FigureLevel): CahierFigureSpec | null {
  const prereglage = prereglageParId(id)
  if (!prereglage) return null
  const descripteur = descripteurMarqueOptionnel(prereglage.mark)
  if (!descripteur) return null
  return descripteur.brouillonVide(prereglage, level)
}
