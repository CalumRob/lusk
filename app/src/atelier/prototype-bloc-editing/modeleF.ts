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
import { Node, getSchema, type JSONContent } from '@tiptap/core'
import { VueNodeViewRenderer } from '@tiptap/vue-3'
import StarterKit from '@tiptap/starter-kit'
import { TextStyle, Color, FontSize } from '@tiptap/extension-text-style'
import TextAlign from '@tiptap/extension-text-align'
import Highlight from '@tiptap/extension-highlight'
import Underline from '@tiptap/extension-underline'
import { Table, TableCell, TableHeader, TableRow, TableView } from '@tiptap/extension-table'

import FigureNodeView from './FigureNodeView.vue'
import { SlashF } from './slashF'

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
  borderTop: { default: false },
  borderRight: { default: false },
  borderBottom: { default: false },
  borderLeft: { default: false },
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
    // `role=presentation` pour une table de mise en page (sans en-tête, sans
    // cellule remplie/bordée) ; une table avec ligne d'en-tête reste une table
    // de données. Pas de cellule d'en-tête dans une table de mise en page.
    let hasHeader = false
    let decorated = false
    node.forEach((row) => row.forEach((cell) => {
      if (cell.type.name === 'tableHeader') hasHeader = true
      
      
    }))
    const attrs: Record<string, unknown> = { ...HTMLAttributes }
    if (!hasHeader && !decorated) attrs.role = 'presentation'
    return ['table', attrs, 0]
  },
})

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
    // styles de texte (MIT @tiptap/extension-text-style + text-align + highlight)
    TextStyle,
    Color,
    FontSize,
    TextAlign.configure({ types: ['heading', 'paragraph'], alignments: ['left', 'center', 'right', 'justify'], defaultAlignment: 'left' }),
    Highlight.configure({ multicolor: true }),
    Underline,
    // tables (MIT @tiptap/extension-table / prosemirror-tables)
    TableF.configure({ resizable: true, allowTableNodeSelection: true, cellMinWidth: 48 }),
    TableRow,
    TableCellF,
    TableHeaderF,
    SlashF,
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
function entete(texte: string): JSONContent { return { type: 'tableHeader', attrs: {}, content: [p(texte)] } }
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
      // 2 colonnes sans bordure : texte + cellule « Cadre »
      {
        type: 'table', content: [ligne([
          cellule([p('Un texte dans une cellule sans bordure, sans remplissage.')]),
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
          cellule([p('Un texte libre à côté de la cellule encadrée.')]),
        ])],
      },
      // petite vraie table de données avec ligne d'en-tête
      {
        type: 'table', content: [
          ligne([entete('Territoire'), entete('Indicateur')]),
          ligne([cellule([p('Rennes')], {}), cellule([p('+1,7 °C')], {})]),
          ligne([cellule([p('Nantes')], {}), cellule([p('+1,5 °C')], {})]),
        ],
      },
    ],
  }
}
