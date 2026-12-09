/**
 * La grammaire d'une Figure de Cahier (ADR-0051 §6, #1272).
 *
 * Rows × mark × encodings, en données pures : aucun Vue, aucune I/O, aucun
 * libellé. Une Figure nomme ses Cellules par l'identité producteur (ressource
 * + toutes ses coordonnées déclarées), jamais par un texte. Les valeurs, unités
 * et intitulés viennent de la découverte producteur ; ce module ne possède que
 * la forme.
 */

import type { TerritoireType } from '@/payload/types'
import { TYPES_TERRITOIRE } from '@/payload/types'

/** Le niveau des territoires d'une Figure : les lignes de cette tranche. */
export type FigureLevel = TerritoireType

/** Les niveaux d'une Figure sont les niveaux territoriaux, un seul owner. */
export const FIGURE_LEVELS = TYPES_TERRITOIRE

/** L'ensemble fermé des marques (CONTEXT.md « Figure »). */
export const FIGURE_MARKS = [
  'point', 'bar', 'line', 'area', 'arc', 'cell', 'number', 'map',
] as const
export type FigureMark = (typeof FIGURE_MARKS)[number]

export const FIGURE_ENCODINGS = ['x', 'y', 'size', 'colour'] as const
export type FigureEncoding = (typeof FIGURE_ENCODINGS)[number]

/** Une Cellule publiée : identité producteur + toutes ses coordonnées. */
export interface FigureCell {
  resource: string
  coordinates: Record<string, string>
}

/** Les lignes d'une Figure : une cohorte de niveau. */
export type FigureRows = { kind: 'level'; level: FigureLevel }

/** L'alignement d'un texte de Figure : à gauche ou au centre. */
export const FIGURE_ALIGNMENTS = ['gauche', 'centre'] as const
export type FigureAlignment = (typeof FIGURE_ALIGNMENTS)[number]

/** L'alignement appliqué quand l'auteur n'en a pas choisi. */
export const FIGURE_ALIGNEMENT_DEFAUT: FigureAlignment = FIGURE_ALIGNMENTS[0]

/** Les éléments partagés : présents par défaut, chacun retirable par l'auteur. */
export interface FigureDisplay {
  title: boolean
  /** Facultatif : les Figures enregistrées avant #1306 n'en portent pas. */
  subtitle?: boolean
  axisTitles: boolean
  legend: boolean
  sources: boolean
}

/** Les textes de l'auteur ; absents, l'élément est généré depuis ses variables. */
export interface FigureTexts {
  title?: string
  /** Un sous-titre écrit reste caché tant que `display.subtitle` n'est pas vrai. */
  subtitle?: string
  x?: string
  y?: string
  /** Le libellé de l'entrée de légende ; absent, il vient du niveau. */
  legend?: string
  /** Libellé de sources écrit par l'auteur ; absent, le texte dérivé est montré. */
  source?: string
}

/** Échelle de couleur numérique pour l'encodage Couleur (#1336). */
export const FIGURE_COLOUR_SCALE_KINDS = ['sequentielle', 'divergente'] as const
export type FigureColourScaleKind = (typeof FIGURE_COLOUR_SCALE_KINDS)[number]

export const FIGURE_COLOUR_SCALE_MODES = ['classes', 'continu'] as const
export type FigureColourScaleMode = (typeof FIGURE_COLOUR_SCALE_MODES)[number]

/** Les classes offertes : un choix fermé, jamais un nombre libre. */
export const FIGURE_COLOUR_SCALE_CLASSES = [4, 5, 6] as const
export type FigureColourScaleClasses = (typeof FIGURE_COLOUR_SCALE_CLASSES)[number]

export const FIGURE_COLOUR_SCALE_CENTRE_KINDS = ['milieu', 'zero', 'value'] as const
export type FigureColourScaleCenter =
  | { kind: 'milieu' }
  | { kind: 'zero' }
  | { kind: 'value'; value: number }

