/**
 * Le modèle de la dimension « Textes » du dialogue « Présentation de la
 * figure » (#1608) : les lignes offertes pour une marque, la présence des
 * nœuds de texte du document (la présence est la vérité, #1607), les drapeaux
 * de dessin restants et le compte affiché dans la cellule de dimension.
 *
 * Module pur (aucun Vue ni Tiptap) : le dialogue et ses tests lisent la même
 * source que les opérations documentaires.
 */
import {
  NOM_NOEUD_GROUPES_NOM_FIGURE,
  ORDRE_NOEUDS_CONTENU_FIGURE,
  type NoeudContenuFigure,
} from '@/cahier/document'
import type { FigureDisplay, FigureMark } from './types'

/** Les lignes de texte du dialogue ; chaque clé gouverne la présence d'un nœud. */
export type CleLigneTextes = 'title' | 'subtitle' | 'axisX' | 'axisY' | 'groupNames' | 'legend' | 'sources'
/** Les drapeaux de dessin restants : ils restent des drapeaux de spec. */
export type CleLigneCanvas = 'points' | 'names'
export type CleLignePresentation = CleLigneTextes | CleLigneCanvas | 'nue'

export const ELEMENT_PAR_CLE_TEXTE: Readonly<Record<CleLigneTextes, NoeudContenuFigure>> = {
  title: 'figureTitle',
  subtitle: 'figureSubtitle',
  axisX: 'figureAxisX',
  axisY: 'figureAxisY',
  groupNames: NOM_NOEUD_GROUPES_NOM_FIGURE,
  legend: 'figureLegend',
  sources: 'figureSource',
}

/**
 * Les éléments de texte applicables à la marque, dans l'ordre canonique du
 * contenu de Figure. L'Anneau n'a pas d'axes ; il porte en revanche le
 * conteneur des noms de groupe.
 */
export function clesTextesPourMarque(marque: FigureMark): CleLigneTextes[] {
  if (marque === 'arc') return ['title', 'subtitle', 'groupNames', 'legend', 'sources']
  return ['title', 'subtitle', 'axisX', 'axisY', 'legend', 'sources']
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
