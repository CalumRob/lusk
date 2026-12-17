import type { FigureModel } from '../grammar'
import type { FigurePrereglage } from '../prereglages'
import type { FigureRepere, FigureRepereAxis } from '../repere/types'
import type { CahierFigureSpec, FigureEncoding, FigureLevel, FigureMark } from '../types'

export interface EntreeLegendeDocument {
  key: string
  categoryKey?: string
  label: string
}

/** Résultat de synchronisation de légende pour le document. */
export interface LegendeDocumentMarque {
  entrees: EntreeLegendeDocument[]
  /** Source de la couleur (barres/courbe) ; absent pour un nuage. */
  sourceCouleur?: 'cellule' | 'territoire'
}

/** Options de complétude : les encodages requis du Préréglage actif (obligatoire). */
export interface OptionsCompletudeFigure {
  requis: readonly FigureEncoding[]
  /** Prédicat de validité d'une Cellule (source connue, niveau autorisé, coords complètes). */
  estValide: (cell: import('../types').FigureColourSource) => boolean
}

/**
 * Descripteur d'une marque de figure (ADR-0058) : le point d'extension par
 * marque. Les opérations partagées et l'éditeur dispatchent par là, sans
 * branchement sur `spec.bars` / `spec.courbe`.
 *
 * Clé = `mark` (jamais « type de figure »). Un nouveau Préréglage réutilise
 * le descripteur de sa marque ; seule une nouvelle marque en ajoute un.
 */
export interface DescripteurMarque {
  readonly mark: FigureMark
  /** Panneau du dialogue (choix du rendu, pas une logique de figure). */
  readonly panel: 'nuage' | 'barres' | 'courbe'
  /** Le filtre de population peut porter sur des segments (Barres). */
  readonly filtreParSegments: boolean
  /** La figure porte un onglet Territoire(s) et une part de marque éditable. */
  readonly aTerritoire: boolean
  /** La figure expose des encodages (x/y/couleur/taille) au lieu d'une part barres/courbe. */
  readonly aEncodages: boolean
  /** La figure porte un axe de coordonnée (courbe). */
  readonly aAxe: boolean
  /** La saisie autorise plusieurs séries par coordonnée. */
  readonly multiSeries: boolean
  /** Message quand la part de marque est vide (validation). */
  readonly labelVide: string | null
  /** Brouillon vide de cette marque (ADR-0058 : la logique de départ vit ici). */
  brouillonVide(prereglage: FigurePrereglage, level: FigureLevel): CahierFigureSpec
  /** La figure est-elle complète pour « Valider » (option `requis` obligatoire). */
  estComplet(spec: CahierFigureSpec, options: OptionsCompletudeFigure): boolean
  /** Lit le repère d'un axe. */
  repereDe(spec: CahierFigureSpec, axe: FigureRepereAxis): FigureRepere | undefined
  /** Pose ou retire le repère d'un axe (null = retrait). */
  definirRepere(spec: CahierFigureSpec, axe: FigureRepereAxis, repere: FigureRepere | null): CahierFigureSpec
  /** Nature de la Couleur : Barres et Courbe sont toujours catégorielles. */
  readonly natureCouleur: 'toujours-categorielle' | 'variable'
  /** Les entrées de légende viennent du modèle propre de la marque (barres/courbe). */
  readonly legendeDepuisModelePropre: boolean
  /**
   * Entrées de légende à synchroniser dans le document, ou null si cette marque
   * ne pilote pas la légende par ce mécanisme. Porte aussi la source de couleur
   * (titre de légende) quand la marque en a une.
   */
  legendeDocument(spec: CahierFigureSpec, model: FigureModel): LegendeDocumentMarque | null
  /**
   * Entrées de catégorie de couleur issues du modèle (pour le sélecteur), ou null
   * si cette marque ne fournit pas de catégories par ce mécanisme.
   */
  categoriesModele(spec: CahierFigureSpec, model: FigureModel | null): Array<{ key: string; categoryKey?: string; label: string; color: string; alpha?: number; missing?: boolean }> | null
}
