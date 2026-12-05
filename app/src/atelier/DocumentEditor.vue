<script setup lang="ts">
/**
 * Tiptap editor for one Cahier Page (Modifier mode). Imports Tiptap - must be
 * lazy-loaded so Aperçu never pulls Tiptap into its path.
 */
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { EditorContent, useEditor } from '@tiptap/vue-3'
import type { JSONContent } from '@tiptap/core'

import EditorToolbar from './EditorToolbar.vue'
import { extensionsCahier, dansTableau } from './editorSchema'
import type { CahierDocument } from '@/cahier/document'

const props = defineProps<{
  modelValue: CahierDocument
  editable: boolean
}>()
const emit = defineEmits<{
  'update:modelValue': [doc: CahierDocument]
  'insert-figure-request': []
  'editor-ready': [editor: any]
}>()

const isPhone = ref(false)
let mq: MediaQueryList | null = null
function syncPhone() { isPhone.value = typeof window !== 'undefined' && window.matchMedia('(max-width: 760px)').matches }
onMounted(() => { mq = window.matchMedia('(max-width: 760px)'); syncPhone(); mq.addEventListener('change', syncPhone) })
onBeforeUnmount(() => { mq?.removeEventListener('change', syncPhone) })

const editor = useEditor({
  content: props.modelValue as JSONContent,
  extensions: extensionsCahier() as any,
  editable: props.editable,
  autofocus: props.editable ? 'end' : false,
  editorProps: {
    attributes: { class: 'cahier-editor__prose', 'aria-label': 'Page du cahier' },
    transformPastedHTML(html: string) {
      return html
        .replace(/<a\b[^>]*>/gi, '').replace(/<\/a>/gi, '')
        .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
        .replace(/<img\b[^>]*>/gi, '')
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

function insertTable(rows: number, cols: number) { if (editor.value?.isActive('table')) return; chain()?.insertTable({ rows, cols, withHeaderRow: false }).run() }
function insertFigure(spec: unknown) { chain()?.insertContent({ type: 'figure', attrs: { spec } }).run() }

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
  scinderColonnes: () => (editor.value as any)?.chain().focus().scinderColonnes().run(),
  scinderLignes: () => (editor.value as any)?.chain().focus().scinderLignes().run(),
  deleteTable: () => chain()?.deleteTable().run(),
  setCell: (name: string, value: unknown) => (editor.value as any)?.chain().focus().setCellAttribute(name, value).run(),
  insertFigure: () => emit('insert-figure-request'),
}

defineExpose({ insertFigure, editor, isPhone, toolbarState, toolbarActions })
</script>

<template>
  <div class="cahier-editor">
    <div class="cahier-editor__page">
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
      />
    </div>
  </div>
</template>

<style scoped>
.cahier-editor__page { min-width: 0; }
.cahier-editor :deep(.ProseMirror) { outline: none; white-space: pre-wrap; overflow-wrap: anywhere; word-break: break-word; font-size: var(--cahier-font-size, 1rem); line-height: var(--cahier-line-height, 1.55); color: inherit; min-width: 0; }
.cahier-editor :deep(.ProseMirror > * + *) { margin-top: 12px; }
.cahier-editor :deep(.ProseMirror p), .cahier-editor :deep(.ProseMirror h2), .cahier-editor :deep(.ProseMirror h3), .cahier-editor :deep(.ProseMirror ul), .cahier-editor :deep(.ProseMirror ol), .cahier-editor :deep(.ProseMirror figure) { margin: 0; }
.cahier-editor :deep(.ProseMirror h2) { font-size: 1.4rem; line-height: 1.25; }
.cahier-editor :deep(.ProseMirror h3) { font-size: 1.15rem; line-height: 1.25; }
.cahier-editor :deep(.ProseMirror ul), .cahier-editor :deep(.ProseMirror ol) { padding-inline-start: 1.4em; }
.cahier-editor :deep(.ProseMirror table) { border-collapse: collapse; border-spacing: 0; table-layout: fixed; width: 100%; max-width: 100%; min-width: 0; margin: 0; }
.cahier-editor :deep(.ProseMirror table td), .cahier-editor :deep(.ProseMirror table th) { min-width: 0; overflow-wrap: anywhere; word-break: break-word; position: relative; }
.cahier-editor :deep(.ProseMirror table th) { font-weight: 700; text-align: left; }
.cahier-editor :deep(.ProseMirror .selectedCell::after) { content: ''; position: absolute; inset: 0; background: color-mix(in srgb, var(--accent-primary) 14%, transparent); pointer-events: none; }
.cahier-editor :deep(.ProseMirror .column-resize-handle) { position: absolute; right: -2px; top: 0; bottom: -2px; width: 4px; background-color: var(--accent-primary, #b3261e); pointer-events: none; }
.cahier-editor :deep(.ProseMirror.resize-cursor) { cursor: col-resize; }
.cahier-editor :deep(.cahier-figure-node) { margin: 0; }
.cahier-editor :deep(.ProseMirror .ProseMirror-selectednode) { outline: 2px solid var(--accent-primary, #b3261e); outline-offset: 2px; }
@media (max-width: 760px) {
  .cahier-editor__mobile-bar { position: fixed; bottom: 0; left: 0; right: 0; z-index: 120; overflow-x: auto; overflow-y: hidden; -webkit-overflow-scrolling: touch; }
  .cahier-editor__mobile-bar :deep(.ed-toolbar) { flex-wrap: nowrap; min-width: max-content; }
  .cahier-editor__mobile-bar :deep(.ed-toolbar__main),
  .cahier-editor__mobile-bar :deep(.ed-toolbar__context) { flex-wrap: nowrap; }
  .cahier-editor { padding-bottom: 72px; }
}
</style>
