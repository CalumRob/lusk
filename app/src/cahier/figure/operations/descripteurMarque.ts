import type { FigureDiscoveryResource } from '../discovery'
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
 * Les sections que l'Éditeur de figure peut rendre pour une marque (#1666,
 * ADR-0062 décision 4) : les sections de données de son panneau (`x`/`y`/
 * `size`/`colour`/`toile`, `filtre`, `territoire`) puis les sections de
 * présentation qu'elle porte (`axes`, `repere`, `elements`, `mise-en-page`,
 * `style` ; `colour` est la section Couleurs unique, données et présentation
 * confondues). Le tiroir Type n'est pas une section de marque : l'hôte le
 * rend toujours en premier. Libellés et icônes restent dans `content.ts`.
 */
export type CleSectionFigure =
  | 'x' | 'y' | 'size' | 'colour' | 'filtre' | 'toile' | 'territoire'
  | 'axes' | 'repere' | 'elements' | 'mise-en-page' | 'style'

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
  readonly panel: 'nuage' | 'barres' | 'courbe' | 'anneau'
  /** La figure porte un onglet Territoire(s). */
  readonly aTerritoire: boolean
  /**
   * Les sections ORDONNÉES de l'Éditeur de figure pour cette marque (#1666) :
   * l'hôte rend exactement cette liste (après le tiroir Type), sans aucune
   * liste de sections en dur. La marque ne déclare que ce qu'elle porte
   * (Axes et Ligne de repère seulement pour les marques qui en ont).
   */
  readonly sections: readonly CleSectionFigure[]
  /** Raison de refuser une ressource à la sélection (null = sélectionnable). */
  raisonRessourceIneligible(resource: FigureDiscoveryResource | undefined): string | null
  /** Brouillon vide de cette marque (ADR-0058 : la logique de départ vit ici). */
  brouillonVide(prereglage: FigurePrereglage, level: FigureLevel): CahierFigureSpec
  /** La figure est-elle complète pour « Valider » (option `requis` obligatoire). */
  estComplet(spec: CahierFigureSpec, options: OptionsCompletudeFigure): boolean
  /** Message quand la part de marque est vide, sinon null. */
  raisonVide(spec: CahierFigureSpec): string | null
  /** Lit le repère d'un axe. */
  repereDe(spec: CahierFigureSpec, axe: FigureRepereAxis): FigureRepere | undefined
  /** Pose ou retire le repère d'un axe (null = retrait). */
  definirRepere(spec: CahierFigureSpec, axe: FigureRepereAxis, repere: FigureRepere | null): CahierFigureSpec
  /** Nature de la Couleur : 'variable' (numérique ou catégorielle selon les données) ou 'toujours-categorielle'. */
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
  categoriesModele(spec: CahierFigureSpec | import('../types').CahierFigureSpecResolu, model: FigureModel | null): Array<{ key: string; categoryKey?: string; label: string; color: string; alpha?: number; missing?: boolean }> | null
}
