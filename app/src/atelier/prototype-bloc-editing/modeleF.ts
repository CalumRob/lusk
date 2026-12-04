/**
 * PROTOTYPE — jetable, branche `prototype/atelier-bloc-editing`. Jamais fusionné.
 *
 * Variante F — la Page est UN SEUL document Tiptap (ProseMirror), éditeur de
 * document simple. Schéma restreint : paragraphe, titres (2 niveaux), gras,
 * italique, listes, retour à la ligne, **figure** (bloc atomique node view),
 * **tables** (prosemirror-tables), + **styles de texte** (couleur, taille,
 * alignement, surligneur). Pas de lien, code, citation, barré, séparateur,
 * souligné. **Pas d'Encadré, pas de colonnes, pas de flottement** : une note
 * encadrée = une cellule de tableau à remplir/bordure. **Pas de table dans
 * une table**. Modèle canonique = JSON Tiptap.
 */
import { Extension, Node, getSchema, type JSONContent } from '@tiptap/core'
import { VueNodeViewRenderer } from '@tiptap/vue-3'
import { TableMap, splitCell as pmSplitCell, addColumn, addRow } from 'prosemirror-tables'
import type { EditorState, Transaction } from '@tiptap/pm/state'
import type { ResolvedPos } from '@tiptap/pm/model'
import StarterKit from '@tiptap/starter-kit'
import { TextStyle, Color, FontSize } from '@tiptap/extension-text-style'
import TextAlign from '@tiptap/extension-text-align'
import Highlight from '@tiptap/extension-highlight'

import { Table, TableCell, TableHeader, TableRow, TableView } from '@tiptap/extension-table'

import FigureNodeView from './FigureNodeView.vue'


export const NIVEAUX_TITRE = [2, 3] as const

/* ----------------------------------------------------------- styles texte */

/** Palette de couleurs construite sur les tokens du Cahier (`tokens.css`). */
export interface EntreePalette { label: string; value: string; swatch?: string }
export const PALETTE_COULEURS: readonly EntreePalette[] = [
  { label: 'Encre', value: 'var(--editorial-ink, var(--ink))' },
  { label: 'Atténué', value: 'var(--editorial-muted, var(--muted))' },
  { label: 'Rouge / accent', value: 'var(--editorial-margin, var(--red))' },
  { label: 'Accent principal', value: 'var(--accent-primary)' },
  { label: 'Rouge doux', value: 'var(--editorial-margin-soft, var(--red-soft))' },
  { label: 'Papier', value: 'var(--editorial-paper, var(--paper))' },
  { label: 'Papier profond', value: 'var(--editorial-paper-deep, var(--paper-deep))' },
  { label: 'Mobilité', value: 'var(--theme-mobilite)' },
  { label: 'Démographie', value: 'var(--theme-demographie)' },
  { label: 'Habitat', value: 'var(--theme-habitat)' },
  { label: 'Économie', value: 'var(--theme-economie)' },
  { label: 'Milieux', value: 'var(--theme-milieux)' },
  { label: 'Programmes', value: 'var(--theme-programmes)' },
  { label: 'Mobilité — transit', value: 'var(--mode-transit)' },
  { label: 'Mobilité — vélo', value: 'var(--mode-bike)' },
  { label: 'Mobilité — voiture', value: 'var(--mode-car)' },
  { label: 'Cycle partagé', value: 'var(--cahier-cycle-shared)' },
]
/** Palette de surligneur (multicolore), sur tokens. */
export const PALETTE_SURLIGNEUR: readonly EntreePalette[] = [
  { label: 'Jaune', value: 'color-mix(in srgb, var(--theme-economie) 38%, transparent)' },
  { label: 'Rouge', value: 'color-mix(in srgb, var(--editorial-margin) 30%, transparent)' },
  { label: 'Vert', value: 'color-mix(in srgb, var(--theme-mobilite) 32%, transparent)' },
  { label: 'Bleu', value: 'color-mix(in srgb, var(--theme-demographie) 32%, transparent)' },
  { label: 'Rose', value: 'color-mix(in srgb, var(--theme-programmes) 32%, transparent)' },
]

/** Échelle de tailles courte, nommée, mappée sur les tokens de type. */
export const TAILLES_NOMMEES: readonly { id: string; label: string; value: string; token: string }[] = [
  { id: 'petit', label: 'Petit', value: 'var(--proto-f-size-sm)', token: '--text-body-sm' },
  { id: 'normal', label: 'Normal', value: 'var(--proto-f-size-md)', token: '--text-body' },
  { id: 'grand', label: 'Grand', value: 'var(--proto-f-size-lg)', token: '--text-body-lg' },
  { id: 'titre', label: 'Titre', value: 'var(--proto-f-size-xl)', token: '--text-h3' },
]

