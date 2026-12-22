/**
 * La langue unique des dimensions « Mise en page » et « Dessin » du dialogue
 * Présentation (#1609) : les clés de lignes, leur applicabilité par marque,
 * l'état des attributs de Figure (largeur, hauteur, alignement) et les
 * réglages propres à la part de marque.
 *
 * Le dialogue, la boîte à outils et les tests lisent tous ces mêmes tables.
 * Module pur (aucun Vue, aucun Tiptap, aucune I/O).
 */
import {
  ALIGNEMENT_FIGURE_DEFAUT,
  ALIGNEMENTS_FIGURE,
  HAUTEUR_FIGURE_DEFAUT,
  HAUTEURS_FIGURE,
  LARGEUR_FIGURE_DEFAUT,
  LARGEURS_FIGURE,
  type AlignementFigure,
  type HauteurFigure,
  type LargeurFigure,
} from '@/cahier/document'

import { uniteVerrouillee } from './barres/brouillon'
import type { FigureDiscoveryResource } from './discovery'
import type { CahierFigureSpec, FigureMark } from './types'

/** Les dimensions du dialogue Présentation (#1609 ; Axes et Couleurs à venir). */
export type CleDimensionPresentation = 'textes' | 'mise-en-page' | 'dessin'
export const DIMENSIONS_PRESENTATION: readonly CleDimensionPresentation[] = ['textes', 'mise-en-page', 'dessin']

/** Les lignes de la dimension Mise en page, dans l'ordre canonique. */
export type CleLigneMiseEnPage = 'mise-largeur' | 'mise-hauteur' | 'mise-alignement'
export const CLES_MISE_EN_PAGE: readonly CleLigneMiseEnPage[] = ['mise-largeur', 'mise-hauteur', 'mise-alignement']

/** Les lignes possibles de la dimension Dessin (par marque, voir `clesDessinPourMarque`). */
export type CleLigneDessin = 'dessin-orientation' | 'dessin-largeur' | 'dessin-nom-source' | 'dessin-echelle-pourcent'

export interface EtatMiseEnPage {
  largeur: LargeurFigure
  hauteur: HauteurFigure
  alignement: AlignementFigure
}

function valeurParmi<T extends string>(valeur: unknown, offertes: readonly T[], defaut: T): T {
  return typeof valeur === 'string' && (offertes as readonly string[]).includes(valeur)
    ? valeur as T
    : defaut
}

/** L'état de Mise en page d'une Figure : ses attributs, retombés sur les défauts partagés. */
export function etatMiseEnPage(attrs: Record<string, unknown> | null | undefined): EtatMiseEnPage {
  return {
    largeur: valeurParmi(attrs?.width, LARGEURS_FIGURE, LARGEUR_FIGURE_DEFAUT),
    hauteur: valeurParmi(attrs?.height, HAUTEURS_FIGURE, HAUTEUR_FIGURE_DEFAUT),
    alignement: valeurParmi(attrs?.align, ALIGNEMENTS_FIGURE, ALIGNEMENT_FIGURE_DEFAUT),
  }
}

/**
 * L'Échelle 0–100 % d'une Figure de Barres : offerte seulement quand l'unité
 * verrouillée de la première barre est « % » (même loi que la boîte à outils).
 */
export function echellePourcentDisponible(
  spec: CahierFigureSpec | null | undefined,
  discovery: readonly FigureDiscoveryResource[],
): boolean {
  if (!spec || spec.mark !== 'bar' || !spec.bars) return false
  return uniteVerrouillee(spec.bars, discovery)?.trim() === '%'
}

/** Les lignes de la dimension Dessin pour la marque, dans l'ordre canonique. */
export function clesDessinPourMarque(
  marque: FigureMark,
  spec: CahierFigureSpec | null | undefined,
  discovery: readonly FigureDiscoveryResource[],
): CleLigneDessin[] {
  if (!spec) return []
  if (marque === 'bar' && spec.bars) {
    const cles: CleLigneDessin[] = ['dessin-orientation', 'dessin-largeur', 'dessin-nom-source']
    if (echellePourcentDisponible(spec, discovery)) cles.push('dessin-echelle-pourcent')
    return cles
  }
  if (marque === 'line' && spec.courbe) return ['dessin-nom-source']
  return []
}
