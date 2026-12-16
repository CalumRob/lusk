import type { FigureRepere, FigureRepereAxis } from '../repere/types'
import type { CahierFigureSpec, FigureMark } from '../types'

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
  /** Lit le repère d'un axe. */
  repereDe(spec: CahierFigureSpec, axe: FigureRepereAxis): FigureRepere | undefined
  /** Pose ou retire le repère d'un axe (null = retrait). */
  definirRepere(spec: CahierFigureSpec, axe: FigureRepereAxis, repere: FigureRepere | null): CahierFigureSpec
  /** Nature de la Couleur : Barres et Courbe sont toujours catégorielles. */
  readonly natureCouleur: 'toujours-categorielle' | 'variable'
  /** Les entrées de légende viennent du modèle propre de la marque (barres/courbe). */
  readonly legendeDepuisModelePropre: boolean
}
