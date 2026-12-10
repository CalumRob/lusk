/**
 * Les types de la Figure de Barres (#1369) : sa part dans la spec du document
 * et le modèle rendu.
 *
 * Une barre est une Cellule ou une pile de Cellules ; chaque Cellule se lit au
 * territoire qu'elle déclare. Le rattachement territorial est une union fermée,
 * extensible par un troisième cas (« Groupe comparé », ADR-0053) sans toucher
 * au reste.
 */

import type { FigureCell, FigureLevel } from '../types'

/**
 * Le rattachement territorial d'un segment de barre : le territoire du Cahier
 * (défaut, il la suit) ou un territoire fixé par l'auteur.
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
  /**
   * L'identité stable de la barre (#1369, retour du propriétaire) : la sélection,
   * l'édition et le glisser la nomment par cet id, jamais par sa place dessinée
   * (le tri peut la déplacer). Absent dans les anciens documents : dérivé.
   */
  id?: string
  segments: FigureBarSegment[]
}

/** L'id d'une barre de la spec : le sien, sinon sa place écrite (anciens documents). */
export function idBarre(barre: FigureBar, index: number): string {
  return barre.id?.trim() ? barre.id : `barre-${index}`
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
  /**
   * Les libellés de légende écrits par l'auteur, par clé de légende (#1369 r7) :
   * absent tant qu'une entrée n'a pas été éditée — elle reste alors en « auto ».
   */
  legendLabels?: Record<string, string>
  /**
   * Les noms écrits par l'auteur, par id de barre (#1369) : absent tant qu'une
   * barre n'a pas été nommée à la main — elle reste alors en « auto ».
   */
  labels?: Record<string, string>
  /** Étiquettes des catégories inclinées à 45° (Colonnes seulement). */
  inclineLabels?: boolean
  repere?: FigureRepere
}

/** L'identité d'un territoire dans le modèle rendu. */
export interface FigureBarTerritory {
  id: string
  type: string
  nom: string
}

/** Un segment rendu : sa valeur publiée, ou sa raison d'absence. */
export interface FigureBarSegmentModel {
  key: string
  cellLabel: string
  value: number | null
  reason: string | null
  unit: string | null
  fill: string
  /** Part du total de la barre (0–1), pour dessiner la pile. */
  fraction: number
}

/** Une barre rendue : garde sa place même sans valeur. */
export interface FigureBarModel {
  /** L'identité stable de la barre (celle de la spec, dérivée sinon) : jamais sa place dessinée. */
  id: string
  key: string
  name: string
  /** Le nom automatique (avant surcharge par l'auteur) : le « reset » y revient. */
  defaultName?: string
  /** Vrai quand l'auteur a écrit le nom de cette barre. */
  customLabel?: boolean
  territory: FigureBarTerritory | null
  segments: FigureBarSegmentModel[]
  /** Somme des segments disponibles ; null quand rien ne l'est. */
  total: number | null
  missing: boolean
  /** L'index écrit par l'auteur : le tri ne perd jamais la barre d'origine. */
  sourceIndex: number
}

export interface FigureBarLegendEntry {
  key: string
  label: string
  color: string
  missing: boolean
  /** Vrai quand l'auteur a écrit le libellé de cette entrée. */
  customLabel?: boolean
}

/** Le modèle rendu d'une Figure de Barres. */
export interface FigureBarsModel {
  orientation: FigureBarOrientation
  sort: FigureBarSort
  percentScale: boolean
  inclineLabels: boolean
  repere: { value: number; label: string } | null
  nameSource: FigureBarNameSource
  colourSource: FigureBarNameSource
  /** La part commune des noms, portée par le titre de l'axe des catégories. */
  sharedName: string
  unit: string | null
  minimum: number
  maximum: number
  ticks: number[]
  bars: FigureBarModel[]
  legend: FigureBarLegendEntry[]
  emptyText: string | null
  toutesIndisponibles: boolean
}
