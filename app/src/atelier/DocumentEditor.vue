<script setup lang="ts">
/**
 * Tiptap editor for one Cahier Page (Modifier mode). Imports Tiptap — must be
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
  mode: 'apercu' | 'modifier'
}>()
const emit = defineEmits<{
  'update:modelValue': [doc: CahierDocument]
  'insert-figure-request': []
  'update:mode': [mode: 'apercu' | 'modifier']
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
  if (current !== next) ed.commands.setContent(v as JSONContent, false)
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
const isH2 = computed(() => editor.value?.isActive('heading', { level: 2 }) ?? false)
const isH3 = computed(() => editor.value?.isActive('heading', { level: 3 }) ?? false)

function insertTable(rows: number, cols: number) { if (editor.value?.isActive('table')) return; chain()?.insertTable({ rows, cols, withHeaderRow: false }).run() }
function insertFigure(spec: unknown) { chain()?.insertContent({ type: 'figure', attrs: { spec } }).run() }

defineExpose({ insertFigure, editor })
</script>

<template>
  <div class="cahier-editor">
    <Teleport v-if="editable && editor && !isPhone" to="#atelier-toolbox-slot">
      <EditorToolbar
        :editor="editor"
        :mode="mode"
        :in-table="inTable"
        :can-undo="canUndo"
        :can-redo="canRedo"
        :is-bold="isBold"
        :is-italic="isItalic"
        :is-underline="isUnderline"
        :is-bullet="isBullet"
        :is-ordered="isOrdered"
        :is-h2="isH2"
        :is-h3="isH3"
        @update:mode="emit('update:mode', $event)"
        @bold="chain()?.toggleBold().run()"
        @italic="chain()?.toggleItalic().run()"
        @underline="chain()?.toggleUnderline().run()"
        @bullet="chain()?.toggleBulletList().run()"
        @ordered="chain()?.toggleOrderedList().run()"
        @h2="chain()?.toggleHeading({ level: 2 }).run()"
        @h3="chain()?.toggleHeading({ level: 3 }).run()"
        @undo="chain()?.undo().run()"
        @redo="chain()?.redo().run()"
        @table="insertTable"
        @add-row-before="chain()?.addRowBefore().run()"
        @add-row-after="chain()?.addRowAfter().run()"
        @delete-row="chain()?.deleteRow().run()"
        @add-column-before="chain()?.addColumnBefore().run()"
        @add-column-after="chain()?.addColumnAfter().run()"
        @delete-column="chain()?.deleteColumn().run()"
        @merge-cells="chain()?.mergeCells().run()"
        @split-cell="chain()?.splitCell().run()"
        @scinder-colonnes="(editor as any)?.chain().focus().scinderColonnes().run()"
        @scinder-lignes="(editor as any)?.chain().focus().scinderLignes().run()"
        @delete-table="chain()?.deleteTable().run()"
        @set-cell="(name: string, value: unknown) => (editor as any)?.chain().focus().setCellAttribute(name, value).run()"
        @insert-figure="emit('insert-figure-request')"
      />
    </Teleport>
    <div class="cahier-editor__page">
      <EditorContent v-if="editor" :editor="editor" />
    </div>
    <div v-if="editable && editor && isPhone" class="cahier-editor__mobile-bar">
      <EditorToolbar
        :editor="editor"
        :mode="mode"
        :in-table="inTable"
        :can-undo="canUndo"
        :can-redo="canRedo"
        :is-bold="isBold"
        :is-italic="isItalic"
        :is-underline="isUnderline"
        :is-bullet="isBullet"
        :is-ordered="isOrdered"
        :is-h2="isH2"
        :is-h3="isH3"
        @update:mode="emit('update:mode', $event)"
        @bold="chain()?.toggleBold().run()"
        @italic="chain()?.toggleItalic().run()"
        @underline="chain()?.toggleUnderline().run()"
        @bullet="chain()?.toggleBulletList().run()"
        @ordered="chain()?.toggleOrderedList().run()"
        @h2="chain()?.toggleHeading({ level: 2 }).run()"
        @h3="chain()?.toggleHeading({ level: 3 }).run()"
        @undo="chain()?.undo().run()"
        @redo="chain()?.redo().run()"
        @table="insertTable"
        @add-row-before="chain()?.addRowBefore().run()"
        @add-row-after="chain()?.addRowAfter().run()"
        @delete-row="chain()?.deleteRow().run()"
        @add-column-before="chain()?.addColumnBefore().run()"
        @add-column-after="chain()?.addColumnAfter().run()"
        @delete-column="chain()?.deleteColumn().run()"
        @merge-cells="chain()?.mergeCells().run()"
        @split-cell="chain()?.splitCell().run()"
        @scinder-colonnes="(editor as any)?.chain().focus().scinderColonnes().run()"
        @scinder-lignes="(editor as any)?.chain().focus().scinderLignes().run()"
        @delete-table="chain()?.deleteTable().run()"
        @set-cell="(name: string, value: unknown) => (editor as any)?.chain().focus().setCellAttribute(name, value).run()"
        @insert-figure="emit('insert-figure-request')"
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
  .cahier-editor__mobile-bar { position: fixed; bottom: 0; left: 0; right: 0; z-index: 120; }
  .cahier-editor { padding-bottom: 72px; }
}
</style>
