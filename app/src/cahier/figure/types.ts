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

/** L'alignement d'un texte de Figure : à gauche ou au centre. */
export type FigureAlignment = 'gauche' | 'centre'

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
  subtitle?: string
  x?: string
  y?: string
  /** Le libellé de l'entrée de légende ; absent, il vient du niveau. */
  legend?: string
}

/** Les alignements choisis par l'auteur ; absents, tout est à gauche. */
export interface FigureAlignments {
  title?: FigureAlignment
  subtitle?: FigureAlignment
}

/** Une Figure de Cahier : le nom qui la distingue de la Figure legacy de l'Atelier. */
export interface CahierFigureSpec {
  /** Le Préréglage de départ, conservé comme donnée : la grammaire ne le lit pas. */
  prereglage: string
  mark: FigureMark
  rows: { kind: 'level'; level: FigureLevel }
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
}

/** Toutes les valeurs d'affichage par défaut : seul le sous-titre reste caché. */
export function displayedByDefault(): FigureDisplay {
  return { title: true, subtitle: false, axisTitles: true, legend: true, sources: true }
}
