/**
 * Tiptap extensions for the Cahier document (ADR-0052). This module imports
 * Tiptap/ProseMirror and must ONLY be loaded by the Modifier editor (never the
 * Aperçu renderer). The allowed schema is defined by `@/cahier/document`.
 */
import { Extension, Mark, Node, mergeAttributes } from '@tiptap/core'
import type { Extensions } from '@tiptap/core'
import { VueNodeViewRenderer } from '@tiptap/vue-3'
import StarterKit from '@tiptap/starter-kit'
import Underline from '@tiptap/extension-underline'
import { Document as TiptapDocument } from '@tiptap/extension-document'
import { Table } from '@tiptap/extension-table'
import { TableRow } from '@tiptap/extension-table-row'
import { TableCell } from '@tiptap/extension-table-cell'
import { TableHeader } from '@tiptap/extension-table-header'
import { TableMap, addColumn, addRow } from 'prosemirror-tables'
import { Plugin, PluginKey } from '@tiptap/pm/state'
import { isHistoryTransaction } from '@tiptap/pm/history'
import type { EditorState, Transaction } from '@tiptap/pm/state'

import {
  ALIGNEMENT_FIGURE_DEFAUT, ALIGNEMENTS_FIGURE, ALIGNEMENTS_IMAGE, ALIGNEMENTS_TEXTE,
  ALIGNEMENTS_VERTICAUX_CELLULE, BRANCHE_EXPRESSION_LONGUEUR_MAX, BRANCHE_NOM_LONGUEUR_MAX, choixPeutVivreIci, HAUTEUR_FIGURE_DEFAUT, HAUTEURS_FIGURE,
  INTERLIGNES, LARGEUR_FIGURE_DEFAUT, LARGEURS_FIGURE,
  DEFAUTS_CELLULE,
  NIVEAUX_TITRE as NIVEAUX_TITRE_DOC,
  NOM_NOEUD_BRANCHE, NOM_NOEUD_CHOIX,
  NOMS_NOEUDS_TEXTE_FIGURE,
  NOM_NOEUD_GROUPES_NOM_FIGURE,
  NOM_NOEUD_NOM_GROUPE_FIGURE,
  ORDRE_NOEUDS_CONTENU_FIGURE,
  PADDINGS_CELLULE,
  BORDURE_CELLULE_MAX, BORDURE_CELLULE_MIN, CLE_LEGENDE_LONGUEUR_MAX, GROUPE_ID_LONGUEUR_MAX,
  figureSpecInvalidPath, paddingCelluleDepuisStyle,
  styleDeCellule,
} from '@/cahier/document'

import { isRecord } from '@/payload/semanticRows'
import { entreeListeInvalidePath } from '@/cahier/regles/validation'
import { indiceLettre, type ListeConditionsCahier } from '@/cahier/conditions/listeCahier'
import type { Node as PMNode } from '@tiptap/pm/model'

import FigureNodeView from './FigureNodeView.vue'
import ChoixNodeView from './ChoixNodeView.vue'
import FigureLegendEntryNodeView from './FigureLegendEntryNodeView.vue'
import { figureSelectionTactilePlugin } from './figureSelection'


const NIVEAUX_TITRE = NIVEAUX_TITRE_DOC


type PaddingCell = (typeof PADDINGS_CELLULE)[number]
type VAlignCell = (typeof ALIGNEMENTS_VERTICAUX_CELLULE)[number]


const CELL_ATTRS = {
  background: { default: DEFAUTS_CELLULE.background as string | null },
  borderTop: { default: DEFAUTS_CELLULE.borderTop },
  borderRight: { default: DEFAUTS_CELLULE.borderRight },
  borderBottom: { default: DEFAUTS_CELLULE.borderBottom },
  borderLeft: { default: DEFAUTS_CELLULE.borderLeft },
  borderColor: { default: DEFAUTS_CELLULE.borderColor as string | null },
  // Vocabulaires fermés de la validation du document : tout parsing hors
  // ensemble retombe sur le défaut plutôt que de produire un document que
  // documentInvalidPath rejettera à la sauvegarde (#1646 revue 6).
  borderWidth: {
    default: DEFAUTS_CELLULE.borderWidth,
    parseHTML: (el: HTMLElement) => {
      const brut = el.style.borderTopWidth
      if (!brut) return null
      const n = Number.parseFloat(brut)
      return Number.isFinite(n) ? Math.min(BORDURE_CELLULE_MAX, Math.max(BORDURE_CELLULE_MIN, n)) : BORDURE_CELLULE_MIN
    },
  },
  padding: {
    default: DEFAUTS_CELLULE.padding as PaddingCell,
    parseHTML: (el: HTMLElement) => {
      const v = el.style.padding.trim()
      return v ? paddingCelluleDepuisStyle(v) : null
    },
  },
  verticalAlign: {
    default: DEFAUTS_CELLULE.verticalAlign as VAlignCell,
    parseHTML: (el: HTMLElement) => {
      const v = el.style.verticalAlign
      if (!v) return null
      return (ALIGNEMENTS_VERTICAUX_CELLULE as readonly string[]).includes(v) ? v : DEFAUTS_CELLULE.verticalAlign
    },
  },
  colspan: {
    default: 1,
    parseHTML: (el: HTMLElement) => {
      const brut = el.getAttribute('colspan')
      if (brut === null) return null
      const n = Number.parseInt(brut, 10)
      return Number.isInteger(n) && n >= 1 ? n : 1
    },
  },
  rowspan: {
    default: 1,
    parseHTML: (el: HTMLElement) => {
      const brut = el.getAttribute('rowspan')
      if (brut === null) return null
      const n = Number.parseInt(brut, 10)
      return Number.isInteger(n) && n >= 1 ? n : 1
    },
  },
}

