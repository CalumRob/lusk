/**
 * Les éléments de texte d'une Figure sont des nœuds du document dont la
 * **présence** est la vérité (#1607). Ce module porte les opérations
 * documentaires qui les ajoutent (à leur place ordonnée, avec le défaut
 * automatique que la synchro remplit ensuite) et les retirent (le nœud et son
 * contenu) — une transaction chacune, annulable et rétablissable.
 */
import type { Editor } from '@tiptap/core'
import type { Node as PMNode } from '@tiptap/pm/model'
import { Fragment } from '@tiptap/pm/model'
import { closeHistory } from '@tiptap/pm/history'
import { NodeSelection } from '@tiptap/pm/state'

import {
  NOM_NOEUD_GROUPES_NOM_FIGURE,
  ORDRE_NOEUDS_CONTENU_FIGURE,
  type CahierNode,
} from '@/cahier/document'
import { noeudGroupesNomPourSpec } from '@/cahier/figure/anneau/noms'
import type { CahierFigureSpec } from '@/cahier/figure/types'

import { META_FIGURE_AUTO_SUPPRESS } from './editorSchema'

export type ElementTexteFigure = (typeof ORDRE_NOEUDS_CONTENU_FIGURE)[number]

/** Les clés de la section « Afficher » qui portent sur des nœuds de texte. */
export type CleTexteAfficher = 'title' | 'subtitle' | 'axisTitles' | 'legend' | 'sources'

/** Éléments texte présents dans une Figure (pour les bascules de la boîte). */
export interface ElementsTextePresents {
  title: boolean
  subtitle: boolean
  axisTitles: boolean
  legend: boolean
  sources: boolean
}

/** Les nœuds de texte d'une clé « Afficher » (les titres d'axes en portent deux). */
export const ELEMENTS_PAR_CLE_AFFICHER: Readonly<Record<CleTexteAfficher, readonly ElementTexteFigure[]>> = {
  title: ['figureTitle'],
  subtitle: ['figureSubtitle'],
  axisTitles: ['figureAxisX', 'figureAxisY'],
  legend: ['figureLegend'],
  sources: ['figureSource'],
}

/** Les nœuds texte présents dans le contenu d'une Figure, par type. */
export function typesContenuFigure(node: PMNode): string[] {
  const types: string[] = []
  for (let i = 0; i < node.childCount; i += 1) types.push(node.child(i).type.name)
  return types
}

export function elementsTextePresents(node: PMNode): ElementsTextePresents {
  const types = new Set(typesContenuFigure(node))
  return {
    title: types.has('figureTitle'),
    subtitle: types.has('figureSubtitle'),
    axisTitles: types.has('figureAxisX') || types.has('figureAxisY'),
    legend: types.has('figureLegend'),
    sources: types.has('figureSource'),
  }
}

/**
 * L'offset (dans le contenu de la Figure) où insérer un élément texte pour
 * respecter l'ordre canonique, en sautant les nœuds absents.
 */
export function offsetInsertionElementFigure(node: PMNode, element: ElementTexteFigure): number {
  const ordre = ORDRE_NOEUDS_CONTENU_FIGURE as readonly string[]
  const rang = ordre.indexOf(element)
  let offset = 0
  for (let i = 0; i < node.childCount; i += 1) {
    const child = node.child(i)
    if (ordre.indexOf(child.type.name) > rang) return offset
    offset += child.nodeSize
  }
  return offset
}

/** Le nœud JSON d'un élément texte neuf, `auto: true`. */
function elementNeufJson(
  element: ElementTexteFigure,
  spec: CahierFigureSpec | null | undefined,
): CahierNode {
  if (element === NOM_NOEUD_GROUPES_NOM_FIGURE) {
    const conteneur = spec ? noeudGroupesNomPourSpec(spec) : null
    return conteneur ?? { type: NOM_NOEUD_GROUPES_NOM_FIGURE, content: [] }
  }
  return { type: element, attrs: { auto: true } }
}

/** Ajoute un ou plusieurs éléments texte à la Figure : une transaction, undo rétablit. */
export function ajouterElementsTexteFigure(
  ed: Editor,
  posFigure: number,
  elements: readonly ElementTexteFigure[],
): boolean {
  const figure = ed.state.doc.nodeAt(posFigure)
  if (!figure || figure.type.name !== 'figure' || elements.length === 0) return false
  const spec = (figure.attrs as { spec?: CahierFigureSpec | null }).spec ?? null
  const existants: PMNode[] = []
  for (let i = 0; i < figure.childCount; i += 1) existants.push(figure.child(i))
  const presents = new Set(existants.map((child) => child.type.name))
  const manquants = elements.filter((element) => !presents.has(element))
  if (manquants.length === 0) return false
  // Les nœuds neufs sont créés depuis leur JSON (attributs `auto: true`, noms
  // de groupe pour un Anneau) ; les existants restent tels quels.
  const parType = new Map<string, PMNode>()
  for (const child of existants) parType.set(child.type.name, child)
  for (const element of manquants) {
    const typeNoeud = ed.schema.nodes[element]
    if (!typeNoeud) continue
    parType.set(element, ed.schema.nodeFromJSON(elementNeufJson(element, spec)))
  }
  const ordre = ORDRE_NOEUDS_CONTENU_FIGURE as readonly string[]
  const nouveaux: PMNode[] = []
  for (const type of ordre) {
    const child = parType.get(type)
    if (child) nouveaux.push(child)
  }
  const tr = ed.state.tr.replaceWith(
    posFigure + 1,
    posFigure + 1 + figure.content.size,
    Fragment.fromArray(nouveaux),
  )
  if (!tr.docChanged) return false
  tr.setMeta(META_FIGURE_AUTO_SUPPRESS, true)
  closeHistory(tr)
  tr.setSelection(NodeSelection.create(tr.doc, posFigure))
  ed.view.dispatch(tr)
  return true
}

/** Retire un ou plusieurs éléments texte d'une Figure : une transaction, undo rétablit le contenu. */
export function retirerElementsTexteFigure(
  ed: Editor,
  posFigure: number,
  elements: readonly ElementTexteFigure[],
): boolean {
  const figure = ed.state.doc.nodeAt(posFigure)
  if (!figure || figure.type.name !== 'figure' || elements.length === 0) return false
  const retires = new Set<string>(elements)
  const restants: PMNode[] = []
  let change = false
  for (let i = 0; i < figure.childCount; i += 1) {
    const child = figure.child(i)
    if (retires.has(child.type.name)) { change = true; continue }
    restants.push(child)
  }
  if (!change) return false
  const tr = ed.state.tr.replaceWith(
    posFigure + 1,
    posFigure + 1 + figure.content.size,
    Fragment.fromArray(restants),
  )
  if (!tr.docChanged) return false
  tr.setMeta(META_FIGURE_AUTO_SUPPRESS, true)
  closeHistory(tr)
  tr.setSelection(NodeSelection.create(tr.doc, posFigure))
  ed.view.dispatch(tr)
  return true
}
