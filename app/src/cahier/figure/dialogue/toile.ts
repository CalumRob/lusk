import { fractionLargeurFigure, type LargeurFigure } from '../../document'

/**
 * La taille de la toile de l'Éditeur de figure (#1663 revue round 5, absorbe la
 * partie toile de #1667) : la figure se rend d'abord à sa largeur RÉELLE dans
 * le Format courant — la fraction de sa catégorie (`full`, `two-thirds`,
 * `half`, `third`, loi unique `fractionLargeurFigure`) appliquée à la colonne
 * du Format — puis réduite pour tenir dans la colonne de gauche, jamais
 * élargie au-delà ni déformée. Le sélecteur de Format d'aperçu reste #1667 :
 * il fournira la colonne du Format choisi à ce même calcul.
 *
 * Le Format courant est Web (seul Format disponible aujourd'hui, `FORMATS`) :
 * sa colonne est la colonne de contenu canonique (`--content-max-width`).
 */
export const LARGEUR_COLONNE_FORMAT_COURANT_PX = 1200

/** La largeur en px de la Figure dans le Format courant, avant réduction pour la toile. */
export function largeurReelleFigure(largeur: LargeurFigure): number {
  return Math.round(LARGEUR_COLONNE_FORMAT_COURANT_PX * fractionLargeurFigure(largeur))
}

/** La largeur en px à laquelle la figure se rend dans la toile : sa largeur réelle du Format, réduite à la colonne disponible. */
export function largeurToileFigure(colonnePx: number, largeur: LargeurFigure): number {
  if (!Number.isFinite(colonnePx) || colonnePx <= 0) return 0
  return Math.floor(Math.min(colonnePx, largeurReelleFigure(largeur)))
}
