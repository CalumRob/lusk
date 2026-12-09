/**
 * L'unique source des textes par défaut d'une Figure : le modèle rendu, les
 * enregistrements de source et l'état de lecture. Aucun Vue, aucun Tiptap,
 * aucune I/O — l'éditeur et le rendu appellent la même fonction pure (#1325).
 */

import type { CohortSource } from '@/atelier/types'
import {
  FIGURE_BARRES_NON_DISPONIBLE_LABEL, FIGURE_SANS_SOURCE_TEXT, FIGURE_SOURCES_CHARGEMENT_TEXT, SOURCES_LABEL,
} from '../content'
import type { FigureBarLegendEntry } from './barres/types'
import type { FigureModel } from './grammar'

/** Les rôles éditables, dans l'ordre des nœuds du document. */
export const RÔLES_TEXTE_FIGURE = ['title', 'subtitle', 'x', 'y', 'legend', 'source'] as const
export type RôleTexteFigure = (typeof RÔLES_TEXTE_FIGURE)[number]

export type NomNoeudTexteFigure =
  | 'figureTitle' | 'figureSubtitle' | 'figureAxisX'
  | 'figureAxisY' | 'figureLegend' | 'figureSource'

export const RÔLE_PAR_NOEUD: Record<NomNoeudTexteFigure, RôleTexteFigure> = {
  figureTitle: 'title',
  figureSubtitle: 'subtitle',
  figureAxisX: 'x',
  figureAxisY: 'y',
  figureLegend: 'legend',
  figureSource: 'source',
}

export type TextesParDefautDeFigure = Record<NomNoeudTexteFigure, string>

export interface EtatTextesFigure {
  loading: boolean
  /** Vrai quand l'auteur a déjà écrit ce rôle : aucun défaut ne le remplace. */
  ecrit?: Partial<Record<RôleTexteFigure, boolean>>
}

/**
 * La légende d'une Figure de Barres est son texte de légende, éditable comme
 * les cinq autres : ses entrées, dans l'ordre du modèle. Les teintes
 * correspondantes sont portées par `puces` (CSS), jamais redessinées.
 */
function texteLegendeBarres(entrees: readonly FigureBarLegendEntry[]): string {
  return entrees
    .map((entree) => (entree.missing ? `${entree.label} (${FIGURE_BARRES_NON_DISPONIBLE_LABEL})` : entree.label))
    .join(' · ')
}

function texteSources(sources: readonly CohortSource[]): string {
  return sources
    .map((source) => [source.name, source.version ?? source.vintageId].filter(Boolean).join(' '))
    .join(' · ')
}

function texteSourcesAvecLabel(sources: readonly CohortSource[], etat: EtatTextesFigure): string {
  const contenu = sources.length ? texteSources(sources)
    : etat.loading ? FIGURE_SOURCES_CHARGEMENT_TEXT
      : FIGURE_SANS_SOURCE_TEXT
  return `${SOURCES_LABEL} : ${contenu}`
}

/** Les défauts d'un texte encore vierge, identiques dans Modifier et Aperçu. */
export function textesParDefautDeFigure(
  modele: FigureModel | null,
  sources: readonly CohortSource[],
  etat: EtatTextesFigure,
): TextesParDefautDeFigure {
  const ecrit = etat.ecrit ?? {}
  const source = ecrit.source ? ''
    : texteSourcesAvecLabel(sources, etat)
  return {
    figureTitle: ecrit.title ? '' : (modele?.title ?? ''),
    figureSubtitle: ecrit.subtitle ? '' : (modele?.subtitle ?? ''),
    figureAxisX: ecrit.x ? '' : (modele?.axes?.x?.title ?? ''),
    figureAxisY: ecrit.y ? '' : (modele?.axes?.y?.title ?? ''),
    // Une échelle numérique a pour titre le texte de légende de la Figure
    // lui-même (#1336) : son défaut est l'intitulé de la variable de Couleur,
    // unité comprise. Le texte reste éditable comme les cinq autres.
    // Une Figure de Barres : le texte de légende liste ses entrées (#1369).
    figureLegend: ecrit.legend ? ''
      : modele?.bars ? texteLegendeBarres(modele.bars.legend)
        : modele?.colourLegend ? modele.colourLegend.title
          : (modele?.legend?.entries?.[0]?.label ?? ''),
    figureSource: source,
  }
}
