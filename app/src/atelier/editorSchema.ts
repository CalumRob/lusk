/**
 * Tiptap extensions for the Cahier document (ADR-0052). This module imports
 * Tiptap/ProseMirror and must ONLY be loaded by the Modifier editor (never the
 * Aperçu renderer). The allowed schema is defined by `@/cahier/document`.
 */
import { Extension, Node, mergeAttributes } from '@tiptap/core'
import type { Extensions } from '@tiptap/core'
import { VueNodeViewRenderer } from '@tiptap/vue-3'
import StarterKit from '@tiptap/starter-kit'
import Underline from '@tiptap/extension-underline'
import { Table } from '@tiptap/extension-table'
import { TableRow } from '@tiptap/extension-table-row'
import { TableCell } from '@tiptap/extension-table-cell'
import { TableHeader } from '@tiptap/extension-table-header'
import { TableMap, addColumn, addRow } from 'prosemirror-tables'
import type { EditorState, Transaction } from '@tiptap/pm/state'

import {
  ALIGNEMENTS_VERTICAUX_CELLULE,
  DEFAUTS_CELLULE,
  NIVEAUX_TITRE as NIVEAUX_TITRE_DOC,
  NOMS_MARQUES,
  PADDINGS_CELLULE,
  styleDeCellule,
} from '@/cahier/document'

import FigureNodeView from './FigureNodeView.vue'

export const NIVEAUX_TITRE = NIVEAUX_TITRE_DOC

export interface EntreePalette { label: string; value: string }
export const PALETTE_COULEURS: readonly EntreePalette[] = [
  { label: 'Encre', value: 'var(--editorial-ink, var(--ink))' },
  { label: 'Atténué', value: 'var(--editorial-muted, var(--muted))' },
  { label: 'Accent', value: 'var(--editorial-margin, var(--red))' },
  { label: 'Papier', value: 'var(--editorial-paper, var(--paper))' },
  { label: 'Papier profond', value: 'var(--editorial-paper-deep, var(--paper-deep))' },
]

export type PaddingCell = (typeof PADDINGS_CELLULE)[number]
export type VAlignCell = (typeof ALIGNEMENTS_VERTICAUX_CELLULE)[number]
export { PADDINGS_CELLULE, ALIGNEMENTS_VERTICAUX_CELLULE, NOMS_MARQUES }

const CELL_ATTRS = {
  background: { default: DEFAUTS_CELLULE.background as string | null },
  borderTop: { default: DEFAUTS_CELLULE.borderTop },
  borderRight: { default: DEFAUTS_CELLULE.borderRight },
  borderBottom: { default: DEFAUTS_CELLULE.borderBottom },
  borderLeft: { default: DEFAUTS_CELLULE.borderLeft },
  borderColor: { default: DEFAUTS_CELLULE.borderColor as string | null },
  borderWidth: { default: DEFAUTS_CELLULE.borderWidth },
  padding: { default: DEFAUTS_CELLULE.padding as PaddingCell },
  verticalAlign: { default: DEFAUTS_CELLULE.verticalAlign as VAlignCell },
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

export const TableCellExt = TableCell.extend({ addAttributes() { return { ...withoutAlign(this.parent?.()), ...CELL_ATTRS } }, renderHTML: renderCell('td') })
export const TableHeaderExt = TableHeader.extend({ addAttributes() { return { ...withoutAlign(this.parent?.()), ...CELL_ATTRS } }, renderHTML: renderCell('th') })

export const FigureNode = Node.create({
  name: 'figure',
  group: 'block',
  atom: true,
  draggable: true,
  selectable: true,
  addAttributes() { return { spec: { default: null }, width: { default: 'full' } } },
  parseHTML() { return [{ tag: 'figure[data-cahier-figure]' }] },
  renderHTML({ HTMLAttributes }) { return ['figure', mergeAttributes(HTMLAttributes, { 'data-cahier-figure': '', 'data-largeur': String(HTMLAttributes.width ?? 'full') }), 0] },
  addNodeView() { return VueNodeViewRenderer(FigureNodeView) },
})

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    cahierTable: {
      scinderColonnes: () => ReturnType
      scinderLignes: () => ReturnType
    }
  }
}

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

export const TableExt = Table.extend({
  renderHTML({ node, HTMLAttributes }) {
    let hasHeader = false
    node.forEach((row) => row.forEach((cell) => { if (cell.type.name === 'tableHeader') hasHeader = true }))
    const attrs: Record<string, unknown> = { ...HTMLAttributes }
    if (!hasHeader) attrs.role = 'presentation'
    return ['table', attrs, 0]
  },
})

export const CommandesTable = Extension.create({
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

export function extensionsCahier(): Extensions {
  return [
    StarterKit.configure({
      blockquote: false, code: false, codeBlock: false, strike: false, horizontalRule: false, dropcursor: false,
      link: false,
      underline: false,
      heading: { levels: [...NIVEAUX_TITRE] },
    }),
    Underline,
    FigureNode,
    TableExt.configure({ resizable: true, allowTableNodeSelection: true, cellMinWidth: 48 }),
    TableRow,
    TableCellExt,
    TableHeaderExt,
    CommandesTable,
  ]
}

export function dansTableau(editor: { isActive: (n: string) => boolean }): boolean { return editor.isActive('table') }