/* ------------------------------------------------------------- attributs */

export type PaddingCell = 'none' | 'small' | 'normal'
export const PADDINGS_CELL: readonly { id: PaddingCell; label: string }[] = [
  { id: 'none', label: 'Aucun' }, { id: 'small', label: 'Fin' }, { id: 'normal', label: 'Normal' },
]
export type VAlignCell = 'top' | 'middle' | 'bottom'
export const VALIGNS_CELL: readonly { id: VAlignCell; label: string }[] = [
  { id: 'top', label: 'Haut' }, { id: 'middle', label: 'Milieu' }, { id: 'bottom', label: 'Bas' },
]

const CELL_ATTRS = {
  background: { default: null as string | null },
  // bordure 1 px sur chaque cellule par défaut (nouvelle table) ; retirable par cellule
  borderTop: { default: true },
  borderRight: { default: true },
  borderBottom: { default: true },
  borderLeft: { default: true },
  borderColor: { default: null as string | null },
  borderWidth: { default: 1 }, // 1–3 px
  padding: { default: 'normal' as PaddingCell },
  verticalAlign: { default: 'top' as VAlignCell },
}

function styleCell(attrs: Record<string, unknown>): string {
  const parts: string[] = []
  if (attrs.background) parts.push(`background-color: ${attrs.background}`)
  const bc = (attrs.borderColor as string) || 'var(--cahier-encadre-bordure, var(--editorial-page-border-color))'
  const bw = `${Math.min(3, Math.max(1, Number(attrs.borderWidth) || 1))}px`
  const side = (on: unknown) => (on ? `${bw} solid ${bc}` : 'none')
  parts.push(`border-top: ${side(attrs.borderTop)}`)
  parts.push(`border-right: ${side(attrs.borderRight)}`)
  parts.push(`border-bottom: ${side(attrs.borderBottom)}`)
  parts.push(`border-left: ${side(attrs.borderLeft)}`)
  const pad = attrs.padding === 'none' ? '0' : attrs.padding === 'small' ? 'var(--space-1, 4px)' : 'var(--space-2, 8px)'
  parts.push(`padding: ${pad}`)
  parts.push(`vertical-align: ${attrs.verticalAlign ?? 'top'}`)
  return parts.join('; ')
}

function renderCell(tag: 'td' | 'th') {
  return ({ HTMLAttributes }: { HTMLAttributes: Record<string, unknown> }): [string, Record<string, unknown>, number] => {
    const style = styleCell(HTMLAttributes)
    const attrs = { ...HTMLAttributes }
    // on renvoie le style calculé ; les attrs data restent
    return [tag, { ...attrs, style }, 0] as [string, Record<string, unknown>, number]
  }
}

export const TableCellF = TableCell.extend({
  addAttributes() {
    return { ...this.parent?.(), ...CELL_ATTRS }
  },
  renderHTML: renderCell('td'),
})

export const TableHeaderF = TableHeader.extend({
  addAttributes() {
    return { ...this.parent?.(), ...CELL_ATTRS }
  },
  renderHTML: renderCell('th'),
})

/* ------------------------------------------------------------- figure */

export const FigureF = Node.create({
  name: 'figure',
  group: 'block',
  atom: true,
  draggable: true,
  selectable: true,
  addAttributes() {
    return {
      titre: { default: 'Nuage de points' },
      note: { default: 'Figure — carte de démonstration, sans lecture réelle.' },
      largeur: { default: 'pleine' }, // pleine | moitie | tiers (largeur propre)
    }
  },
  parseHTML() { return [{ tag: 'figure[data-cahier-figure]' }] },
  renderHTML({ HTMLAttributes }) {
    const largeur = String(HTMLAttributes.largeur ?? 'pleine')
    return ['figure', { 'data-cahier-figure': '', 'data-largeur': largeur, class: 'proto-f-figure', ...HTMLAttributes }, ['figcaption', {}, String(HTMLAttributes.titre ?? 'Nuage de points')]]
  },
  addNodeView() { return VueNodeViewRenderer(FigureNodeView) },
})

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    commandesF: {
      scinderColonnes: () => ReturnType
      scinderLignes: () => ReturnType
      scinderFusion: () => ReturnType
    }
  }
}
/* ------------------------------------------------------------- image */

/** `image` node (distinct du `figure` placeholder) ; src data-URL ; alt requis ; largeur. */
export const ImageF = Node.create({
  name: 'image',
  group: 'block',
  atom: true,
  selectable: true,
  draggable: true,
  addAttributes() {
    return {
      src: { default: null as string | null },
      alt: { default: '' },
      title: { default: null as string | null },
      width: { default: '100%' },
    }
  },
  parseHTML() { return [{ tag: 'img[src]' }] },
  renderHTML({ HTMLAttributes }) { return ['img', HTMLAttributes] },
})

