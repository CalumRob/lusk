/**
 * Le repère d'une Figure (#1369, extrait des Barres pour être partagé) : une
 * ligne de repère plaçable sur l'axe des valeurs (x ou y), avec son libellé.
 * Une seule pièce de dessin (`RepereFigure.vue`) et un seul bloc de boîte à
 * outils (`BlocRepere.vue`) pour tous les types de Figure ; les Barres
 * l'utilisent, le Nuage le branchera avec #1088.
 */

/** L'axe des valeurs sur lequel le repère se place : `y` (Colonnes) ou `x` (Lignes). */
export type FigureRepereAxis = 'x' | 'y'

export interface FigureRepere {
  value: number
  /** Absent : le libellé par défaut est la valeur formatée avec son unité. */
  label?: string
  /**
   * L'axe des valeurs. Optionnel dans les documents existants : chaque type
   * de Figure le déduit de son orientation quand il est absent.
   */
  axis?: FigureRepereAxis
}
