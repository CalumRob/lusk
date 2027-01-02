/**
 * La langue unique des éléments de texte d'une Figure (#1607, #1608) :
 * - l'identité de chaque élément (clé de ligne ↔ nœud du document) et son
 *   applicabilité par marque ;
 * - la présence des nœuds de texte du document, qui est la vérité ;
 * - les drapeaux de dessin restants (`points`, `names`), le compte de la
 *   cellule « Textes » et l'état « Figure nue » ;
 * - la lecture de l'ancien `display` de texte (migration).
 *
 * Le dialogue Présentation, la réinitialisation, l'insertion et la conversion
 * lisent tous ces mêmes tables. Module pur (aucun Vue, Tiptap ni I/O).
 */
import { isRecord } from '@/payload/semanticRows'

import {
  NOM_NOEUD_GROUPES_NOM_FIGURE,
  ORDRE_NOEUDS_CONTENU_FIGURE,
  type NoeudContenuFigure,
} from '@/cahier/document'
import type { FigureDisplay, FigureMark } from './types'

export type ElementTexteFigure = NoeudContenuFigure

/** Les clés des lignes de texte du dialogue (une ligne = la présence d'un nœud). */
export type CleLigneTextes = 'title' | 'subtitle' | 'axisX' | 'axisY' | 'groupNames' | 'legend' | 'sources'
/** Les drapeaux de dessin restants : ils restent des drapeaux de spec. */
export type CleLigneCanvas = 'points' | 'names'
export type CleLignePresentation = CleLigneTextes | CleLigneCanvas | 'nue'

/** La seule table clé ↔ nœud de texte d'une Figure. */
export const ELEMENT_PAR_CLE_TEXTE: Readonly<Record<CleLigneTextes, NoeudContenuFigure>> = {
  title: 'figureTitle',
  subtitle: 'figureSubtitle',
  axisX: 'figureAxisX',
  axisY: 'figureAxisY',
  groupNames: NOM_NOEUD_GROUPES_NOM_FIGURE,
  legend: 'figureLegend',
  sources: 'figureSource',
}

/** Les clés de texte communes à toutes les marques, dans l'ordre canonique. */
const CLES_TEXTES_COMMUNES = ['title', 'subtitle', 'axisX', 'axisY', 'legend', 'sources'] as const

/**
 * Les lignes de texte applicables à la marque, dans l'ordre canonique du
 * contenu de Figure. Toutes les marques portent les six textes communs ;
 * l'Anneau porte en plus le conteneur des noms de groupe.
 */
export function clesTextesPourMarque(marque: FigureMark): CleLigneTextes[] {
  return marque === 'arc'
    ? ['title', 'subtitle', 'axisX', 'axisY', 'groupNames', 'legend', 'sources']
    : [...CLES_TEXTES_COMMUNES]
}

/** Les drapeaux de dessin offerts dans la liste pour la marque. */
export function clesCanvasPourMarque(marque: FigureMark): CleLigneCanvas[] {
  if (marque === 'line') return ['points']
  if (marque === 'bar') return ['names']
  return []
}

/** Les nœuds de texte applicables à la marque, dans l'ordre canonique. */
export function elementsTextePourMarque(marque: FigureMark): NoeudContenuFigure[] {
  return clesTextesPourMarque(marque).map((cle) => ELEMENT_PAR_CLE_TEXTE[cle])
}

/** Tous les nœuds de texte qu'une Figure peut porter (retrait global de « Nue »). */
export function tousElementsTexteFigure(): readonly NoeudContenuFigure[] {
  return ORDRE_NOEUDS_CONTENU_FIGURE
}

/**
 * La présence de la légende (`figureLegend`) — UNE loi pour la page
 * (`FigureNodeView`), le lecteur (`DocumentRenderer`) et la toile des
 * panneaux : les types présents tranchent ; `undefined`/`null` = tous
 * présents (montages isolés des panneaux).
 */
export function legendeFigurePresente(
  typesPresents: ReadonlySet<string> | readonly string[] | undefined | null,
): boolean {
  if (typesPresents === undefined || typesPresents === null) return true
  const ensemble = typesPresents instanceof Set ? typesPresents : new Set(typesPresents)
  return ensemble.has(ELEMENT_PAR_CLE_TEXTE.legend)
}

/** L'état d'un drapeau de dessin (Points absent = masqués ; Noms des barres absent = affichés). */
export function canvasActif(cle: CleLigneCanvas, display: FigureDisplay | null | undefined): boolean {
  if (cle === 'points') return display?.points === true
  return display?.names !== false
}

/** Vrai quand aucun élément de texte applicable à la marque n'est présent. */
export function estFigureNue(marque: FigureMark, typesPresents: ReadonlySet<string>): boolean {
  return elementsTextePourMarque(marque).every((element) => !typesPresents.has(element))
}

/** Le compte de la cellule de dimension : textes présents + drapeaux de dessin vérifiés. */
export function compterTextesAffiches(
  marque: FigureMark,
  typesPresents: ReadonlySet<string>,
  display: FigureDisplay | null | undefined,
): { actifs: number; total: number } {
  const clesTexte = clesTextesPourMarque(marque)
  const clesCanvas = clesCanvasPourMarque(marque)
  const actifsTexte = clesTexte.filter((cle) => typesPresents.has(ELEMENT_PAR_CLE_TEXTE[cle])).length
  const actifsCanvas = clesCanvas.filter((cle) => canvasActif(cle, display)).length
  return { actifs: actifsTexte + actifsCanvas, total: clesTexte.length + clesCanvas.length }
}

/** Les types des enfants d'un nœud Figure JSON (le document est la vérité de présence). */
export function typesEnfantsFigure(figureNode: { content?: readonly unknown[] } | null | undefined): string[] {
  const content = Array.isArray(figureNode?.content) ? figureNode.content : []
  const types: string[] = []
  for (const enfant of content) {
    if (!enfant || typeof enfant !== 'object') continue
    const type = (enfant as { type?: unknown }).type
    if (typeof type === 'string' && type.length > 0) types.push(type)
  }
  return types
}

/* ------------------------------------------- Migration de l'ancien « Afficher » */

const CLES_TEXTE_AFFICHER = ['title', 'subtitle', 'axisTitles', 'legend', 'sources'] as const
type CleTexteAfficher = (typeof CLES_TEXTE_AFFICHER)[number]

/** Les nœuds d'une ancienne clé « Afficher » (les titres d'axes en portent deux). */
const ELEMENTS_PAR_CLE_AFFICHER: Readonly<Record<CleTexteAfficher, readonly ElementTexteFigure[]>> = {
  title: [ELEMENT_PAR_CLE_TEXTE.title],
  subtitle: [ELEMENT_PAR_CLE_TEXTE.subtitle],
  axisTitles: [ELEMENT_PAR_CLE_TEXTE.axisX, ELEMENT_PAR_CLE_TEXTE.axisY],
  legend: [ELEMENT_PAR_CLE_TEXTE.legend],
  sources: [ELEMENT_PAR_CLE_TEXTE.sources],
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
