/**
 * Les types de la Figure Courbe (#1471) : sa part dans la spec du document et
 * le modèle rendu.
 *
 * Une Courbe est une liste EXPLICITE de séries : chaque série est une Cellule
 * dont toutes les coordonnées sont fixées SAUF celle de l'axe de la courbe, et
 * un rattachement territorial (le Cahier, ou un territoire fixé — les règles
 * des Barres). L'axe est une propriété de la FIGURE, choisie par la première
 * série puis verrouillée : il est stocké par son NOM déclaré, jamais par une
 * position. Les valeurs de l'axe et leurs libellés viennent de la découverte
 * producteur, dans son ordre déclaré — jamais recopiés ici.
 *
 * Un rattachement `population` (#1472) étend l'union : la série se déploie en
 * une ligne par territoire du niveau qui passe le filtre de la figure.
 */

import type { FigureBarNameSource, FigureBarTerritory, FigureTerritoryBinding } from '../barres/types'
import type { FigureRepereAxis, FigureReperes } from '../repere/types'
import type { FigureCell, FigureLevel } from '../types'

/**
 * Le rattachement territorial d'une série de Courbe : les deux formes des
 * Barres (Cahier, fixé) et la population (#1472), qui déploie la série en une
 * ligne par territoire du niveau. Additif : les formes existantes sont intactes.
 */
export type FigureCourbeTerritoryBinding =
  | FigureTerritoryBinding
  | { kind: 'population'; level?: FigureLevel }

/** Une série : une Cellule sans sa coordonnée d'axe, et le territoire où elle se lit. */
export interface FigureCourbeSerie {
  /**
   * L'identité stable de la série : la sélection, le panneau et les noms écrits
   * la nomment par cet id, jamais par sa place dessinée. Absent dans les
   * documents très anciens : dérivé de la place écrite.
   */
  id?: string
  /** Toutes les coordonnées déclarées sauf celle de l'axe de la courbe. */
  cell: FigureCell
  territory: FigureCourbeTerritoryBinding
  /**
   * Demi-teinte (#1452) : la série se dessine à ~45 % de sa couleur, jamais en
   * automatique — un réglage manuel par série, absent = pleine couleur.
   */
  demiTeinte?: boolean
}

/** La part Courbe d'une Figure : les séries et les options qui les décrivent. */
export interface FigureCourbeSpec {
  series: FigureCourbeSerie[]
  /**
   * Le NOM de la coordonnée qui porte l'axe de la courbe (ex. « horizon »),
   * écrit une fois pour la Figure dès la première série. Absent d'un document
   * sans série ; jamais une position, toujours le nom déclaré.
   */
  axe?: string
  nameSource: FigureBarNameSource
  colourSource: FigureBarNameSource
  /** Les noms écrits par l'auteur, par id de série : absent = nom automatique. */
  labels?: Record<string, string>
  /** Étiquettes de l'axe des valeurs inclinées à 45°, quand elles sont denses. */
  inclineLabels?: boolean
  /** Repères : la Courbe n'écrit que celui de l'axe de mesure (y). */
  reperes?: FigureReperes
}

/** L'id d'une série : le sien, sinon sa place écrite (documents sans id). */
export function idSerie(serie: FigureCourbeSerie, index: number): string {
  return serie.id?.trim() ? serie.id : `serie-${index}`
}

/** Une valeur de l'axe telle que la découverte la déclare : sa clé et son libellé. */
export interface FigureCourbeAxeValeur {
  value: string
  label: string
  unit: string | null
}

/** La coordonnée d'axe résolue : son nom, son intitulé lecteur, ses valeurs ordonnées. */
export interface FigureCourbeAxe {
  name: string
  label: string
  unit: string | null
  values: readonly FigureCourbeAxeValeur[]
}

