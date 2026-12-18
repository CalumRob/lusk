/**
 * Contrats partagés et neutres du dessin en anneaux de l'Anneau (#1575),
 * repris du prototype HLM (#1039) : le composant ne connaît que des anneaux,
 * des parts, des couleurs et une description d'infobulle ; la marque prépare
 * ses anneaux, ses couleurs, ses légendes et ses infobulles.
 */
import type { CahierTooltipRow } from '@/fiche/cahierFigureGrammaire'

/**
 * La valeur d'atténuation du dessin : l'opacité d'une part non survolée (ou
 * non focus) quand une part est mise en avant, et l'opacité au repos d'un
 * anneau marqué `dimmed`. Les deux lisent cette constante.
 */
export const CAHIER_DONUT_DIM_OPACITY = 0.55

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
  /** La part est absente : nommée en légende mais jamais dimensionnée dans le dessin. */
  missing?: boolean
}

export interface CahierDonutRing {
  key: string
  /** Le nom lu dans la légende des anneaux (le territoire, ou « Anneau N »). */
  label: string
  segments: readonly CahierDonutSegment[]
  /**
   * Le tour complet de l'anneau, en valeur : les parts remplissent leur part
   * de ce total et le reste est une piste vide. Absent, la somme des parts.
   */
  total?: number | null
  /** L'anneau de comparaison : au repos, ses parts prennent l'opacité atténuée. */
  dimmed?: boolean
  /** Raison lisible quand l'anneau n'est pas dessiné (dépassement, absence, total). */
  reason?: string | null
  /** Un libellé d'état ou de reste non couvert (vide si le tour est plein). */
  note?: string | null
}

export interface CahierDonutReading {
  title: string
  subtitle?: string
  rows: readonly CahierTooltipRow[]
}

/** Une légende préparée par la marque : entrées, teintes des glyphes et libellé. */
export interface CahierDonutLegend {
  entries: readonly import('@/fiche/cahierFigureGrammaire').FigureLegendEntry[]
  markColors?: Readonly<Record<string, string>>
  label: string
}
