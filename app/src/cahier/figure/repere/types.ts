/**
 * Le repère d'une Figure (#1369, extrait des Barres pour être partagé) : une
 * ligne de repère sur un axe des valeurs, avec son libellé. Une pièce de
 * dessin (`RepereFigure.vue`) et un bloc de boîte à outils (`BlocRepere.vue`,
 * un par axe) pour tous les types de Figure.
 *
 * Jusqu'à un repère PAR AXE, indépendants (#1369 r15) : un Nuage peut porter
 * une ligne verticale (x) et une horizontale (y) en même temps ; les Barres
 * n'en utilisent que celui de leur axe de mesure.
 */

/** L'axe des valeurs sur lequel le repère se place : `y` (Colonnes) ou `x` (Lignes). */
export type FigureRepereAxis = 'x' | 'y'

export interface FigureRepere {
  value: number
  /** Absent ou blanc : la ligne seule se dessine, aucun texte. */
  label?: string
  /**
   * L'axe des valeurs. Dans `FigureReperes`, l'emplacement fait foi ; ce
   * champ reste accepté dans les documents pour compatibilité de lecture.
   */
  axis?: FigureRepereAxis
}

/** Jusqu'à un repère par axe, chacun indépendant (#1369 r15). */
export interface FigureReperes {
  x?: FigureRepere
  y?: FigureRepere
}