/** Un point rendu : sa valeur publiée, ou sa raison d'absence — jamais un zéro inventé. */
export interface FigureCourbePointModel {
  /** La clé du point dans la Figure : série + valeur d'axe. */
  key: string
  axisValue: string
  axisLabel: string
  value: number | null
  reason: string | null
  unit: string | null
  /** Filtre de population (#1089) : membres réellement utilisés par le recalcul, quand il a lieu. */
  passingMembers?: number
  memberTotal?: number
  memberLevel?: FigureLevel
  /** Membres retenus par le filtre (passants), distincts des éligibles au recalcul. */
  membresRetenus?: number
  membresTotal?: number
}

/** Une série rendue : ses points dans l'ordre de l'axe, ses traits et ses points isolés. */
export interface FigureCourbeSerieModel {
  id: string
  key: string
  name: string
  /** Le nom automatique (avant surcharge par l'auteur) : le « reset » y revient. */
  defaultName?: string
  /** Vrai quand l'auteur a écrit le nom de cette série. */
  customLabel?: boolean
  /** La clé de couleur (Cellule ou territoire, selon la source) : celle des couleurs enregistrées. */
  categoryKey: string
  cellLabel: string
  territory: FigureBarTerritory | null
  color: string
  demiTeinte?: boolean
  /**
   * Ligne générée par un rattachement population (#1472) : sa série parente
   * dans la spec (sélection, panneau, nom écrit) et son niveau. Absent d'une
   * série explicite.
   */
  generatedBy?: { serieId: string; level: FigureLevel }
  /** Vrai pour la ligne générée qui porte le territoire focal du Cahier (#1472). */
  isFocal?: boolean
  /** Un point par valeur d'axe, dans l'ordre déclaré — présents et absents. */
  points: FigureCourbePointModel[]
  /**
   * Les traits continus, par indices de points consécutifs disponibles : un
   * trou coupe le trait, jamais un segment par-dessus l'absence. Chaque trait
   * porte au moins deux points.
   */
  segments: number[][]
  /** Les points isolés (un point disponible que ses voisins ne rejoignent pas). */
  isoles: number[]
  /** Vrai quand aucun point de la série n'est disponible. */
  missing: boolean
  /** L'index écrit par l'auteur : le nom et la couleur gardent leur rang. */
  sourceIndex: number
}

export interface FigureCourbeLegendEntry {
  /**
   * La clé de l'entrée : l'id de la série explicite, `seriesId|focalId` pour
   * l'entrée focale d'une population, ou `seriesId|population` pour ses pairs
   * agrégés (#1472).
   */
  key: string
  /** La clé de couleur (Cellule ou territoire, selon la source) : celle des couleurs enregistrées. */
  categoryKey?: string
  /** Demi-teinte de la série : la teinte fait partie de l'identité de l'entrée. */
  demiTeinte?: boolean
  label: string
  color: string
  missing: boolean
}

/** Le modèle rendu d'une Figure Courbe. */
export interface FigureCourbeModel {
  /** Le nom de la coordonnée d'axe, ou null tant que la Figure n'a pas de série. */
  axe: string | null
  /** L'intitulé lecteur de la coordonnée d'axe (déclaré, jamais un code). */
  axeLabel: string | null
  axeUnit: string | null
  axisValues: readonly string[]
  axisLabels: readonly string[]
  inclineLabels: boolean
  repere: { value: number; label?: string; axis: FigureRepereAxis } | null
  nameSource: FigureBarNameSource
  colourSource: FigureBarNameSource
  /** Marqueurs de points affichés (#1471) : `display.points`, défaut faux. */
  points: boolean
  /** La part commune des noms, portée par le titre de la Figure. */
  sharedName: string
  unit: string | null
  minimum: number
  maximum: number
  ticks: number[]
  /** Les séries dans l'ordre ÉCRIT (la Courbe ne trie pas). */
  series: FigureCourbeSerieModel[]
  legend: FigureCourbeLegendEntry[]
  /** Comptes agrégés par série population pour l'aperçu du filtre (#1472). */
  populationCounts?: Array<{ level: FigureLevel; retenus: number; total: number }>
  emptyText: string | null
  toutesIndisponibles: boolean
}
