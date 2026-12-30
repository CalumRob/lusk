import { FORMATS } from '../../content'
import { fractionLargeurFigure, type LargeurFigure } from '../../document'

/**
 * La taille de la toile de l'Éditeur de figure (#1663 revue round 6, absorbe la
 * partie toile de #1667, ADR-0062 §5) : la figure se rend à sa taille RÉELLE
 * dans le Format courant — largeur réelle = fraction de sa catégorie (`full`,
 * `two-thirds`, `half`, `third`, loi unique `fractionLargeurFigure`) appliquée
 * à la colonne du Format (`FORMATS`, entrée Web) — puis réduite UNIFORMÉMENT
 * (`echellePourTenir`) pour tenir dans la zone de gauche. Jamais reflowée à la
 * colonne : les largeurs relatives et les retours d'étiquettes restent ceux de
 * la page, seule l'échelle change. Le sélecteur de Format d'aperçu reste #1667 :
 * il fournira la colonne du Format choisi à ce même calcul.
 */

/** La largeur en px de la colonne du Format courant (Web, seul Format disponible aujourd'hui). */
export function largeurColonneFormatCourantPx(): number {
  return FORMATS.find((format) => format.id === 'web')?.largeurColonnePx ?? 0
}

/** La largeur en px de la Figure dans le Format courant, avant réduction pour la toile. */
export function largeurReelleFigure(largeur: LargeurFigure): number {
  return Math.round(largeurColonneFormatCourantPx() * fractionLargeurFigure(largeur))
}

/**
 * Le facteur de réduction uniforme pour tenir dans la zone : le plus
 * contraignant de la largeur (colonne disponible / largeur réelle) et de la
 * hauteur (hauteur disponible / hauteur du contenu), borné à 1 (jamais
 * d'agrandissement). Une dimension non mesurée (≤ 0 ou non finie) ne contraint
 * pas — repli à 1, le CSS prend le relais.
 */
export function echellePourTenir(
  colonnePx: number,
  hauteurPx: number,
  largeurReellePx: number,
  hauteurContenuPx: number,
): number {
  let echelle = 1
  if (Number.isFinite(colonnePx) && colonnePx > 0 && Number.isFinite(largeurReellePx) && largeurReellePx > 0) {
    echelle = Math.min(echelle, colonnePx / largeurReellePx)
  }
  if (Number.isFinite(hauteurPx) && hauteurPx > 0 && Number.isFinite(hauteurContenuPx) && hauteurContenuPx > 0) {
    echelle = Math.min(echelle, hauteurPx / hauteurContenuPx)
  }
  return echelle
}