function renderCell(tag: 'td' | 'th') {
  return ({ HTMLAttributes }: { HTMLAttributes: Record<string, unknown> }): [string, Record<string, unknown>, number] => {
    const style = styleDeCellule(HTMLAttributes)
    return [tag, { ...HTMLAttributes, style }, 0] as [string, Record<string, unknown>, number]
  }
}

function withoutAlign(parent: Record<string, unknown> | undefined): Record<string, unknown> {
  const { align: _align, ...rest } = (parent ?? {}) as Record<string, unknown>
  return rest
}

const TableCellExt = TableCell.extend({ addAttributes() { return { ...withoutAlign(this.parent?.()), ...CELL_ATTRS } }, renderHTML: renderCell('td') })
const TableHeaderExt = TableHeader.extend({ addAttributes() { return { ...withoutAlign(this.parent?.()), ...CELL_ATTRS } }, renderHTML: renderCell('th') })

const TextStyleMark = Mark.create({
  name: 'textStyle',
  addAttributes() {
    return {
      color: { default: null, parseHTML: (el: HTMLElement) => el.style.color || null, renderHTML: (attrs: Record<string, unknown>) => attrs.color ? { style: `color: ${String(attrs.color)}` } : {} },
      fontSize: { default: null, parseHTML: (el: HTMLElement) => el.style.fontSize || null, renderHTML: (attrs: Record<string, unknown>) => attrs.fontSize ? { style: `font-size: ${String(attrs.fontSize)}` } : {} },
      fontFamily: { default: null, parseHTML: (el: HTMLElement) => el.style.fontFamily || null, renderHTML: (attrs: Record<string, unknown>) => attrs.fontFamily ? { style: `font-family: ${String(attrs.fontFamily)}` } : {} },
    }
  },
  parseHTML() { return [{ tag: 'span', getAttrs: (el) => { const s = (el as HTMLElement).style; return (s.color || s.fontSize || s.fontFamily) ? null : false } }] },
  renderHTML({ HTMLAttributes }) { return ['span', mergeAttributes(HTMLAttributes), 0] },
})

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    cahierTextStyle: {
      setTextColor: (color: string | null) => ReturnType
      setFontSize: (fontSize: string | null) => ReturnType
      setFontFamily: (fontFamily: string | null) => ReturnType
      unsetTextStyle: () => ReturnType
    }
    cahierHighlight: {
      setHighlight: (color: string | null) => ReturnType
      unsetHighlight: () => ReturnType
    }
    cahierLineHeight: {
      setLineHeight: (lineHeight: string | null) => ReturnType
    }
    cahierTable: {
      scinderColonnes: () => ReturnType
      scinderLignes: () => ReturnType
    }
  }
}

const HighlightMark = Mark.create({
  name: 'highlight',
  addAttributes() {
    return {
      color: { default: null, parseHTML: (el: HTMLElement) => el.style.backgroundColor || el.dataset.color || null, renderHTML: (attrs: Record<string, unknown>) => attrs.color ? { style: `background-color: ${String(attrs.color)}; color: inherit`, 'data-color': String(attrs.color) } : {} },
    }
  },
  parseHTML() { return [{ tag: 'mark' }] },
  renderHTML({ HTMLAttributes }) { return ['mark', mergeAttributes(HTMLAttributes), 0] },
  addCommands() {
    return {
      setHighlight: (color: string | null) => ({ commands }: { commands: { setMark: (n: string, a: Record<string, unknown>) => boolean; unsetMark: (n: string) => boolean } }) => {
        if (!color) return commands.unsetMark('highlight')
        return commands.setMark('highlight', { color })
      },
      unsetHighlight: () => ({ commands }: { commands: { unsetMark: (n: string) => boolean } }) => commands.unsetMark('highlight'),
    }
  },
})

/**
 * Le titre d'une légende à entrées (Barres, Courbe) : un bloc au-dessus des
 * entrées, dans le même nœud de légende. Marque partagée par le document et
 * les rendus (Modifier, Aperçu), jamais un drapeau par type de figure.
 */
const LegendTitleMark = Mark.create({
  name: 'figureLegendTitle',
  parseHTML() { return [{ tag: 'span[data-figure-legend-title]' }] },
  renderHTML() { return ['span', { class: 'cahier-figure-legend-title', 'data-figure-legend-title': '' }, 0] },
})

/**
 * Le lien ordinaire (#1279) : présent dans le schéma pour traverser
 * l'édition d'une copie publiée sans être perdu, sans aucun moyen de le
 * créer depuis la boîte à outils — le collage externe le retire avant
 * parsing (`pasteSanitize`) et le rendu de lecteur ne l'affiche jamais.
 * Seul `href` est stocké ; la cible et la relation relèvent du rendu publié.
 */
const LinkMark = Mark.create({
  name: 'link',
  addAttributes() {
    return {
      href: {
        default: null,
        parseHTML: (el: HTMLElement) => el.getAttribute('href'),
        renderHTML: (attrs: Record<string, unknown>) => attrs.href ? { href: String(attrs.href) } : {},
      },
    }
  },
  parseHTML() {
    return [{ tag: 'a', getAttrs: (el: HTMLElement) => { const href = el.getAttribute('href'); return href ? { href } : false } }]
  },
  renderHTML({ HTMLAttributes }) { return ['a', mergeAttributes(HTMLAttributes), 0] },
})

const TextStyleCommands = Extension.create({
  name: 'cahierTextStyleCommands',
  addCommands() {
    return {
      setTextColor: (color: string | null) => ({ chain }: { chain: () => any }) => {
        if (!color) return chain().extendMarkRange('textStyle').updateAttributes('textStyle', { color: null }).run()
        return chain().setMark('textStyle', { color }).run()
      },
      setFontSize: (fontSize: string | null) => ({ chain }: { chain: () => any }) => {
        if (!fontSize) return chain().extendMarkRange('textStyle').updateAttributes('textStyle', { fontSize: null }).run()
        return chain().setMark('textStyle', { fontSize }).run()
      },
      setFontFamily: (fontFamily: string | null) => ({ chain }: { chain: () => any }) => {
        if (!fontFamily) return chain().extendMarkRange('textStyle').updateAttributes('textStyle', { fontFamily: null }).run()
        return chain().setMark('textStyle', { fontFamily }).run()
      },
      unsetTextStyle: () => ({ commands }: { commands: { unsetMark: (n: string) => boolean } }) => commands.unsetMark('textStyle'),
    }
  },
})