export interface FigureColourScale {
  /** Identifiant d'un préréglage du module des échelles, ou « personnalise ». */
  preset: string
  mode: FigureColourScaleMode
  /** Nombre de classes (bornes inclusives) ; utilisé en mode classes. */
  classes: FigureColourScaleClasses
  /** 2 couleurs (séquentielle) ou 3 (divergente) pour le préréglage « personnalise ». */
  colors?: string[]
  /** Centre d'une divergente ; absent = milieu de l'étendue montrée. */
  center?: FigureColourScaleCenter
}

/** Couleurs choisies par l'auteur ; absentes, les couleurs par défaut s'appliquent. */
export interface FigureColours {
  /** Couleur du repère (série unique). */
  mark?: string
  /** Couleurs par catégorie (clé = libellé/valeur de catégorie). */
  categories?: Record<string, string>
  /** Échelle numérique quand Couleur porte une valeur numérique. */
  scale?: FigureColourScale
}

/** Les alignements choisis par l'auteur ; absents, tout est à gauche. */
export interface FigureAlignments {
  title?: FigureAlignment
  subtitle?: FigureAlignment
}

/* ------------------------------------------------------- Barres (#1369) */

/**
 * Le rattachement territorial d'un segment de barre. Une union fermée,
 * extensible : « Groupe comparé » (ADR-0053) s'y ajoutera comme un troisième
 * cas, jamais comme une exception ailleurs.
 */
export type FigureTerritoryBinding =
  | { kind: 'cahier' }
  | { kind: 'fixed'; type: FigureLevel; id: string }

export const FIGURE_BAR_ORIENTATIONS = ['colonnes', 'lignes'] as const
export type FigureBarOrientation = (typeof FIGURE_BAR_ORIENTATIONS)[number]

export const FIGURE_BAR_SORTS = ['manuel', 'descendant', 'ascendant'] as const
export type FigureBarSort = (typeof FIGURE_BAR_SORTS)[number]

/** Ce qui donne aux barres leur nom et leur couleur (essai #1369). */
export const FIGURE_BAR_NAME_SOURCES = ['cellule', 'territoire'] as const
export type FigureBarNameSource = (typeof FIGURE_BAR_NAME_SOURCES)[number]

/** Un segment : une Cellule et le territoire où elle se lit. */
export interface FigureBarSegment {
  cell: FigureCell
  territory: FigureTerritoryBinding
}

/** Une barre : une Cellule, ou une pile de segments. */
export interface FigureBar {
  segments: FigureBarSegment[]
}

/** Le repère : une valeur saisie par l'auteur, en pointillés, un court libellé. */
export interface FigureRepere {
  value: number
  label?: string
}

/** La part Barres d'une Figure : les barres et les options qui les décrivent. */
export interface FigureBarsSpec {
  bars: FigureBar[]
  orientation: FigureBarOrientation
  sort: FigureBarSort
  /** Échelle fixée 0–100 %, offerte seulement pour une unité « % ». */
  percentScale: boolean
  nameSource: FigureBarNameSource
  colourSource: FigureBarNameSource
  repere?: FigureRepere
}

/** Une Figure de Cahier : le nom qui la distingue de la Figure legacy de l'Atelier. */
export interface CahierFigureSpec {
  /** Le Préréglage de départ, conservé comme donnée : la grammaire ne le lit pas. */
  prereglage: string
  mark: FigureMark
  rows: FigureRows
  encodings: {
    x?: FigureCell
    y?: FigureCell
    size?: FigureCell
    colour?: FigureCell
  }
  display: FigureDisplay
  texts: FigureTexts
  /** Facultatif : les Figures enregistrées avant #1306 n'en portent pas. */
  alignments?: FigureAlignments
  /** Facultatif : couleurs choisies par l'auteur. */
  colours?: FigureColours
  /** La part Barres : présente seulement quand `mark` vaut « bar » (#1369). */
  bars?: FigureBarsSpec
}

/** Toutes les valeurs d'affichage par défaut : seul le sous-titre reste caché. */
export function displayedByDefault(): FigureDisplay {
  return { title: true, subtitle: false, axisTitles: true, legend: true, sources: true }
}
