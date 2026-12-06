<script setup lang="ts">
/**
 * Tiptap editor for one Cahier Page (Modifier mode). Imports Tiptap - must be
 * lazy-loaded so Aperçu never pulls Tiptap into its path.
 */
import { computed, inject, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { EditorContent, useEditor } from '@tiptap/vue-3'
import type { Editor, JSONContent } from '@tiptap/core'
import { Fragment } from '@tiptap/pm/model'
import type { Mark, Node as PMNode, Slice } from '@tiptap/pm/model'

import EditorToolbar from './EditorToolbar.vue'
import { extensionsCahier, dansTableau } from './editorSchema'
import { composeFigure } from '@/cahier/figure/grammar'
import type { FigureContext } from './FigureNodeView.vue'
import { NOMS_MARQUES, NOMS_NOEUDS, nextFigureId, type CahierDocument } from '@/cahier/document'
import type { CahierFigureSpec } from '@/cahier/figure/types'
import { sanitizePastedHtml } from './pasteSanitize'
import './cahierDoc.css'

export interface DocumentEditorExpose {
  insertFigure: (spec: CahierFigureSpec) => void
  editor: import('vue').ShallowRef<Editor | undefined>
  isPhone: import('vue').Ref<boolean>
  toolbarState: import('vue').ComputedRef<any>
  toolbarActions: any
}

const props = defineProps<{
  modelValue: CahierDocument
  editable: boolean
}>()
const emit = defineEmits<{
  'update:modelValue': [doc: CahierDocument]
  'insert-figure-request': []
  'editor-ready': [editor: Editor]
}>()

const isPhone = ref(false)
let mq: MediaQueryList | null = null
function syncPhone() { isPhone.value = typeof window !== 'undefined' && window.matchMedia('(max-width: 760px)').matches }
onMounted(() => { mq = window.matchMedia('(max-width: 760px)'); syncPhone(); mq.addEventListener('change', syncPhone) })
onBeforeUnmount(() => { mq?.removeEventListener('change', syncPhone) })

const ALLOWED_NODE_NAMES = new Set<string>(NOMS_NOEUDS)
const ALLOWED_MARK_NAMES = new Set<string>(NOMS_MARQUES)

function fragmentToArray(fragment: Fragment): PMNode[] { const a: PMNode[] = []; fragment.forEach((n) => a.push(n)); return a }

function filterFragment(fragment: Fragment): Fragment {
  const nodes: PMNode[] = []
  fragment.forEach((node) => {
    if (!ALLOWED_NODE_NAMES.has(node.type.name)) {
      if (node.isText) { nodes.push(node); return }
      if (node.content.size > 0) nodes.push(...fragmentToArray(filterFragment(node.content)))
      return
    }
    const marks = node.marks.filter((m: Mark) => ALLOWED_MARK_NAMES.has(m.type.name))
    const content = node.content.size > 0 ? filterFragment(node.content) : node.content
    let out = marks.length === node.marks.length ? node : node.mark(marks)
    if (out.content !== content) out = out.copy(content)
    nodes.push(out)
  })
  return Fragment.fromArray(nodes)
}

function filterSlice(slice: Slice): Slice {
  return new (slice.constructor as new (content: Fragment, openStart: number, openEnd: number) => Slice)(filterFragment(slice.content), slice.openStart, slice.openEnd)
}

const editor = useEditor({
  content: props.modelValue as JSONContent,
  extensions: extensionsCahier(),
  editable: props.editable,
  autofocus: props.editable ? 'end' : false,
  editorProps: {
    attributes: { class: 'cahier-doc', 'aria-label': 'Page du cahier' },
    transformPastedHTML(html: string) {
      return sanitizePastedHtml(html)
    },
    transformPasted(slice: Slice) {
      return filterSlice(slice)
    },
  },
  onUpdate: ({ editor: ed }) => { emit('update:modelValue', ed.getJSON() as CahierDocument) },
})

watch(() => props.editable, (v) => { editor.value?.setEditable(v) })
watch(() => props.modelValue, (v) => {
  const ed = editor.value
  if (!ed) return
  const current = JSON.stringify(ed.getJSON())
  const next = JSON.stringify(v)
  if (current !== next) ed.commands.setContent(v as JSONContent, { emitUpdate: false })
})

onBeforeUnmount(() => { editor.value?.destroy() })

function chain() { return editor.value?.chain().focus() }

const inTable = computed(() => (editor.value ? dansTableau(editor.value) : false))
const canUndo = computed(() => editor.value?.can().undo() ?? false)
const canRedo = computed(() => editor.value?.can().redo() ?? false)
const isBold = computed(() => editor.value?.isActive('bold') ?? false)
const isItalic = computed(() => editor.value?.isActive('italic') ?? false)
const isUnderline = computed(() => editor.value?.isActive('underline') ?? false)
const isBullet = computed(() => editor.value?.isActive('bulletList') ?? false)
const isOrdered = computed(() => editor.value?.isActive('orderedList') ?? false)
const textColor = computed(() => (editor.value?.getAttributes('textStyle')?.color as string | null) ?? null)
const highlightColor = computed(() => (editor.value?.getAttributes('highlight')?.color as string | null) ?? null)
const fontSize = computed(() => (editor.value?.getAttributes('textStyle')?.fontSize as string | null) ?? null)
const fontFamily = computed(() => (editor.value?.getAttributes('textStyle')?.fontFamily as string | null) ?? null)
const textAlign = computed(() => {
  const ed = editor.value
  if (!ed) return 'left'
  const attrs = ['paragraph', 'heading', 'figureTitle', 'figureSubtitle', 'figureAxisX', 'figureAxisY', 'figureLegend', 'figureSource']
    .map((t) => (ed.getAttributes(t) as any)?.textAlign)
    .find((v) => v)
  return String(attrs || 'left')
})
const figureCtx = inject<FigureContext | null>('cahierFigureContext', null)
const figureSettingsOpen = ref(false)
if (figureCtx) (figureCtx as any).figureSettingsOpen = figureSettingsOpen
function findFigureSelection(ed: any): { node: any; pos: number } | null {
  const sel = ed?.state?.selection as any
  if (!sel) return null
  if (sel.node?.type?.name === 'figure') return { node: sel.node, pos: sel.from }
  const $from = sel.$from
  if (!$from) return null
  for (let d = $from.depth; d > 0; d--) {
    const node = $from.node(d)
    if (node.type.name === 'figure') return { node, pos: $from.before(d) }
  }
  return null
}
const isFigure = computed(() => {
  const ed = editor.value
  if (!ed) return false
  return Boolean(findFigureSelection(ed))
})
const figureAttrs = computed(() => {
  const ed = editor.value
  if (!ed) return null
  return (findFigureSelection(ed)?.node?.attrs ?? null) as Record<string, unknown> | null
})
const figureBuilderOpen = ref(false)
watch(isFigure, (v) => { if (!v) { figureBuilderOpen.value = false; figureSettingsOpen.value = false } })
const figureMarkColor = computed(() => {
  const spec = (figureAttrs.value as any)?.spec
  return spec?.colours?.mark ?? null
})
const figureCategories = computed(() => {
  const spec = (figureAttrs.value as any)?.spec
  if (!spec || !spec.encodings?.colour || !figureCtx) return [] as Array<{ key: string; label: string; color: string }>
  try {
    const model = composeFigure({
      spec,
      reference: (figureCtx.reference.value ?? []) as any,
      cohorts: (figureCtx.cohorts.value ?? []) as any,
      discovery: (figureCtx.discovery.value ?? []) as any,
    }) as any
    // try model colour domain/palette
    const colour = model?.colour
    const domain = Array.isArray(colour?.domain) ? colour.domain : []
    const palette = Array.isArray(colour?.palette) ? colour.palette : []
    let labels: string[] = domain.map((v: unknown) => String(v))
    // fallback: distinct values from cohort rows for the colour cell
    if (!labels.length) {
      const cell = spec.encodings.colour
      const cohorts = (figureCtx.cohorts.value ?? []) as any[]
      const match = cohorts.find((c: any) => c?.cell?.resource === cell.resource && JSON.stringify(c?.cell?.coordinates ?? {}) === JSON.stringify(cell.coordinates ?? {}))
      const rows = Array.isArray(match?.rows) ? match.rows : []
      const vals = rows.map((r: any) => r?.value).filter((v: any) => v !== null && v !== undefined) as unknown[]
      const uniq: string[] = [...new Set(vals.map((v: any) => String(v)))] as string[]
      labels = uniq
    }
    // final fallback: if colour encoding exists but no data, show the encoding's own label as a single category
    if (!labels.length) {
      const res = ((figureCtx.discovery.value ?? []) as any[]).find((r: any) => r.resource_id === spec.encodings.colour.resource)
      labels = [res?.label ?? spec.encodings.colour.resource]
    }
    return labels.map((label: string, i: number) => ({
      key: String(label),
      label: String(label),
      color: spec?.colours?.categories?.[String(label)] ?? palette[i % Math.max(1, palette.length)] ?? ['#57726f','#b36a5e','#6aa0a0','#c2a13d','#7a6a9a','#5f8f6a'][i % 6],
    }))
  } catch {
    return [] as Array<{ key: string; label: string; color: string }>
  }
})

function insertTable(rows: number, cols: number) { if (editor.value?.isActive('table')) return; chain()?.insertTable({ rows, cols, withHeaderRow: false }).run() }
function insertFigure(spec: CahierFigureSpec) {
  chain()?.insertContent({
    type: 'figure',
    attrs: { spec, id: nextFigureId() },
    content: [
      { type: 'figureTitle', attrs: { textAlign: 'left' } },
      { type: 'figureSubtitle', attrs: { textAlign: 'left' } },
      { type: 'figureAxisX', attrs: { textAlign: 'left' } },
      { type: 'figureAxisY', attrs: { textAlign: 'left' } },
      { type: 'figureLegend', attrs: { textAlign: 'left' } },
      { type: 'figureSource', attrs: { textAlign: 'left' } },
    ],
  }).run()
}
function insertImage() { chain()?.insertContent({ type: 'image', attrs: { src: null, alt: '', width: 'full' } }).run() }

function setFontSizePx(px: number) {
  const clamped = Math.max(10, Math.min(72, Math.round(px)))
  ;(editor.value?.chain().focus() as any).setFontSize(`${clamped}px`).run()
}
function stepFontSize(delta: number) {
  const current = String(fontSize.value || '').trim()
  const m = current.match(/^(\d+(?:\.\d+)?)px$/)
  const base = m ? Number(m[1]) : 16
  setFontSizePx(base + delta)
}

const toolbarState = computed(() => ({
  editor: editor.value,
  inTable: inTable.value,
  canUndo: canUndo.value,
  canRedo: canRedo.value,
  isBold: isBold.value,
  isItalic: isItalic.value,
  isUnderline: isUnderline.value,
  isBullet: isBullet.value,
  isOrdered: isOrdered.value,
  textColor: textColor.value,
  highlightColor: highlightColor.value,
  fontSize: fontSize.value,
  fontFamily: fontFamily.value,
  textAlign: textAlign.value,
  isFigure: isFigure.value,
  figureAttrs: figureAttrs.value,
  figureMarkColor: figureMarkColor.value,
  figureCategories: figureCategories.value,
  figureBuilderOpen: figureBuilderOpen.value,
  figureSpec: ((figureAttrs.value as any)?.spec ?? null),
  figureSettingsOpen: figureSettingsOpen.value,
}))

const toolbarActions = {
  bold: () => chain()?.toggleBold().run(),
  italic: () => chain()?.toggleItalic().run(),
  underline: () => chain()?.toggleUnderline().run(),
  bullet: () => chain()?.toggleBulletList().run(),
  ordered: () => chain()?.toggleOrderedList().run(),
  undo: () => chain()?.undo().run(),
  redo: () => chain()?.redo().run(),
  table: (rows: number, cols: number) => insertTable(rows, cols),
  addRowBefore: () => chain()?.addRowBefore().run(),
  addRowAfter: () => chain()?.addRowAfter().run(),
  deleteRow: () => chain()?.deleteRow().run(),
  addColumnBefore: () => chain()?.addColumnBefore().run(),
  addColumnAfter: () => chain()?.addColumnAfter().run(),
  deleteColumn: () => chain()?.deleteColumn().run(),
  mergeCells: () => chain()?.mergeCells().run(),
  splitCell: () => chain()?.splitCell().run(),
  scinderColonnes: () => (chain() as any)?.scinderColonnes().run(),
  scinderLignes: () => (chain() as any)?.scinderLignes().run(),
  deleteTable: () => chain()?.deleteTable().run(),
  setCell: (name: string, value: unknown) => editor.value?.chain().focus().setCellAttribute(name, value).run(),
  insertFigure: () => emit('insert-figure-request'),
  insertImage: () => insertImage(),
  setTextColor: (color: string | null) => (editor.value?.chain().focus() as any).setTextColor(color).run(),
  setHighlight: (color: string | null) => (editor.value?.chain().focus() as any).setHighlight(color).run(),
  setFontSize: (px: number) => setFontSizePx(px),
  stepFontSize: (delta: number) => stepFontSize(delta),
  setFontFamily: (family: string | null) => (editor.value?.chain().focus() as any).setFontFamily(family).run(),
  setTextAlign: (align: string) => (editor.value?.chain().focus() as any).setTextAlign(align).run(),
  setFigureAttr: (name: string, value: unknown) => {
    const ed = editor.value as any
    if (!ed) return
    const found = findFigureSelection(ed)
    if (!found) return
    const tr = ed.state.tr.setNodeMarkup(found.pos, undefined, { ...found.node.attrs, [name]: value })
    ed.view.dispatch(tr)
  },
  setFigureMarkColor: (color: string | null) => {
    const ed = editor.value as any
    if (!ed) return
    const found = findFigureSelection(ed)
    if (!found) return
    const spec = { ...(found.node.attrs?.spec ?? {}) }
    const colours = { ...(spec.colours ?? {}) }
    if (color) colours.mark = color
    else delete colours.mark
    if (Object.keys(colours).length === 0) delete spec.colours
    else spec.colours = colours
    ed.view.dispatch(ed.state.tr.setNodeMarkup(found.pos, undefined, { ...found.node.attrs, spec }))
  },
  setFigureCategoryColor: (key: string, color: string | null) => {
    const ed = editor.value as any
    if (!ed) return
    const found = findFigureSelection(ed)
    if (!found) return
    const spec = { ...(found.node.attrs?.spec ?? {}) }
    const colours = { ...(spec.colours ?? {}) }
    const categories = { ...(colours.categories ?? {}) }
    if (color) categories[key] = color
    else delete categories[key]
    if (Object.keys(categories).length === 0) delete colours.categories
    else colours.categories = categories
    if (Object.keys(colours).length === 0) delete spec.colours
    else spec.colours = colours
    ed.view.dispatch(ed.state.tr.setNodeMarkup(found.pos, undefined, { ...found.node.attrs, spec }))
  },
  editFigure: () => { figureBuilderOpen.value = !figureBuilderOpen.value },
  toggleFigureSettings: () => { figureSettingsOpen.value = !figureSettingsOpen.value },
  setFigureDisplay: (key: string, value: boolean) => {
    const ed = editor.value as any
    if (!ed) return
    const found = findFigureSelection(ed)
    if (!found) return
    const spec = { ...(found.node.attrs?.spec ?? {}) }
    spec.display = { ...(spec.display ?? { title: true, subtitle: true, axisTitles: true, legend: true, sources: true }), [key]: value }
    ed.view.dispatch(ed.state.tr.setNodeMarkup(found.pos, undefined, { ...found.node.attrs, spec }))
  },
  closeFigureBuilder: () => { figureBuilderOpen.value = false },
  applyFigureSpec: (spec: unknown) => {
    const ed = editor.value as any
    if (!ed) return
    const found = findFigureSelection(ed)
    if (!found) return
    ed.view.dispatch(ed.state.tr.setNodeMarkup(found.pos, undefined, { ...found.node.attrs, spec }))
    figureBuilderOpen.value = false
  },
  removeFigure: () => {
    const ed = editor.value as any
    if (!ed) return
    const found = findFigureSelection(ed)
    if (!found) return
    const tr = ed.state.tr.delete(found.pos, found.pos + found.node.nodeSize)
    ed.view.dispatch(tr)
  },
}

defineExpose({ insertFigure, editor, isPhone, toolbarState, toolbarActions })
</script>

<template>
  <div class="cahier-editor">
    <div class="cahier-doc-root">
      <EditorContent v-if="editor" :editor="editor" />
    </div>
    <div v-if="editable && editor && isPhone" class="cahier-editor__mobile-bar">
      <EditorToolbar
        :editor="editor"
        :in-table="inTable"
        :can-undo="canUndo"
        :can-redo="canRedo"
        :is-bold="isBold"
        :is-italic="isItalic"
        :is-underline="isUnderline"
        :is-bullet="isBullet"
        :is-ordered="isOrdered"
        :text-color="textColor"
        :highlight-color="highlightColor"
        :font-size="fontSize"
        :font-family="fontFamily"
        :text-align="textAlign"
        :is-figure="isFigure"
        :figure-attrs="figureAttrs"
        :figure-mark-color="figureMarkColor"
        :figure-categories="figureCategories"
        :figure-settings-open="figureSettingsOpen"
        @bold="toolbarActions.bold()"
        @italic="toolbarActions.italic()"
        @underline="toolbarActions.underline()"
        @bullet="toolbarActions.bullet()"
        @ordered="toolbarActions.ordered()"
        @undo="toolbarActions.undo()"
        @redo="toolbarActions.redo()"
        @table="(r,c) => toolbarActions.table(r,c)"
        @add-row-before="toolbarActions.addRowBefore()"
        @add-row-after="toolbarActions.addRowAfter()"
        @delete-row="toolbarActions.deleteRow()"
        @add-column-before="toolbarActions.addColumnBefore()"
        @add-column-after="toolbarActions.addColumnAfter()"
        @delete-column="toolbarActions.deleteColumn()"
        @merge-cells="toolbarActions.mergeCells()"
        @split-cell="toolbarActions.splitCell()"
        @scinder-colonnes="toolbarActions.scinderColonnes()"
        @scinder-lignes="toolbarActions.scinderLignes()"
        @delete-table="toolbarActions.deleteTable()"
        @set-cell="(name: string, value: unknown) => toolbarActions.setCell(name, value)"
        @insert-figure="toolbarActions.insertFigure()"
        @insert-image="toolbarActions.insertImage()"
        @set-text-color="(v) => toolbarActions.setTextColor(v)"
        @set-highlight="(v) => toolbarActions.setHighlight(v)"
        @step-font-size="(d) => toolbarActions.stepFontSize(d)"
        @set-font-size="(v) => toolbarActions.setFontSize(v)"
        @set-font-family="(v) => toolbarActions.setFontFamily(v)"
        @set-text-align="(v) => toolbarActions.setTextAlign(v)"
        @set-figure-attr="(name: string, value: unknown) => toolbarActions.setFigureAttr(name, value)"
        @set-figure-mark-color="(v: string | null) => toolbarActions.setFigureMarkColor(v)"
        @set-figure-category-color="(key: string, v: string | null) => toolbarActions.setFigureCategoryColor(key, v)"
        @edit-figure="() => toolbarActions.editFigure()"
        @remove-figure="() => toolbarActions.removeFigure()"
        @toggle-figure-settings="() => toolbarActions.toggleFigureSettings()"
        @set-figure-display="(k: string, v: boolean) => toolbarActions.setFigureDisplay(k, v)"
      />
    </div>
  </div>
</template>

<style scoped>
.cahier-doc-root { min-width: 0; }
.cahier-editor :deep(.ProseMirror) { outline: none; }
.cahier-editor :deep(.ProseMirror .selectedCell::after) { content: ''; position: absolute; inset: 0; background: color-mix(in srgb, var(--accent-primary) 14%, transparent); pointer-events: none; }
.cahier-editor :deep(.ProseMirror .column-resize-handle) { position: absolute; right: -2px; top: 0; bottom: -2px; width: 4px; background-color: var(--accent-primary, #b3261e); pointer-events: none; }
.cahier-editor :deep(.ProseMirror.resize-cursor) { cursor: col-resize; }
.cahier-editor :deep(.ProseMirror .ProseMirror-selectednode) { outline: 2px solid var(--accent-primary, #b3261e); outline-offset: 2px; }
@media (max-width: 760px) {
  .cahier-editor__mobile-bar { position: fixed; bottom: 0; left: 0; right: 0; z-index: 120; overflow-x: auto; overflow-y: hidden; -webkit-overflow-scrolling: touch; }
  .cahier-editor__mobile-bar :deep(.ed-toolbar) { flex-wrap: nowrap; min-width: max-content; }
  .cahier-editor__mobile-bar :deep(.ed-toolbar__main),
  .cahier-editor__mobile-bar :deep(.ed-toolbar__context) { flex-wrap: nowrap; }
  .cahier-editor { padding-bottom: 72px; }
}
</style>