const TEXT_ALIGN_TYPES = ['heading', 'paragraph', 'figureTitle', 'figureSubtitle', 'figureAxisX', 'figureAxisY', 'figureLegend', 'figureSource']

const TextAlignExt = Extension.create({
  name: 'cahierTextAlign',
  addGlobalAttributes() {
    return [
      {
        types: ['heading', 'paragraph'],
        attributes: {
          textAlign: {
            default: null,
            // Vocabulaire clos du schéma : hors ALIGNEMENTS_TEXTE, l'alignement
            // parsé serait rejeté par documentInvalidPath à la sauvegarde.
            parseHTML: (element: HTMLElement) => {
              const v = element.style.textAlign
              return v && (ALIGNEMENTS_TEXTE as readonly string[]).includes(v) ? v : null
            },
            renderHTML: (attributes: Record<string, unknown>) => {
              const v = attributes.textAlign
              if (!v || !ALIGNEMENTS_TEXTE.includes(String(v) as (typeof ALIGNEMENTS_TEXTE)[number])) return {}
              return { style: `text-align: ${String(v)}` }
            },
          },
        },
      },
      {
        // L'interligne (#1400) : attribut de paragraphe seulement, échelle fermée
        // du schéma ; absent ou `null` = hauteur héritée, rendu inchangé.
        types: ['paragraph'],
        attributes: {
          lineHeight: {
            default: null,
            parseHTML: (element: HTMLElement) => {
              const v = element.style.lineHeight
              return v && (INTERLIGNES as readonly string[]).includes(v) ? v : null
            },
            renderHTML: (attributes: Record<string, unknown>) => {
              const v = attributes.lineHeight
              if (!v || !(INTERLIGNES as readonly string[]).includes(String(v))) return {}
              return { style: `line-height: ${String(v)}` }
            },
          },
        },
      },
    ]
  },
  addCommands() {
    return {
      setTextAlign: (alignment: string) => ({ commands }: { commands: { updateAttributes: (type: string, attrs: Record<string, unknown>) => boolean } }) => {
        if (!ALIGNEMENTS_TEXTE.includes(alignment as (typeof ALIGNEMENTS_TEXTE)[number])) return false
        return TEXT_ALIGN_TYPES.some((type) => commands.updateAttributes(type, { textAlign: alignment }))
      },
      unsetTextAlign: () => ({ commands }: { commands: { updateAttributes: (type: string, attrs: Record<string, unknown>) => boolean } }) => {
        return TEXT_ALIGN_TYPES.some((type) => commands.updateAttributes(type, { textAlign: null }))
      },
      setLineHeight: (lineHeight: string | null) => ({ commands }: { commands: { updateAttributes: (type: string, attrs: Record<string, unknown>) => boolean } }) => {
        if (lineHeight !== null && !(INTERLIGNES as readonly string[]).includes(lineHeight)) return false
        return commands.updateAttributes('paragraph', { lineHeight })
      },
    } as any
  },
})

const ImageNode = Node.create({
  name: 'image',
  group: 'block',
  atom: true,
  draggable: true,
  selectable: true,
  addAttributes() {
    return {
      src: { default: null },
      alt: { default: '' },
      width: {
        default: 'full',
        // Le renderHTML ci-dessous écrit data-largeur, pas width : la relecture
        // fermée vit donc ici (l'injection de Tiptap fusionne les parseHTML
        // d'attributs après le getAttrs de la règle, qui ne peut pas filtrer).
        parseHTML: (el: HTMLElement) => {
          const v = el.getAttribute('data-largeur') ?? el.getAttribute('width')
          return v && (ALIGNEMENTS_IMAGE as readonly string[]).includes(v) ? v : null
        },
      },
    }
  },
  parseHTML() { return [{ tag: 'figure[data-cahier-image]' }] },
  renderHTML({ HTMLAttributes }) {
    const src = typeof HTMLAttributes.src === 'string' ? HTMLAttributes.src : null
    const alt = typeof HTMLAttributes.alt === 'string' ? HTMLAttributes.alt : ''
    const width = typeof HTMLAttributes.width === 'string' ? HTMLAttributes.width : 'full'
    const attrs = { 'data-cahier-image': '', 'data-largeur': width, class: 'cahier-image' }
    if (src) {
      return ['figure', attrs, ['img', { src, alt, class: 'cahier-image__img' }], ['figcaption', { class: 'cahier-image__caption' }, alt || 'Image']]
    }
    return ['figure', attrs, ['div', { class: 'cahier-image__stub' }, 'Image à choisir'], ['figcaption', { class: 'cahier-image__caption' }, alt || '']]
  },
})

function figureTextNode(name: string, tag: string, className: string) {
  return Node.create({
    name,
    content: 'inline*',
    defining: true,
    isolating: false,
    marks: '_',
    selectable: false,
    addAttributes() {
      return {
        textAlign: {
          default: null,
          parseHTML: (element: HTMLElement) => {
            const v = element.style.textAlign
            return v && (ALIGNEMENTS_TEXTE as readonly string[]).includes(v) ? v : null
          },
          renderHTML: (attributes: Record<string, unknown>) => {
            const v = attributes.textAlign
            if (!v || !ALIGNEMENTS_TEXTE.includes(String(v) as (typeof ALIGNEMENTS_TEXTE)[number])) return {}
            return { style: `text-align: ${String(v)}` }
          },
        },
        auto: {
          default: true,
          parseHTML: (element: HTMLElement) => element.getAttribute('data-auto') !== 'false',
          renderHTML: (attributes: Record<string, unknown>) => ({ 'data-auto': String(attributes.auto) }),
        },
      }
    },
    // Priorité au-dessus du `p` ordinaire (défaut PM : 50) : sans elle, le
    // paragraphe de StarterKit gagne et les textes d'une Figure collée ou
    // déposée depuis du HTML deviennent des paragraphes hors Figure (#1646).
    parseHTML() { return [{ tag: `${tag}[data-figure-text="${name}"]`, priority: 60 }] },
    renderHTML({ HTMLAttributes }) { return [tag, mergeAttributes(HTMLAttributes, { 'data-figure-text': name, class: className }), 0] },
  })
}

