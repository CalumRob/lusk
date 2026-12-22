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
 * Une figure à lignes générées par population est un autre rattachement
 * (ticket de suite #1472) : rien ici ne le prépare.
 */

import type { FigureBarNameSource, FigureBarTerritory, FigureTerritoryBinding } from '../barres/types'
import { FIGURE_ALPHA_DEMI_TEINTE_MIGRATION } from '../core/alpha'
import type { FigureRepereAxis, FigureReperes } from '../repere/types'
import type { FigureAxisPresentationResolue, FigureCell, FigureLevel } from '../types'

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
  territory: FigureTerritoryBinding
  /** Alpha de la série (#1489) : éclaircissement en % (0–100) ; absent = 100 (pleine couleur). */
  alpha?: number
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

/** Une série brute de migration : la forme courante, ou l'ancienne `demiTeinte` booléenne (#1489). */
type SerieAVecDemiTeinte = FigureCourbeSerie & { demiTeinte?: boolean }

/** Une part Courbe brute : les séries courantes, ou d'anciennes séries `demiTeinte` (#1489). */
export type FigureCourbeSpecBrute = Omit<FigureCourbeSpec, 'series'> & {
  series: readonly SerieAVecDemiTeinte[]
}

/**
 * La migration de la part Courbe (#1489) : l'ancienne `demiTeinte: true` d'une
 * série devient `alpha: 45` ; `false` et l'absence retirent la clé historique
 * (absent = 100). Les autres champs de la série sont inchangés. Idempotente :
 * une part déjà migrée revient telle quelle (même objet).
 */
export function normaliserPartCourbe(spec: FigureCourbeSpecBrute): FigureCourbeSpec {
  if (!spec.series.some((serie) => 'demiTeinte' in serie)) return spec as FigureCourbeSpec
  const series = spec.series.map((serie) => {
    if (!('demiTeinte' in serie)) return serie as FigureCourbeSerie
    const { demiTeinte, ...reste } = serie
    return demiTeinte === true
      ? { ...reste, alpha: FIGURE_ALPHA_DEMI_TEINTE_MIGRATION }
      : reste
  })
  return { ...spec, series }
}

/** Une valeur de l'axe telle que la découverte la déclare : sa clé et son libellé. */

/** La coordonnée d'axe résolue : son nom, son intitulé lecteur, ses valeurs ordonnées. */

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
  /** Alpha de la série (#1489) : absent quand la couleur est pleine (100). */
  alpha?: number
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
  /** L'id de la série parente quand cette série est générée (#1487). */
  generatedBy?: string
}

export interface FigureCourbeLegendEntry {
  /** La clé de l'entrée : l'id de la série. */
  key: string
  /** La clé de couleur (Cellule ou territoire, selon la source) : celle des couleurs enregistrées. */
  categoryKey?: string
  /** Alpha de la série (#1489) : la valeur fait partie de l'identité de l'entrée ; absent = pleine couleur. */
  alpha?: number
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
  /** Les libellés automatiques déclarés (avant renommage) : indication du champ de renommage. */
  axisAutoLabels?: readonly string[]
  inclineLabels: boolean
  repere: { value: number; label?: string; axis: FigureRepereAxis } | null
  nameSource: FigureBarNameSource
  /** Source de la couleur : par territoire/indicateur, ou null quand une variable de Couleur pilote la couleur (#1539). */
  colourSource?: FigureBarNameSource | null
  /** Marqueurs de points affichés (#1471) : `display.points`, défaut faux. */
  points: boolean
  /** La part commune des noms, portée par le titre de la Figure. */
  sharedName: string
  unit: string | null
  /** Domaine dessiné de l'axe des valeurs (naturel borné par l'Étendue #1612). */
  minimum: number
  maximum: number
  /** Points hors de l'Étendue dessinée, par côté (#1612) ; absent = aucun. */
  horsEtendue?: { bas: number; haut: number }
  /** L'Étendue écrite ne laisse aucun domaine dessiné (#1612 retour) ; absent = appliquée ou aucune. */
  etendueIgnoree?: boolean
  ticks: number[]
  /** Présentation résolue de l'axe des valeurs (#1611) : graduations, étiquettes, format. */
  valueAxisPresentation?: FigureAxisPresentationResolue
  /** Présentation résolue de l'axe des catégories (#1611) : étiquettes, inclinaison. */
  categoryAxisPresentation?: FigureAxisPresentationResolue
  /** Les séries dans l'ordre ÉCRIT (la Courbe ne trie pas). */
  series: FigureCourbeSerieModel[]
  legend: FigureCourbeLegendEntry[]
  emptyText: string | null
  toutesIndisponibles: boolean
}
