/**
 * Contrats partagés et neutres du dessin en anneaux (#1575, groupes #1581),
 * repris du prototype HLM (#1039) : le composant ne connaît que des groupes
 * côte à côte (chacun un nom et 1–3 anneaux concentriques), des parts, des
 * couleurs et une description d'infobulle ; la marque prépare ses groupes,
 * ses couleurs et ses infobulles. Aucune légende n'est dessinée ici : la
 * légende de la Figure reste la seule.
 */
import type { HauteurFigure } from '@/cahier/document'
import type { CahierTooltipRow } from '@/fiche/cahierFigureGrammaire'
import type { FigureSpacing } from '../types'
import { hauteurDessinFigurePx } from './cahierScatterGeometry'

/**
 * La valeur d'atténuation du dessin : l'opacité d'une part non survolée (ou
 * non focus) quand une part est mise en avant.
 */
export const CAHIER_DONUT_DIM_OPACITY = 0.55

/**
 * L'unique multiplicateur du diamètre d'un anneau sur la hauteur de figure
 * partagée (#1598, #1600) : la Hauteur (Compacte / Normale / Haute) donne le
 * diamètre par la hauteur de dessin partagée × ce multiplicateur, en pixels
 * CSS. Une seule échelle règle les trois hauteurs ; à 0,5 elle donne 120 / 170
 * / 240 px. Le SVG reste borné par `min(size, 100 %)` : un anneau Haute ne
 * déborde jamais de sa colonne.
 */
export const CAHIER_DONUT_ECHELLE_FIGURE = 0.5

function diametrePourHauteur(valeurHauteur: number): string {
  const valeur = Math.round(valeurHauteur * CAHIER_DONUT_ECHELLE_FIGURE * 100) / 100
  return `${valeur}px`
}

function diametreAnneau(height: HauteurFigure): string {
  return diametrePourHauteur(hauteurDessinFigurePx(height))
}

/**
 * Le diamètre avec le respir du dessin de l'Espacement (#1613) : la hauteur de
 * dessin partagée de toutes les marques, par la loi unique.
 */
export function diametreAnneauAvecEcart(height: HauteurFigure, espacement: FigureSpacing): string {
  return diametrePourHauteur(hauteurDessinFigurePx(height, espacement))
}

/** Le diamètre maximal d'un anneau par Hauteur de Figure, dérivé de la base partagée. */
export const CAHIER_DONUT_DIAMETERS: Record<HauteurFigure, string> = {
  compact: diametreAnneau('compact'),
  normal: diametreAnneau('normal'),
  tall: diametreAnneau('tall'),
}

export interface CahierDonutSegment {
  /** La clé propre de l'arc dans ce dessin (sélection, unicité de l'identité DOM). */
  key: string
  /**
   * La clé partagée entre anneaux pour l'emphase : survoler ou focuser une
   * part met en avant la part de même clé dans tous les anneaux. Défaut : `key`.
   */
  partKey?: string
  label: string
  /** Poids non négatif ; les parts sont dessinées proportionnellement à leur somme. */
  value: number
  color: string
}

export interface CahierDonutRing {
  key: string
  /** Le nom lu dans l'infobulle et l'aria de l'anneau. */
  label: string
  segments: readonly CahierDonutSegment[]
  /**
   * Le tour complet de l'anneau, en valeur : les parts remplissent leur part
   * de ce total et le reste est une piste vide. Absent, la somme des parts.
   */
  total?: number | null
}

/**
 * Un groupe d'anneaux (#1581) : sa clé et ses anneaux concentriques (3 au
 * plus). Le nom du groupe n'est pas dessiné ici : c'est un texte du document
 * de la Figure (#1600), hors du graphique.
 */
export interface CahierDonutGroupe {
  key: string
  rings: readonly CahierDonutRing[]
}

export interface CahierDonutReading {
  title: string
  subtitle?: string
  rows: readonly CahierTooltipRow[]
}