const FigureTitleNode = figureTextNode('figureTitle', 'p', 'cahier-figure-text cahier-figure-text--title')
const FigureSubtitleNode = figureTextNode('figureSubtitle', 'p', 'cahier-figure-text cahier-figure-text--subtitle')
const FigureAxisXNode = figureTextNode('figureAxisX', 'p', 'cahier-figure-text cahier-figure-text--axis-x')
const FigureAxisYNode = figureTextNode('figureAxisY', 'p', 'cahier-figure-text cahier-figure-text--axis-y')
const FigureLegendNode = figureTextNode('figureLegend', 'p', 'cahier-figure-text cahier-figure-text--legend')
const FigureSourceNode = figureTextNode('figureSource', 'p', 'cahier-figure-text cahier-figure-text--source')

/**
 * Une entrée de légende (#1369) : un nœud de texte du document, inline dans
 * le nœud de légende. `key` nomme l'entrée dans les données ; `auto` suit la
 * même loi que les autres textes de Figure. Le glyphe est hors contenu
 * (vue de nœud dédiée).
 */
const FigureLegendEntryNode = Node.create({
  name: 'figureLegendEntry',
  group: 'inline',
  inline: true,
  content: 'inline*',
  marks: '_',
  defining: true,
  isolating: false,
  selectable: false,
  addAttributes() {
    return {
      key: {
        default: '',
        parseHTML: (element: HTMLElement) => element.getAttribute('data-legend-key') ?? '',
        renderHTML: (attributes: Record<string, unknown>) => ({ 'data-legend-key': String(attributes.key ?? '') }),
      },
      auto: {
        default: true,
        parseHTML: (element: HTMLElement) => element.getAttribute('data-auto') !== 'false',
        renderHTML: (attributes: Record<string, unknown>) => ({ 'data-auto': String(attributes.auto) }),
      },
    }
  },
  parseHTML() {
    return [{
      tag: 'span[data-figure-legend-entry]',
      // Clé requise non vide (≤500) par la validation du document : sans elle, refus.
      getAttrs: (el: HTMLElement) => {
        const cle = el.getAttribute('data-legend-key')
        return cle && cle.trim() !== '' && cle.length <= CLE_LEGENDE_LONGUEUR_MAX ? null : false
      },
    }]
  },
  renderHTML({ HTMLAttributes }) {
    return ['span', mergeAttributes(HTMLAttributes, { 'data-figure-legend-entry': '', class: 'cahier-figure-legend-entry' }), 0]
  },
  addNodeView() { return VueNodeViewRenderer(FigureLegendEntryNodeView) },
})

/**
 * Le nom d'un groupe d'Anneau (#1600) : un paragraphe du document, un enfant
 * par groupe (`groupeId`), éditable comme les autres textes de Figure (caret,
 * sélection, undo natifs). `auto` suit la même loi que les textes de Figure.
 */
const FigureGroupNameNode = Node.create({
  name: NOM_NOEUD_NOM_GROUPE_FIGURE,
  content: 'inline*',
  defining: true,
  isolating: false,
  marks: '_',
  selectable: false,
  addAttributes() {
    return {
      groupeId: {
        default: '',
        parseHTML: (element: HTMLElement) => element.getAttribute('data-figure-group-name') ?? '',
        renderHTML: (attributes: Record<string, unknown>) => ({ 'data-figure-group-name': String(attributes.groupeId ?? '') }),
      },
      auto: {
        default: true,
        parseHTML: (element: HTMLElement) => element.getAttribute('data-auto') !== 'false',
        renderHTML: (attributes: Record<string, unknown>) => ({ 'data-auto': String(attributes.auto) }),
      },
    }
  },
  parseHTML() {
    // Identifiant requis non vide (≤120) par la validation du document : sans
    // lui (ou trop long), refus plutôt qu'un nom de groupe orphelin qui
    // rendrait le Cahier irreouvrable.
    const getAttrs = (el: HTMLElement) => {
      const id = el.getAttribute('data-figure-group-name')
      return id && id.trim() !== '' && id.length <= GROUPE_ID_LONGUEUR_MAX ? null : false
    }
    return [{ tag: 'p[data-figure-group-name]', priority: 60, getAttrs }, { tag: 'p[data-figure-text="figureGroupName"]', priority: 60, getAttrs }]
  },
  renderHTML({ HTMLAttributes }) {
    return ['p', mergeAttributes(HTMLAttributes, { 'data-figure-text': 'figureGroupName', class: 'cahier-figure-group-name cahier-figure-tick-label' }), 0]
  },
  // Un nom de groupe est UN nœud : Entrée ne le scinde pas en un orphelin sans groupe.
  // Les raccourcis d'un nœud Tiptap sont actifs dans tout l'éditeur (#1646) :
  // Entrée n'est absorbée que si le curseur est dans ce nœud, sinon le
  // raccourci de paragraphe ordinaire reprend la main (nouveau paragraphe).
  addKeyboardShortcuts() {
    return {
      Enter: ({ editor }) => {
        const $from = editor.state.selection.$from
        for (let d = $from.depth; d > 0; d--) {
          if ($from.node(d).type.name === NOM_NOEUD_NOM_GROUPE_FIGURE) return true
        }
        return false
      },
    }
  },
})