/* ------------------------------------------------------------- table */



export const TableF = Table.extend({
  group: undefined,
  addNodeView() {
    const cellMinWidth = this.options.cellMinWidth ?? 25
    const appliquerRole = (view: TableView, node: any): void => {
      let hasHeader = false
      node.forEach((row: any) => row.forEach((cell: any) => {
        if (cell.type.name === 'tableHeader') hasHeader = true
        

      }))
      const tableEl = (view as any).table as HTMLElement
      if (!hasHeader) tableEl.setAttribute('role', 'presentation')
      else tableEl.removeAttribute('role')
      tableEl.style.minWidth = '' // pas de min-width forcé ; largeur ≤ page, pas de scroll interne
    }
    return ({ node, view, HTMLAttributes }: any) => {
      const v = new TableView(node, cellMinWidth, view, HTMLAttributes)
      appliquerRole(v, node)
      const origUpdate = v.update.bind(v)
      v.update = (n: any) => { const ok = origUpdate(n); appliquerRole(v, n); return ok }
      return v
    }
  },
  addAttributes() {
    return { ...this.parent?.() }
  },
  renderHTML({ node, HTMLAttributes }) {
    // `role=presentation` si la table ne contient aucune cellule d'en-tête (th) ;
    // une table avec th reste une table de données. Rôle sémantique UNIQUEMENT :
    // rendu identique (grille + défilement), aucune classification
    // mise-en-page/données. Les th ne sont créées que par le collage.
    let hasHeader = false

    node.forEach((row) => row.forEach((cell) => {
      if (cell.type.name === 'tableHeader') hasHeader = true
      
      
    }))
    const attrs: Record<string, unknown> = { ...HTMLAttributes }
    if (!hasHeader) attrs.role = 'presentation'
    return ['table', attrs, 0]
  },
})

export const CommandesF = Extension.create({
  name: 'commandesF',
  addCommands() {
    return {
      /** Scinder en deux colonnes : insère une colonne vide, ajuste colspan + colwidth. */
      scinderColonnes:
        () =>
        ({ state, tr, dispatch }: CommandProps) => {
          const info = cibleCellule(state)
          if (!info) return false
          const { table, tableStart, cellPos, rect, cell } = info
          const map = TableMap.get(table)
          if (!dispatch) return true
          addColumn(tr, { map, tableStart, table, left: 0, right: map.width, top: 0, bottom: map.height }, rect.right)
          const cw = cell.attrs.colwidth as number[] | null
          if (cw && cw.length) { const half = cw.reduce((s, w) => s + w, 0) / 2; tr.setNodeAttribute(tr.mapping.map(cellPos), 'colwidth', [half, half]) }
          dispatch(tr)
          return true
        },
      /** Scinder en deux lignes : insère une ligne vide, ajuste rowspan. */
      scinderLignes:
        () =>
        ({ state, tr, dispatch }: CommandProps) => {
          const info = cibleCellule(state)
          if (!info) return false
          const { table, tableStart, rect } = info
          const map = TableMap.get(table)
          if (!dispatch) return true
          addRow(tr, { map, tableStart, table, left: 0, right: map.width, top: 0, bottom: map.height }, rect.bottom)
          dispatch(tr)
          return true
        },
      /** Annuler la fusion (prosemirror-tables `splitCell`). */
      scinderFusion:
        () =>
        ({ state, dispatch }: CommandProps) => pmSplitCell(state, dispatch),
    }
  },
})

interface CommandProps { state: EditorState; tr: Transaction; dispatch?: (tr: Transaction) => void }

