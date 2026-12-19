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

/**
 * La valeur d'atténuation du dessin : l'opacité d'une part non survolée (ou
 * non focus) quand une part est mise en avant.
 */
export const CAHIER_DONUT_DIM_OPACITY = 0.55

/**
 * Le diamètre maximal d'un anneau par Hauteur de Figure (#1595) : la Hauteur
 * (Compacte / Normale / Haute) règle le diamètre comme elle règle la hauteur
 * des autres marques, en gardant leur proportion (240 / 340 / 480). Normale
 * vaut le défaut historique du composant, 19rem. Le SVG reste borné par
 * `min(size, 100 %)` : un anneau Haute ne déborde jamais de sa colonne.
 */
export const CAHIER_DONUT_DIAMETERS: Record<HauteurFigure, string> = {
  compact: '13.5rem',
  normal: '19rem',
  tall: '27rem',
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

/** Un groupe d'anneaux (#1581) : son nom affiché et ses anneaux concentriques (3 au plus). */
export interface CahierDonutGroupe {
  key: string
  label: string
  rings: readonly CahierDonutRing[]
}

export interface CahierDonutReading {
  title: string
  subtitle?: string
  rows: readonly CahierTooltipRow[]
}