const FigureGroupNamesNode = Node.create({
  name: NOM_NOEUD_GROUPES_NOM_FIGURE,
  content: 'figureGroupName*',
  defining: true,
  selectable: false,
  parseHTML() {
    return [{ tag: 'div[data-figure-text="figureGroupNames"]' }, { tag: 'div[data-figure-group-names]' }]
  },
  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes(HTMLAttributes, { 'data-figure-text': 'figureGroupNames', 'data-figure-group-names': '', class: 'cahier-figure-group-names cahier-grille-groupes' }), 0]
  },
})

// L'expression de contenu dérive de l'ordre canonique (#1607) : chaque
// élément facultatif, dans cet ordre ; toute partie ordonnée est valide, y
// compris aucune (Figure nue).
const CONTENU_FIGURE = ORDRE_NOEUDS_CONTENU_FIGURE.map((type) => `${type}?`).join(' ')

/**
 * Le stopEvent de la Figure (#1646 revue) : celui de Tiptap par défaut avalait
 * la presse née dans les marges — la Figure ayant un contentDOM, ProseMirror
 * ne pose jamais contenteditable=false sur son domaine (prosemirror-view
 * ~1240), marges et intervalles héritent donc l'éditable et le défaut rend
 * `true` pour tout `target.isContentEditable` : aucun MouseDown PM, aucun
 * drag. Ici, hors textes éditables et contrôles natifs, mousedown et drag
 * appartiennent à ProseMirror (qui amorce le glisser du nœud draggable et
 * sérialise au dragstart). Les contrôles gardent tous leurs événements,
 * drags compris : sans cela, le dragstart d'un texte sélectionné dans le
 * champ d'édition d'un nom serait sérialisé en Figure par ProseMirror.
 * Copie/coupe/collage hors textes rendent false délibérément (le défaut
 * Tiptap rendait true sur les marges héritières de l'éditable) pour qu'une
 * Figure sélectionnée se copie même quand l'événement cible la grille.
 * Le reste suit le défaut Tiptap.
 */
function stopEventFigure({ event }: { event: Event }): boolean {
  const target = event.target instanceof Element ? event.target : null
  if (!target) return false
  if (target.closest('.cahier-figure-texts')) return false
  if (target.closest('button, a, input, select, textarea')) return true
  if (event.type === 'mousedown' || event.type.startsWith('drag') || event.type === 'drop') return false
  if (event.type === 'copy' || event.type === 'paste' || event.type === 'cut') return false
  return true
}

/**
 * Le HTML sérialisé d'une Figure ne porte pas sa spec (l'attribut objet devient
 * « [object Object] » dans le presse-papiers) : sans spec JSON valide dans
 * l'attribut, le nœud est refusé plutôt que reconstruit invalide — un dépôt
 * ou un collage de ce HTML dégrade en textes, jamais en Figure cassée (#1646).
 */
function specFigureDepuisHtml(el: HTMLElement): unknown {
  const brut = el.getAttribute('spec')
  if (!brut) return null
  let spec: unknown
  try {
    spec = JSON.parse(brut)
  } catch {
    return null
  }
  return figureSpecInvalidPath(spec) === null ? spec : null
}

/**
 * Les Conditions référencées portées par une copie de Figure (#1654 revue) :
 * l'identité du Cahier source et ses entrées référencées, en JSON dans
 * `data-conditions-ref` — posées seulement sur le fragment sérialisé au
 * presse-papiers, jamais dans le document de l'éditeur au repos.
 */
function refConditionsDepuisHtml(el: HTMLElement): unknown {
  const brut = el.getAttribute('data-conditions-ref')
  if (!brut) return null
  let valeur: unknown
  try {
    valeur = JSON.parse(brut)
  } catch {
    return null
  }
  if (!isRecord(valeur)) return null
  const { cahierId, entrees } = valeur
  if (typeof cahierId !== 'string' || !cahierId || !isRecord(entrees)) return null
  // Forme fermée (même loi que le fichier du Cahier) : une seule entrée
  // invalide refuse toute la charge, jamais une liste partielle. Le contexte
  // est la référence copiée entière, passée au validateur de chaque entrée.
  // Le compteur couvre les lettres présentes (jamais réattribuée en dessous).
  const listeRef: ListeConditionsCahier = {
    entrees: entrees as ListeConditionsCahier['entrees'],
    allouees: Math.max(-1, ...Object.keys(entrees).filter((l) => /^[A-Z]+$/.test(l)).map(indiceLettre)) + 1,
  }
  for (const [lettre, entree] of Object.entries(entrees)) {
    if (entreeListeInvalidePath(lettre, entree, 'conditionsRef', listeRef) !== null) return null
  }
  return { cahierId, entrees }
}

function attrsFigureDepuisHtml(el: HTMLElement): Record<string, unknown> | false {
  // Refus du nœud entier sans spec valide. Tiptap appelle ce getAttrs puis y
  // fusionne les attributs parsés par leurs parseHTML (les siens gagnent) :
  // la valeur spec vient donc de son parseHTML d'attribut, celui-ci ne sert
  // qu'à refuser le nœud.
  if (specFigureDepuisHtml(el) === null) return false
  return {}
}

