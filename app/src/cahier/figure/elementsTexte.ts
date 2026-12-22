/**
 * La langue unique des éléments de texte d'une Figure (#1607) : les clés de
 * la section « Afficher », les nœuds de document qu'elles gouvernent, l'état
 * par défaut de la boîte et la lecture de l'ancien `display` de texte.
 *
 * Module pur (aucun Vue, Tiptap ni I/O) : l'éditeur, la conversion, le rendu
 * et la boîte à outils lisent tous ces mêmes tables.
 */
import { isRecord } from '@/payload/semanticRows'

import type { NoeudContenuFigure } from '@/cahier/document'

export type ElementTexteFigure = NoeudContenuFigure

export const CLES_TEXTE_AFFICHER = ['title', 'subtitle', 'axisTitles', 'legend', 'sources'] as const
export type CleTexteAfficher = (typeof CLES_TEXTE_AFFICHER)[number]

/** Les nœuds de texte d'une clé « Afficher » (les titres d'axes en portent deux). */
export const ELEMENTS_PAR_CLE_AFFICHER: Readonly<Record<CleTexteAfficher, readonly ElementTexteFigure[]>> = {
  title: ['figureTitle'],
  subtitle: ['figureSubtitle'],
  axisTitles: ['figureAxisX', 'figureAxisY'],
  legend: ['figureLegend'],
  sources: ['figureSource'],
}

/** Éléments texte présents dans une Figure (pour les bascules de la boîte). */
export interface ElementsTextePresents {
  title: boolean
  subtitle: boolean
  axisTitles: boolean
  legend: boolean
  sources: boolean
}

/** Tous les éléments texte présents : l'état d'une Figure complète par défaut. */
export const FIGURE_ELEMENTS_DEFAUT: ElementsTextePresents = {
  title: true,
  subtitle: true,
  axisTitles: true,
  legend: true,
  sources: true,
}

/** L'état des éléments texte d'une Figure à partir des types de ses nœuds. */
export function elementsTextePresentsDepuisTypes(types: Iterable<string>): ElementsTextePresents {
  const presents = new Set(types)
  const etat = {} as ElementsTextePresents
  for (const cle of CLES_TEXTE_AFFICHER) {
    etat[cle] = ELEMENTS_PAR_CLE_AFFICHER[cle].some((element) => presents.has(element))
  }
  return etat
}

export interface DisplayTexteLegacy {
  /** Vrai si l'ancien `display` portait au moins un drapeau de texte. */
  modifie: boolean
  /** Le `display` nettoyé : seuls les drapeaux de dessin (points, names) restent. */
  display: Record<string, unknown>
  /** Les nœuds dont l'ancien drapeau valait faux : présence = vérité, ils disparaissent. */
  retires: Set<string>
}

/**
 * Lit l'ancien `display` de texte d'une spec (avant #1607) avec la même table
 * que les clés « Afficher » : un drapeau faux retire le nœud correspondant.
 */
export function migrerDisplayTexte(display: unknown): DisplayTexteLegacy {
  const retires = new Set<string>()
  if (!isRecord(display)) return { modifie: false, display: {}, retires }
  let modifie = false
  for (const cle of CLES_TEXTE_AFFICHER) {
    if (!(cle in display)) continue
    modifie = true
    if (display[cle] === false) {
      for (const element of ELEMENTS_PAR_CLE_AFFICHER[cle]) retires.add(element)
    }
  }
  if (!modifie) return { modifie: false, display: { ...display }, retires }
  const displayNettoye: Record<string, unknown> = {}
  for (const cle of ['points', 'names'] as const) {
    if (display[cle] !== undefined) displayNettoye[cle] = display[cle]
  }
  return { modifie: true, display: displayNettoye, retires }
}
