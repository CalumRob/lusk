import type { LargeurFigure } from '../../document'

/**
 * La taille de la toile de l'Éditeur de figure (#1663 revue round 4, absorbe la
 * partie toile de #1667) : la figure se rend à sa largeur réelle dans le Format
 * courant — la catégorie de largeur de la Figure (`full`, `two-thirds`, `half`,
 * `third`) appliquée à la colonne disponible — réduite pour tenir dans la
 * colonne de gauche, jamais élargie au-delà ni déformée (la hauteur suit le
 * dessin de chaque marque). Le sélecteur de Format d'aperçu reste #1667 : il
 * fournira la colonne du Format choisi à ce même calcul.
 */
export const FRACTIONS_LARGEUR_FIGURE: Readonly<Record<LargeurFigure, number>> = {
  full: 1,
  'two-thirds': 2 / 3,
  half: 1 / 2,
  third: 1 / 3,
}

/** La largeur en px à laquelle la figure se rend dans la toile, pour une colonne de `colonnePx`. */
export function largeurToileFigure(colonnePx: number, largeur: LargeurFigure): number {
  if (!Number.isFinite(colonnePx) || colonnePx <= 0) return 0
  return Math.floor(colonnePx * FRACTIONS_LARGEUR_FIGURE[largeur])
}