const FigureNode = Node.create({
  name: 'figure',
  group: 'block',
  isolating: true,
  content: CONTENU_FIGURE,
  draggable: true,
  selectable: true,
  addAttributes() {
    return {
      spec: {
        default: null,
        parseHTML: specFigureDepuisHtml,
        // Le HTML sérialisé (presse-papiers, dépôt hors dragging) doit porter
        // la spec en JSON : sans cela l'objet devient "[object Object]" et
        // aucune copie de Figure ne peut se reconstruire (#1646 revue 5).
        renderHTML: (attrs) => (attrs.spec ? { spec: JSON.stringify(attrs.spec) } : {}),
      },
      width: {
        default: LARGEUR_FIGURE_DEFAUT,
        parseHTML: (el: HTMLElement) => {
          const v = el.getAttribute('width')
          return v && (LARGEURS_FIGURE as readonly string[]).includes(v) ? v : null
        },
      },
      align: {
        default: ALIGNEMENT_FIGURE_DEFAUT,
        parseHTML: (el: HTMLElement) => {
          const v = el.getAttribute('align')
          return v && (ALIGNEMENTS_FIGURE as readonly string[]).includes(v) ? v : null
        },
      },
      height: {
        default: HAUTEUR_FIGURE_DEFAUT,
        parseHTML: (el: HTMLElement) => {
          const v = el.getAttribute('height')
          return v && (HAUTEURS_FIGURE as readonly string[]).includes(v) ? v : null
        },
      },
      id: {
        default: null,
        parseHTML: (el: HTMLElement) => el.getAttribute('id') || null,
      },
      conditionsRef: {
        default: null,
        parseHTML: refConditionsDepuisHtml,
        renderHTML: (attrs) => (attrs.conditionsRef ? { 'data-conditions-ref': JSON.stringify(attrs.conditionsRef) } : {}),
      },
    }
  },
  parseHTML() { return [{ tag: 'figure[data-cahier-figure]', getAttrs: attrsFigureDepuisHtml }] },
  renderHTML({ HTMLAttributes }) { return ['figure', mergeAttributes(HTMLAttributes, { 'data-cahier-figure': '', 'data-largeur': String(HTMLAttributes.width ?? LARGEUR_FIGURE_DEFAUT), 'data-align': String(HTMLAttributes.align ?? ALIGNEMENT_FIGURE_DEFAUT), 'data-hauteur': String(HTMLAttributes.height ?? HAUTEUR_FIGURE_DEFAUT) }), 0] },
  addNodeView() { return VueNodeViewRenderer(FigureNodeView, { stopEvent: stopEventFigure }) },
})

/**
 * La structure fermée d’un Choix dans le schéma éditeur (#1657, reprise de
 * #1632) — la même que le validateur (`document.ts` : contenu de Branche =
 * blocs d’une Page SANS Choix, au moins deux Branches, dernière = « Sinon »
 * sans expression) :
 * - le contenu d’une Branche liste les types de blocs autorisés sans `choix`
 *   ni `branche`, en `*` : toute Branche peut être vide, comme le validateur ;
 * - `branche branche+` exige au moins deux Branches ;
 * - « dernière = Sinon sans expression », ni Choix dans une Branche, une
 *   cellule ou un item de liste : le plugin `cahierChoixGuard` ci-dessous la
 *   fait respecter sur TOUTE transaction (collage, glisser, commandes,
 *   annuler) — le schéma seul ne le peut pas (le groupe `block` inclut le
 *   Choix partout), et les boutons de la boîte ne couvrent que leurs clics.
 */
const CONTENU_BRANCHE = '(paragraph | heading | bulletList | orderedList | table | figure | image)*'

function choixStructureInvalide(node: PMNode, ancetres: readonly string[]): boolean {
  if (node.type.name === NOM_NOEUD_CHOIX) {
    // LE prédicat de destination partagé (`cahier/document.ts`) : les
    // ancêtres du Choix — racine au parent — doivent le laisser vivre.
    if (!choixPeutVivreIci(ancetres) || node.childCount < 2) return true
    for (let i = 0; i < node.childCount; i += 1) {
      if (node.child(i).type.name !== NOM_NOEUD_BRANCHE) return true
    }
    const derniere = node.lastChild
    const expression: unknown = derniere ? derniere.attrs.expression : undefined
    if (expression !== null && expression !== undefined) return true
  }
  if (node.type.name === NOM_NOEUD_BRANCHE && ancetres[ancetres.length - 1] !== NOM_NOEUD_CHOIX) return true
  let invalide = false
  node.forEach((child) => {
    if (!invalide && choixStructureInvalide(child, [...ancetres, node.type.name])) invalide = true
  })
  return invalide
}

const GardeChoixExt = Extension.create({
  name: 'cahierChoixGuard',
  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: new PluginKey('cahierChoixGuard'),
        // Seam unique pour paste/drag/commandes/annuler : une transaction dont
        // le document résultant viole la structure Choix n’est jamais appliquée.
        filterTransaction(tr) {
          if (!tr.docChanged) return true
          return !choixStructureInvalide(tr.doc, [])
        },
      }),
    ]
  },
})

function attrsBrancheDepuisHtml(el: HTMLElement): Record<string, unknown> | false {
  // Bornes du validateur (#1657) : nom ≤120, expression ≤500 — au-delà (ou
  // expression présente et longue), la Branche entière est refusée plutôt
  // que reconstruite invalide, comme une Figure sans spec (#1646).
  const nom = el.getAttribute('data-branche-nom')
  const expression = el.getAttribute('data-branche-expression')
  if ((nom !== null && nom.length > BRANCHE_NOM_LONGUEUR_MAX)
    || (expression !== null && expression.length > BRANCHE_EXPRESSION_LONGUEUR_MAX)) return false
  return {}
}

const BrancheNode = Node.create({
  name: NOM_NOEUD_BRANCHE,
  content: CONTENU_BRANCHE,
  defining: true,
  addAttributes() {
    return {
      nom: {
        default: null,
        parseHTML: (el: HTMLElement) => el.getAttribute('data-branche-nom'),
        renderHTML: (attrs: Record<string, unknown>) => (typeof attrs.nom === 'string' && attrs.nom ? { 'data-branche-nom': attrs.nom } : {}),
      },
      expression: {
        default: null,
        parseHTML: (el: HTMLElement) => el.getAttribute('data-branche-expression'),
        renderHTML: (attrs: Record<string, unknown>) => (typeof attrs.expression === 'string' && attrs.expression ? { 'data-branche-expression': attrs.expression } : {}),
      },
    }
  },
  parseHTML() { return [{ tag: 'div[data-branche]', getAttrs: attrsBrancheDepuisHtml }] },
  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes(HTMLAttributes, { 'data-branche': '', class: 'cahier-branche' }), 0]
  },
})

