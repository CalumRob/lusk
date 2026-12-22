/**
 * La dimension « Couleurs » du dialogue Présentation de la figure (#1610) :
 * les rangées disponibles pour la Figure, leur résumé vivant et le résumé de
 * la cellule de la bande. Module pur (aucun Vue, aucun I/O), partagé par le
 * dialogue et ses tests comme la loi de lecture des teintes.
 */
import {
  FIGURE_COULEUR_PAR_DEFAUT_LABEL,
  FIGURE_COULEURS_PERSONNALISEES_LABEL,
  FIGURE_ECHELLE_DIVERGENTE_LABEL,
  FIGURE_ECHELLE_SEQUENTIELLE_LABEL,
  FIGURE_PRESENTATION_INDISPONIBLE_LABEL,
} from '@/cahier/content'

import {
  echelleEffective,
  paletteCategorielleAppliquee,
} from './echellesCouleur'
import type { CahierFigureSpec } from './types'

export type CleLigneCouleurs = 'mark' | 'teintes' | 'categories'

export interface CategorieFigureCouleur {
  key: string
  label: string
  color: string
}

export interface ContexteCouleursFigure {
  categories: readonly CategorieFigureCouleur[]
  colourType: 'numerique' | 'categoriel' | null
}

/** La Figure porte-t-elle une toile (Barres, Courbe ou Anneau) ? Même règle que la boîte à outils. */
export function estFigureToile(spec: CahierFigureSpec | null | undefined): boolean {
  if (!spec) return false
  if (spec.mark === 'bar') return (spec.bars ?? null) !== null
  if (spec.mark === 'line') return (spec.courbe ?? null) !== null
  if (spec.mark === 'arc') return (spec.anneau ?? null) !== null
  return false
}

/** Les rangées de la dimension Couleurs, dans l'ordre canonique. */
export function rangeesCouleursDisponibles(
  spec: CahierFigureSpec | null | undefined,
  contexte: ContexteCouleursFigure,
): CleLigneCouleurs[] {
  if (!spec) return []
  const cellule = spec.encodings?.colour ?? null
  const toile = estFigureToile(spec)
  const rangees: CleLigneCouleurs[] = []
  if (!cellule && !toile) rangees.push('mark')
  if (cellule || toile) {
    rangees.push('teintes')
    if (contexte.colourType === 'categoriel' && contexte.categories.length > 0) {
      rangees.push('categories')
    }
  }
  return rangees
}

/** La couleur du repère de la Figure, ou rien (défaut). */
export function couleurRepereFigure(spec: CahierFigureSpec | null | undefined): string | null {
  return spec?.colours?.mark ?? null
}

export function resumeCouleurRepere(spec: CahierFigureSpec | null | undefined): string {
  const couleur = couleurRepereFigure(spec)
  return couleur ? couleur.toUpperCase() : FIGURE_COULEUR_PAR_DEFAUT_LABEL
}

function resumePaletteCategorielle(categories: readonly CategorieFigureCouleur[]): string {
  return paletteCategorielleAppliquee(categories)?.label ?? FIGURE_COULEURS_PERSONNALISEES_LABEL
}

export function resumeTeintesFigure(
  spec: CahierFigureSpec | null | undefined,
  contexte: ContexteCouleursFigure,
): string {
  if (contexte.colourType === 'categoriel') return resumePaletteCategorielle(contexte.categories)
  const echelle = echelleEffective(spec?.colours?.scale)
  return echelle.kind === 'divergente' ? FIGURE_ECHELLE_DIVERGENTE_LABEL : FIGURE_ECHELLE_SEQUENTIELLE_LABEL
}

export function resumeCouleursCategories(categories: readonly CategorieFigureCouleur[]): string {
  return resumePaletteCategorielle(categories)
}

/** Le résumé de la cellule « Couleurs » de la bande : le mode de couleur en vigueur. */
export function resumeCouleursFigure(
  spec: CahierFigureSpec | null | undefined,
  contexte: ContexteCouleursFigure,
): string {
  if (!spec) return FIGURE_PRESENTATION_INDISPONIBLE_LABEL
  const cellule = spec.encodings?.colour ?? null
  const toile = estFigureToile(spec)
  if (!cellule && !toile) return resumeCouleurRepere(spec)
  return resumeTeintesFigure(spec, contexte)
}
