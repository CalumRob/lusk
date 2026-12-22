/**
 * La langue unique des dimensions « Mise en page » et « Style » du dialogue
 * Présentation (#1609) : les clés de lignes, leur applicabilité par marque,
 * l'état des attributs de Figure (largeur, hauteur, alignement), l'Espacement
 * de la spec (#1613) et les réglages propres à la part de marque, retombés sur
 * les défauts partagés des marques (`barresVides`, `courbeVide`,
 * `FIGURE_BAR_WIDTH_DEFAUT`).
 *
 * Le module est nommé par ses deux dimensions (jamais « Présentation », qui
 * nomme le dialogue entier) pour laisser Axes (#1611) vivre à côté.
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

import { barresVides, uniteVerrouillee } from './barres/brouillon'
import {
  FIGURE_BAR_WIDTH_DEFAUT,
  type FigureBarNameSource,
  type FigureBarOrientation,
  type FigureBarWidth,
} from './barres/types'
import { courbeVide } from './courbe/brouillon'
import type { FigureDiscoveryResource } from './discovery'
import { resoudreEspacementFigure } from './espacement'
import type { CahierFigureSpec, FigureMark, FigureSpacing } from './types'

/** Les dimensions du dialogue Présentation (#1609 ; Couleurs #1610 ; Axes #1611). */
export type CleDimensionPresentation = 'textes' | 'axes' | 'mise-en-page' | 'couleurs' | 'style'
export const DIMENSIONS_PRESENTATION: readonly CleDimensionPresentation[] = ['textes', 'axes', 'mise-en-page', 'couleurs', 'style']
export function estDimensionPresentation(id: string): id is CleDimensionPresentation {
  return (DIMENSIONS_PRESENTATION as readonly string[]).includes(id)
}

/** Les lignes de la dimension Mise en page, dans l'ordre canonique. */
export type CleLigneMiseEnPage = 'mise-largeur' | 'mise-hauteur' | 'mise-alignement' | 'mise-espacement'
export const CLES_MISE_EN_PAGE: readonly CleLigneMiseEnPage[] = ['mise-largeur', 'mise-hauteur', 'mise-alignement', 'mise-espacement']

/** Les lignes possibles de la dimension Style (par marque, voir `clesStylePourMarque`). */
export type CleLigneStyle = 'style-orientation' | 'style-largeur' | 'style-nom-source' | 'style-echelle-pourcent'

export interface EtatMiseEnPage {
  largeur: LargeurFigure
  hauteur: HauteurFigure
  alignement: AlignementFigure
  /** L'Espacement vit dans la spec (#1613), pas dans les attributs de Figure. */
  espacement: FigureSpacing
}

function valeurParmi<T extends string>(valeur: unknown, offertes: readonly T[], defaut: T): T {
  return typeof valeur === 'string' && (offertes as readonly string[]).includes(valeur)
    ? valeur as T
    : defaut
}

/**
 * L'état de Mise en page d'une Figure : ses attributs (largeur, hauteur,
 * alignement) et l'Espacement de sa spec, retombés sur les défauts partagés.
 */
export function etatMiseEnPage(
  attrs: Record<string, unknown> | null | undefined,
  spec?: CahierFigureSpec | null,
): EtatMiseEnPage {
  return {
    largeur: valeurParmi(attrs?.width, LARGEURS_FIGURE, LARGEUR_FIGURE_DEFAUT),
    hauteur: valeurParmi(attrs?.height, HAUTEURS_FIGURE, HAUTEUR_FIGURE_DEFAUT),
    alignement: valeurParmi(attrs?.align, ALIGNEMENTS_FIGURE, ALIGNEMENT_FIGURE_DEFAUT),
    espacement: resoudreEspacementFigure(spec),
  }
}

export interface EtatStyle {
  orientation: FigureBarOrientation
  largeurBarres: FigureBarWidth
  nomSourceBarres: FigureBarNameSource
  nomSourceCourbe: FigureBarNameSource
  percentScale: boolean
}

/** L'état de Style d'une Figure : ses réglages de marque, retombés sur les défauts partagés. */
export function etatStyle(spec: CahierFigureSpec | null | undefined): EtatStyle {
  const defautsBarres = barresVides()
  const defautsCourbe = courbeVide()
  const bars = spec?.bars
  const courbe = spec?.courbe
  return {
    orientation: bars?.orientation ?? defautsBarres.orientation,
    largeurBarres: bars?.barWidth ?? FIGURE_BAR_WIDTH_DEFAUT,
    nomSourceBarres: bars?.nameSource ?? defautsBarres.nameSource,
    nomSourceCourbe: courbe?.nameSource ?? defautsCourbe.nameSource,
    percentScale: bars?.percentScale ?? defautsBarres.percentScale,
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

/** Les lignes de la dimension Style pour la marque, dans l'ordre canonique. */
export function clesStylePourMarque(
  marque: FigureMark,
  spec: CahierFigureSpec | null | undefined,
  discovery: readonly FigureDiscoveryResource[],
): CleLigneStyle[] {
  if (!spec) return []
  if (marque === 'bar' && spec.bars) {
    const cles: CleLigneStyle[] = ['style-orientation', 'style-largeur', 'style-nom-source']
    if (echellePourcentDisponible(spec, discovery)) cles.push('style-echelle-pourcent')
    return cles
  }
  if (marque === 'line' && spec.courbe) return ['style-nom-source']
  return []
}