const ChoixNode = Node.create({
  name: NOM_NOEUD_CHOIX,
  group: 'block',
  content: 'branche branche+',
  defining: true,
  isolating: true,
  addAttributes() {
    return {
      // La référence des Conditions citées, portée seulement par le fragment
      // sérialisé au presse-papiers (#1657, comme pour une Figure #1654) :
      // jamais dans le document stocké (retirée à l'émission).
      conditionsRef: {
        default: null,
        parseHTML: refConditionsDepuisHtml,
        renderHTML: (attrs: Record<string, unknown>) => (attrs.conditionsRef ? { 'data-conditions-ref': JSON.stringify(attrs.conditionsRef) } : {}),
      },
    }
  },
  parseHTML() { return [{ tag: 'section[data-choix]' }] },
  renderHTML({ HTMLAttributes }) { return ['section', mergeAttributes(HTMLAttributes, { 'data-choix': '', class: 'cahier-choix' }), 0] },
  /**
   * Dev seulement (#1657 revue, ADR-0059 décision 7) : en production, aucun
   * chrome d'onglets — la branche morte est éliminée au build (même garde
   * que les outils Choix de la boîte), le nœud se rend sans vue dédiée et
   * la projection lecteur (`DocumentRenderer`) ne passe jamais par ce schéma.
   */
  addNodeView() { return import.meta.env.DEV ? VueNodeViewRenderer(ChoixNodeView) : null },
})

interface CommandProps { state: EditorState; tr: Transaction; dispatch?: (tr: Transaction) => void }
function cibleCellule(state: EditorState) {
  const $pos = state.selection.$from
  let tableDepth = -1; let cellDepth = -1
  for (let d = $pos.depth; d >= 1; d -= 1) {
    const n = $pos.node(d).type.name
    if ((n === 'tableCell' || n === 'tableHeader') && cellDepth < 0) cellDepth = d
    if (n === 'table') { tableDepth = d; break }
  }
  if (tableDepth < 0 || cellDepth < 0) return null
  const table = $pos.node(tableDepth)
  const tableStart = $pos.start(tableDepth)
  const cell = $pos.node(cellDepth)
  const cellPos = $pos.before(cellDepth)
  const map = TableMap.get(table)
  const rect = map.findCell(cellPos - tableStart)
  return { table, tableStart, cell, cellPos, rect }
}

const TableExt = Table.extend({
  renderHTML({ node, HTMLAttributes }) {
    let hasHeader = false
    node.forEach((row) => row.forEach((cell) => { if (cell.type.name === 'tableHeader') hasHeader = true }))
    const attrs: Record<string, unknown> = { ...HTMLAttributes }
    if (!hasHeader) attrs.role = 'presentation'
    return ['table', attrs, 0]
  },
})

const CommandesTable = Extension.create({
  name: 'commandesTable',
  addCommands() {
    return {
      scinderColonnes: () => ({ state, tr, dispatch }: CommandProps) => {
        const info = cibleCellule(state); if (!info) return false
        const { table, tableStart, rect, cellPos, cell } = info
        const map = TableMap.get(table); if (!dispatch) return true
        addColumn(tr, { map, tableStart, table, left: 0, right: map.width, top: 0, bottom: map.height }, rect.right)
        const cw = cell.attrs.colwidth as number[] | null
        if (cw && cw.length) { const half = cw.reduce((s, w) => s + w, 0) / 2; tr.setNodeAttribute(tr.mapping.map(cellPos), 'colwidth', [half, half]) }
        dispatch(tr); return true
      },
      scinderLignes: () => ({ state, tr, dispatch }: CommandProps) => {
        const info = cibleCellule(state); if (!info) return false
        const { table, tableStart, rect } = info
        const map = TableMap.get(table); if (!dispatch) return true
        addRow(tr, { map, tableStart, table, left: 0, right: map.width, top: 0, bottom: map.height }, rect.bottom)
        dispatch(tr); return true
      },
    }
  },
})

const FIGURE_TEXT_NAMES = new Set<string>(NOMS_NOEUDS_TEXTE_FIGURE)
const FIGURE_AUTO_NAMES = new Set<string>([...FIGURE_TEXT_NAMES, 'figureLegendEntry', NOM_NOEUD_NOM_GROUPE_FIGURE])
export const META_FIGURE_AUTO_SUPPRESS = 'cahierFigureAutoSuppress'
const isSuppressedFigureAuto = (tr: Transaction): boolean =>
  Boolean(tr.getMeta(META_FIGURE_AUTO_SUPPRESS) || tr.getMeta('cahierFigureAutoSync') || tr.getMeta('cahierLoad'))

const FigureSelectionTactileExt = Extension.create({
  name: 'figureSelectionTactile',
  addProseMirrorPlugins() {
    return [figureSelectionTactilePlugin()]
  },
})