/** Cellule + table sous le curseur. */
function cibleCellule(state: EditorState): { table: ReturnType<ResolvedPos['node']>; tableStart: number; cell: ReturnType<ResolvedPos['node']>; cellPos: number; rect: { left: number; right: number; top: number; bottom: number } } | null {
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
/* --------------------------------------------------------------- schéma */

export const DocFSimple = Node.create({
  name: 'doc',
  topNode: true,
  content: '(block | table)+',
})

export function extensionsF(): unknown[] {
  return [
    StarterKit.configure({
      document: false, blockquote: false, code: false, codeBlock: false, strike: false,
 link: false, horizontalRule: false, trailingNode: false,
      heading: { levels: [...NIVEAUX_TITRE] },
    }),
    DocFSimple,
    FigureF,
    ImageF,
    // styles de texte (MIT @tiptap/extension-text-style + text-align + highlight)
    TextStyle,
    Color,
    FontSize,
    TextAlign.configure({ types: ['heading', 'paragraph'], alignments: ['left', 'center', 'right', 'justify'], defaultAlignment: 'left' }),
    Highlight.configure({ multicolor: true }),

    // tables (MIT @tiptap/extension-table / prosemirror-tables)
    TableF.configure({ resizable: true, allowTableNodeSelection: true, cellMinWidth: 48 }),
    TableRow,
    TableCellF,
    TableHeaderF,
    CommandesF,

  ]
}

export function schemaF() { return getSchema(extensionsF() as never[]) }

/** Est-on déjà dans une table ? (garde anti table-imbriquée) */
export function dansTableau(editor: { isActive: (n: string) => boolean }): boolean { return editor.isActive('table') }

/* --------------------------------------------------------------- démo */

function p(texte?: string, attrs?: Record<string, unknown>): JSONContent {
  const node: JSONContent = { type: 'paragraph', attrs: attrs ?? {} }
  if (texte) node.content = [{ type: 'text', text: texte }]
  return node
}
function titre(texte: string, level: 2 | 3 = 2): JSONContent { return { type: 'heading', attrs: { level }, content: [{ type: 'text', text: texte }] } }
function gras(texte: string): JSONContent { return { type: 'text', text: texte, marks: [{ type: 'bold' }] } }
function cellule(contenu: JSONContent[], attrs: Record<string, unknown> = {}): JSONContent { return { type: 'tableCell', attrs, content: contenu } }
function entete(texte: string): JSONContent { return { type: 'tableCell', attrs: { borderTop: true, borderRight: true, borderBottom: true, borderLeft: true, borderWidth: 1 }, content: [{ type: 'paragraph', content: [{ type: 'text', text: texte, marks: [{ type: 'bold' }] }] }] } }
function ligne(cells: JSONContent[]): JSONContent { return { type: 'tableRow', content: cells } }

/** La Page de démonstration du prototype F (un document Tiptap unique, tables). */
export function pageDemoF(): JSONContent {
  return {
    type: 'doc',
    content: [
      titre('Le climat change, les territoires s’adaptent'),
      {
        type: 'paragraph',
        content: [
          { type: 'text', text: 'La température moyenne a augmenté de ' }, gras('1,7 °C'), { type: 'text', text: ' depuis 1950.' },
          { type: 'hardBreak' }, { type: 'text', text: 'Les étés sont plus secs, les hivers moins froids.' },
        ],
      },
      // un paragraphe centré
      p('Les épisodes extrêmes deviennent plus fréquents ; les communes s’adaptent.', { textAlign: 'center' }),
      // 2 colonnes : texte + cellule encadrée (remplissage + bordure)
      {
        type: 'table', content: [ligne([
          cellule([p('Un texte dans une cellule sans bordure, sans remplissage.')], { borderTop: false, borderRight: false, borderBottom: false, borderLeft: false }),
          cellule([titre('Ce que montrent les données', 3), p('Cellule encadrée : remplissage + bordure.')], {
            background: 'var(--cahier-encadre-fond)', borderTop: true, borderRight: true, borderBottom: true, borderLeft: true,
            borderColor: 'var(--cahier-encadre-bordure)', borderWidth: 1,
          }),
        ])],
      },
      // figure pleine largeur
      { type: 'figure', attrs: { titre: 'Nuage de points', note: 'Figure — carte de démonstration, sans lecture réelle.', largeur: 'pleine' } },
      // 2 colonnes : cellule remplie bordée (deux paragraphes) + texte
      {
        type: 'table', content: [ligne([
          cellule([p('Premier paragraphe de la cellule.'), p('Second paragraphe de la cellule.')], {
            background: 'var(--cahier-encadre-fond)', borderTop: true, borderRight: true, borderBottom: true, borderLeft: true,
            borderColor: 'var(--cahier-encadre-bordure)', borderWidth: 1, verticalAlign: 'middle',
          }),
          cellule([p('Un texte libre à côté de la cellule encadrée.')], { borderTop: false, borderRight: false, borderBottom: false, borderLeft: false }),
        ])],
      },
      // petite table de données bordée ; première ligne en gras (formatage texte), pas de th
      {
        type: 'table', content: [
          ligne([entete('Territoire'), entete('Indicateur')]),
          ligne([cellule([p('Rennes')], { borderTop: false, borderRight: false, borderBottom: false, borderLeft: false }), cellule([p('+1,7 °C')], { borderTop: false, borderRight: false, borderBottom: false, borderLeft: false })]),
          ligne([cellule([p('Nantes')], { borderTop: false, borderRight: false, borderBottom: false, borderLeft: false }), cellule([p('+1,5 °C')], { borderTop: false, borderRight: false, borderBottom: false, borderLeft: false })]),
        ],
      },
    ],
  }
}
