/**
 * La dimension « Couleurs » du dialogue Présentation de la figure (#1610) :
 * les rangées disponibles pour la Figure, leur résumé vivant et le résumé de
 * la cellule de la bande. Module pur (aucun Vue, aucun I/O), partagé par le
 * dialogue et ses tests comme la loi de lecture des teintes et le libellé
 * adaptatif Dégradé / Palette de la rangée d'échelle.
 */
import {
  FIGURE_COULEUR_PAR_DEFAUT_LABEL,
  FIGURE_COULEURS_PERSONNALISEES_LABEL,
  FIGURE_DEGRADE_LABEL,
  FIGURE_DEGRADE_PANEL_LABEL,
  FIGURE_ECHELLE_DIVERGENTE_LABEL,
  FIGURE_ECHELLE_SEQUENTIELLE_LABEL,
  FIGURE_PALETTE_LABEL,
  FIGURE_PALETTE_PANEL_LABEL,
  FIGURE_PRESENTATION_INDISPONIBLE_LABEL,
} from '@/cahier/content'

import {
  echelleEffective,
  paletteCategorielleAppliquee,
} from './echellesCouleur'
import type { CategorieFigureCouleur } from './couleurFigure'
import { estFigureToile } from './estFigureToile'
import type { CahierFigureSpec } from './types'

export type CleLigneCouleurs = 'mark' | 'teintes' | 'categories'

export interface ContexteCouleursFigure {
  categories: readonly CategorieFigureCouleur[]
  colourType: 'numerique' | 'categoriel' | null
  /** La couleur du repère effective de l'hôte, sinon celle de la spec. */
  markColor?: string | null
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

/** La couleur du repère portée par la spec, ou rien (défaut). */
export function couleurRepereFigure(spec: CahierFigureSpec | null | undefined): string | null {
  return spec?.colours?.mark ?? null
}

/** Le résumé de la couleur du repère effective : le hex, ou « Par défaut ». */
export function resumeCouleurRepere(couleur: string | null | undefined): string {
  return couleur ? couleur.toUpperCase() : FIGURE_COULEUR_PAR_DEFAUT_LABEL
}

/** Le résumé d'un ensemble catégoriel : palette active, sinon « Personnalisées ». */
export function resumePaletteCategorielle(categories: readonly CategorieFigureCouleur[]): string {
  return paletteCategorielleAppliquee(categories)?.label ?? FIGURE_COULEURS_PERSONNALISEES_LABEL
}

/**
 * Le libellé de la rangée d'échelle, adapté au mode de Couleur : « Dégradé »
 * pour une échelle numérique (Séquentielle / Divergente), « Palette » sinon
 * (Couleur catégorielle, ensembles d'une toile sans Couleur Cellule).
 * Même condition que les contrôles rendus : catégoriel ⇒ ensembles.
 */
export function libelleEchelleCouleursFigure(
  contexte: Pick<ContexteCouleursFigure, 'colourType'>,
): string {
  return contexte.colourType === 'categoriel' ? FIGURE_PALETTE_LABEL : FIGURE_DEGRADE_LABEL
}

/** Le libellé du panneau d'échelle, pendant de `libelleEchelleCouleursFigure`. */
export function libellePanneauEchelleCouleursFigure(
  contexte: Pick<ContexteCouleursFigure, 'colourType'>,
): string {
  return contexte.colourType === 'categoriel' ? FIGURE_PALETTE_PANEL_LABEL : FIGURE_DEGRADE_PANEL_LABEL
}

export function resumeTeintesFigure(
  spec: CahierFigureSpec | null | undefined,
  contexte: ContexteCouleursFigure,
): string {
  if (contexte.colourType === 'categoriel') return resumePaletteCategorielle(contexte.categories)
  const echelle = echelleEffective(spec?.colours?.scale)
  return echelle.kind === 'divergente' ? FIGURE_ECHELLE_DIVERGENTE_LABEL : FIGURE_ECHELLE_SEQUENTIELLE_LABEL
}

/** Le résumé de la cellule « Couleurs » de la bande : le mode de couleur en vigueur. */
export function resumeCouleursFigure(
  spec: CahierFigureSpec | null | undefined,
  contexte: ContexteCouleursFigure,
): string {
  if (!spec) return FIGURE_PRESENTATION_INDISPONIBLE_LABEL
  const cellule = spec.encodings?.colour ?? null
  const toile = estFigureToile(spec)
  if (!cellule && !toile) {
    return resumeCouleurRepere(contexte.markColor !== undefined ? contexte.markColor : couleurRepereFigure(spec))
  }
  return resumeTeintesFigure(spec, contexte)
}