const FigureTextAutoExt = Extension.create({
  name: 'figureTextAuto',
  addStorage() {
    return { suppress: false }
  },
  addProseMirrorPlugins() {
    const editor = this.editor
    return [
      new Plugin({
        key: new PluginKey('figureTextAuto'),
        appendTransaction(transactions, _oldState, newState) {
          if ((editor?.storage as any)?.figureTextAuto?.suppress) return null
          // Annuler / rétablir restaure l'état antérieur du document : le texte
          // redevient tel qu'il était (auto compris) au lieu d'être figé par
          // l'annulation elle-même.
          const estHistoire = transactions.some((tr) => isHistoryTransaction(tr))
          const userChanged = transactions.some((tr) => tr.docChanged && !isSuppressedFigureAuto(tr))
          if (!userChanged || estHistoire) return null
          let tr: Transaction | null = null
          const markAutoFalse = (node: any, pos: number, toucheEntree = false) => {
            if (!FIGURE_AUTO_NAMES.has(node.type.name)) return
            // Éditer une entrée ne fige pas le nœud de légende parent (#1369) :
            // seule l'entrée passe en `auto: false`.
            if (node.type.name === 'figureLegend' && toucheEntree) return
            if ((node.attrs as Record<string, unknown>).auto === false) return
            if (!tr) tr = newState.tr
            tr.setNodeMarkup(pos, undefined, { ...(node.attrs as Record<string, unknown>), auto: false })
          }
          const touchRange = (newStart: number, newEnd: number) => {
            const from = Math.min(Math.max(0, newStart), newState.doc.content.size)
            const to = Math.min(Math.max(newEnd, newStart), newState.doc.content.size)
            let toucheEntree = false
            newState.doc.nodesBetween(from, to, (node) => {
              if (node.type.name === 'figureLegendEntry') toucheEntree = true
            })
            newState.doc.nodesBetween(from, to, (node, pos) => {
              // Intersection stricte avec le CONTENU du nœud : un range qui
              // s'arrête au premier caractère de l'entrée suivante (jeton de
              // bord d'un ReplaceAround d'undo) ne la touche pas.
              const debutContenu = node.type.isText ? pos : pos + 1
              const finContenu = node.type.isText ? pos + node.nodeSize : pos + node.nodeSize - 1
              if (debutContenu < to && finContenu > from) markAutoFalse(node, pos, toucheEntree)
            })
            const $from = newState.doc.resolve(from)
            for (let d = $from.depth; d > 0; d--) {
              if ($from.node(d).type.name === 'figureLegendEntry') toucheEntree = true
            }
            for (let d = $from.depth; d > 0; d--) markAutoFalse($from.node(d), $from.before(d), toucheEntree)
          }
          for (const transaction of transactions) {
            if (!transaction.docChanged || isSuppressedFigureAuto(transaction)) continue
            // Un step d'attribut (markup) ne touche aucun contenu : il ne fige
            // rien (#1369). Les positions d'un step sont dans le document
            // intermédiaire de la transaction : elles se mappent vers le
            // document final via les maps qui le suivent — sinon, dans un
            // undo/redo multi-steps, les positions brutes dérivent et figent
            // les entrées voisines. Les ReplaceSteps, eux, sont couverts par
            // leurs maps (coordonnées finales) ; les marks par leurs steps.
            const estStepAttribut = (step: unknown): boolean =>
              typeof step === 'object' && step !== null && 'attr' in step
            const estReplaceAround = (step: unknown): step is { gapFrom: number; gapTo: number } =>
              typeof step === 'object' && step !== null && 'gapFrom' in step && 'gapTo' in step
            const estStepMark = (step: unknown): step is { from: number; to: number } =>
              typeof step === 'object' && step !== null && 'mark' in step
            transaction.steps.forEach((step, i) => {
              if (estStepAttribut(step)) return
              if (estReplaceAround(step)) {
                const suite = transaction.mapping.slice(i + 1)
                touchRange(suite.map(step.gapFrom, 1), suite.map(step.gapTo, -1))
              } else if (estStepMark(step)) {
                const suite = transaction.mapping.slice(i + 1)
                touchRange(suite.map(step.from, 1), suite.map(step.to, -1))
              }
            })
            // Structural/text steps: use mapped ranges too (covers replacements).
            // Les ranges d'une map sont dans le document intermédiaire (après
            // son step) : ils se mappent jusqu'au document final via les maps
            // suivantes — sinon un undo/redo multi-steps dérive et fige les
            // entrées voisines (#1369 r8).
            transaction.mapping.maps.forEach((stepMap, i) => {
              if (estStepAttribut(transaction.steps[i]) || estReplaceAround(transaction.steps[i])) return
              const suite = transaction.mapping.slice(i + 1)
              stepMap.forEach((_oldStart: number, _oldEnd: number, newStart: number, newEnd: number) => {
                touchRange(suite.map(newStart, 1), suite.map(newEnd, -1))
              })
            })
          }
          return tr
        },
      }),
    ]
  },
})

/**
 * Le nœud racine : il porte, le temps de la session d'édition, la liste des
 * Conditions du Cahier et les Règles de la Page et du Modèle (#1654 revue,
 * #1655) — là où l'historique Tiptap les couvre, pour qu'un Valider
 * (figure + liste) soit UN pas d'annulation.
 * Ces attributs ne sont jamais émis dans le document stocké (retirés à la sortie
 * de l'éditeur) : la source au repos reste `Cahier.conditions` /
 * `CahierPage.regle` / `Cahier.regle`.
 */
const CahierDocumentNode = TiptapDocument.extend({
  addAttributes() {
    return {
      conditions: { default: null },
      regle: { default: null },
      regleModele: { default: null },
    }
  },
})

export function extensionsCahier(): Extensions {
  return [
    CahierDocumentNode,
    StarterKit.configure({
      document: false,
      blockquote: false, code: false, codeBlock: false, strike: false, horizontalRule: false, dropcursor: false,
      link: false,
      underline: false,
      heading: { levels: [...NIVEAUX_TITRE] },
    }),
    Underline,
    TextStyleMark,
    HighlightMark,
    LegendTitleMark,
    LinkMark,
    TextStyleCommands,
    TextAlignExt,
    FigureTextAutoExt,
    FigureSelectionTactileExt,
    FigureTitleNode,
    FigureSubtitleNode,
    FigureAxisXNode,
    FigureAxisYNode,
    FigureLegendNode,
    FigureLegendEntryNode,
    FigureSourceNode,
    FigureGroupNameNode,
    FigureGroupNamesNode,
    FigureNode,
    BrancheNode,
    ChoixNode,
    GardeChoixExt,
    ImageNode,
    TableExt.configure({ resizable: true, allowTableNodeSelection: true, cellMinWidth: 48 }),
    TableRow,
    TableCellExt,
    TableHeaderExt,
    CommandesTable,
  ]
}

export function dansTableau(editor: { isActive: (n: string) => boolean }): boolean { return editor.isActive('table') }
