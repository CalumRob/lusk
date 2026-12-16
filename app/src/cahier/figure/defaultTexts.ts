/**
 * L'unique source des textes par defaut d'une Figure : le modele rendu, les
 * enregistrements de source et l'etat de lecture. Aucun Vue, aucun Tiptap,
 * aucune I/O - l'editeur et le rendu appellent la meme fonction pure (#1325).
 */

import type { CohortSource } from '@/atelier/types'
import {
  FIGURE_SANS_SOURCE_TEXT, FIGURE_SOURCES_CHARGEMENT_TEXT, SOURCES_LABEL,
} from '../content'
import { compositionMarqueOuNuage } from './core/registreCompositions'
import type { FigureModel } from './core/types'
import { sourcesLigne } from './sources'

/** Les roles editables, dans l'ordre des nouds du document. */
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
  /** Vrai quand l'auteur a deja ecrit ce role : aucun defaut ne le remplace. */
  ecrit?: Partial<Record<RôleTexteFigure, boolean>>
}

function texteSources(sources: readonly CohortSource[]): string {
  return sourcesLigne(sources)
}

function texteSourcesAvecLabel(sources: readonly CohortSource[], etat: EtatTextesFigure): string {
  const contenu = sources.length ? texteSources(sources)
    : etat.loading ? FIGURE_SOURCES_CHARGEMENT_TEXT
      : FIGURE_SANS_SOURCE_TEXT
  return `${SOURCES_LABEL} : ${contenu}`
}

/** Les defauts d'un texte encore vierge, identiques dans Modifier et Apercu. */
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
    figureLegend: ecrit.legend ? ''
      : (modele ? (compositionMarqueOuNuage(modele.mark).texteLegendeDefaut(modele) ?? '') : ''),
    figureSource: source,
  }
}
