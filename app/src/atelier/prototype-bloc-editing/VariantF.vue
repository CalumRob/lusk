<script setup lang="ts">
/**
 * PROTOTYPE — jetable. Variante F — **document Tiptap simple**. Aucun chrome
 * par bloc ; **une barre d'outils unique** (slot sommaire sur desktop ;
 * défilable horizontalement au téléphone) + barre contextuelle. Modèle
 * canonique : **JSON Tiptap par Page** (`docsF`). Modifier / Aperçu.
 */
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { EditorContent, useEditor } from '@tiptap/vue-3'
import type { Editor, JSONContent } from '@tiptap/core'

import PrototypeStatePanel from './PrototypeStatePanel.vue'
import ProtoFToolbar, { type EtatBarreF } from './ProtoFToolbar.vue'
import { brancherActionsModeE, modeParentE, peutAnnulerE, peutRetablirE } from './modeE'
import { extensionsF, pageDemoF, dansTableau, type PaddingCell, type VAlignCell } from './modeleF'
import { sauverPage, docsF } from './protoF'
import './variantF.css'

const props = defineProps<{ pageId?: string }>()
const pid = computed(() => props.pageId || 'page')

const isPhone = ref(typeof window !== 'undefined' && window.matchMedia('(max-width: 760px)').matches)
const apercu = computed(() => modeParentE.value === 'apercu')
const modifier = computed(() => !apercu.value)

const etat = ref<EtatBarreF>({
  bold: false, italic: false, underline: false, h2: false, h3: false, bulletList: false, orderedList: false,
  align: 'left', color: '', fontSize: '', highlight: '', inTable: false, figureSelectionnee: false,
  cell: { background: '', borderColor: '', borderTop: false, borderRight: false, borderBottom: false, borderLeft: false, borderWidth: 1, padding: 'normal', verticalAlign: 'top' },
  undo: false, redo: false, dansTableauC: false,
})

function rafraichir(ed: Editor): void {
  peutAnnulerE.value = ed.can().undo(); peutRetablirE.value = ed.can().redo()
  const cellAttrs = ed.getAttributes('tableCell') as Record<string, unknown>
  const align = (ed.getAttributes('paragraph').textAlign as string) || (ed.getAttributes('heading').textAlign as string) || 'left'
  etat.value = {
    bold: ed.isActive('bold'), italic: ed.isActive('italic'), underline: ed.isActive('underline'),
    h2: ed.isActive('heading', { level: 2 }), h3: ed.isActive('heading', { level: 3 }),
    bulletList: ed.isActive('bulletList'), orderedList: ed.isActive('orderedList'),
    align, color: (ed.getAttributes('textStyle').color as string) || '', fontSize: (ed.getAttributes('textStyle').fontSize as string) || '',
    highlight: (ed.getAttributes('highlight').color as string) || '',
    inTable: dansTableau(ed), figureSelectionnee: ed.isActive('figure'),
    cell: {
      background: (cellAttrs.background as string) || '', borderTop: !!cellAttrs.borderTop, borderRight: !!cellAttrs.borderRight, borderBottom: !!cellAttrs.borderBottom, borderLeft: !!cellAttrs.borderLeft,
      borderColor: (cellAttrs.borderColor as string) || '', borderWidth: Number(cellAttrs.borderWidth) || 1, padding: (cellAttrs.padding as PaddingCell) || 'normal', verticalAlign: (cellAttrs.verticalAlign as VAlignCell) || 'top',
    },
    undo: peutAnnulerE.value, redo: peutRetablirE.value, dansTableauC: dansTableau(ed),
  }
}

const editor = useEditor({
  content: (docsF[pid.value] ?? pageDemoF()), extensions: extensionsF() as never[], editable: true,
  editorProps: { attributes: { class: 'proto-f__prose', 'aria-label': 'Page du Cahier' } },
  onUpdate: ({ editor: ed }) => { sauverPage(pid.value, ed.getJSON()); rafraichir(ed) }, // JSON par Page à chaque update
  onSelectionUpdate: ({ editor: ed }) => rafraichir(ed),
  onFocus: ({ editor: ed }) => rafraichir(ed),
  onBlur: ({ editor: ed }) => rafraichir(ed),
})

watch(apercu, (val) => { editor.value?.setEditable(!val); void nextTick(() => editor.value && rafraichir(editor.value)) })
watch(editor, (ed) => { if (ed) rafraichir(ed) })

const ed = () => editor.value
function annuler(): void { ed()?.commands.undo() }
function retablir(): void { ed()?.commands.redo() }
function chaine() { return ed()?.chain().focus() }

function setStyle(style: string): void { if (style === 'h2') chaine()?.toggleHeading({ level: 2 }).run(); else if (style === 'h3') chaine()?.toggleHeading({ level: 3 }).run(); else chaine()?.setNode('paragraph').run() }
function bold(): void { chaine()?.toggleBold().run() }
function italic(): void { chaine()?.toggleItalic().run() }
function underline(): void { chaine()?.toggleUnderline().run() }
function bullet(): void { chaine()?.toggleBulletList().run() }
function ordered(): void { chaine()?.toggleOrderedList().run() }
function setColor(c: string): void { chaine()?.setColor(c).run() }
function unsetColor(): void { chaine()?.unsetColor().run() }
function setSize(s: string): void { chaine()?.setFontSize(s).run() }
function unsetSize(): void { chaine()?.unsetFontSize().run() }
function setAlign(a: string): void { chaine()?.setTextAlign(a).run() }
function setHighlight(c: string): void { chaine()?.setHighlight({ color: c }).run() }
function unsetHighlight(): void { chaine()?.unsetHighlight().run() }
function insererFigure(): void { chaine()?.insertContent({ type: 'figure' }).run() }
function figureDelete(): void { chaine()?.deleteSelection().run() }
function figureLargeur(l: string): void { chaine()?.updateAttributes('figure', { largeur: l }).run() }

function insererTable(rows: number, cols: number, withHeaderRow: boolean): void { if (ed()?.isActive('table')) return; chaine()?.insertTable({ rows, cols, withHeaderRow }).run() } // pas de table imbriquée
function addRowBefore(): void { chaine()?.addRowBefore().run() }
function addRowAfter(): void { chaine()?.addRowAfter().run() }
function deleteRow(): void { chaine()?.deleteRow().run() }
function addColumnBefore(): void { chaine()?.addColumnBefore().run() }
function addColumnAfter(): void { chaine()?.addColumnAfter().run() }
function deleteColumn(): void { chaine()?.deleteColumn().run() }
function mergeCells(): void { chaine()?.mergeCells().run() }
function splitCell(): void { chaine()?.splitCell().run() }
function deleteTable(): void { chaine()?.deleteTable().run() }
function toggleHeaderRow(): void { chaine()?.toggleHeaderRow().run() }
function setCell(name: string, value: unknown): void { chaine()?.setCellAttribute(name, value).run() }
function cadreCell(): void {
  const c = ed(); if (!c) return
  const chain = c.chain().focus()
  chain.setCellAttribute('background', 'var(--cahier-encadre-fond)').setCellAttribute('borderColor', 'var(--cahier-encadre-bordure)').setCellAttribute('borderWidth', 1)
  chain.setCellAttribute('borderTop', true).setCellAttribute('borderRight', true).setCellAttribute('borderBottom', true).setCellAttribute('borderLeft', true).setCellAttribute('padding', 'normal').run()
}
function retirerCell(): void { const c = ed(); if (!c) return; const chain = c.chain().focus(); chain.setCellAttribute('background', null).setCellAttribute('borderTop', false).setCellAttribute('borderRight', false).setCellAttribute('borderBottom', false).setCellAttribute('borderLeft', false).run() }

function reinitialiser(): void { const doc = pageDemoF(); sauverPage(pid.value, doc); editor.value?.commands.setContent(doc, { emitUpdate: true }) }

function surToucheGlobale(event: KeyboardEvent): void {
  if (modeParentE.value !== 'modifier') return
  const cible = event.target as HTMLElement | null; if (cible?.isContentEditable) return
  const tag = cible?.tagName; if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return
  const commande = event.ctrlKey || event.metaKey
  if (commande && (event.key === 'z' || event.key === 'Z')) { event.preventDefault(); if (event.shiftKey) retablir(); else annuler() }
  else if (commande && (event.key === 'y' || event.key === 'Y')) { event.preventDefault(); retablir() }
}
let mq: MediaQueryList | null = null;
function syncPhone(): void { isPhone.value = !!mq?.matches }
onMounted(() => {
  brancherActionsModeE({ annuler, retablir }); window.addEventListener('keydown', surToucheGlobale, true);
  mq = window.matchMedia('(max-width: 760px)'); syncPhone(); mq.addEventListener('change', syncPhone);
})
onBeforeUnmount(() => { brancherActionsModeE({ annuler: () => {}, retablir: () => {} }); window.removeEventListener('keydown', surToucheGlobale, true) })

function modelF(): string[] { const doc = editor.value?.getJSON() ?? docsF[pid.value] ?? { type: 'doc' }; const lignes: string[] = []; const compter = (n: JSONContent, p = 0): void => { lignes.push(`${'  '.repeat(p)}${n.type}`); n.content?.forEach((c) => compter(c, p + 1)) }; compter(doc); return lignes }
</script>

<template>
  <div class="proto proto-f" :class="{ 'proto-f--apercu': apercu, 'proto-f--modifier': modifier }">
<div class="proto-f__toolbar-host">
      <Teleport v-if="modifier && editor" to="#proto-f-toolbar-slot" :defer="true" :disabled="isPhone">
        <ProtoFToolbar :editor="editor" :etat="etat"
          @style="setStyle" @bold="bold" @italic="italic" @underline="underline" @bullet="bullet" @ordered="ordered"
          @color="setColor" @uncolor="unsetColor" @size="setSize" @unsize="unsetSize" @align="setAlign"
          @highlight="setHighlight" @unhighlight="unsetHighlight" @figure="insererFigure" @table="insererTable"
          @undo="annuler" @redo="retablir"
          @add-row-before="addRowBefore" @add-row-after="addRowAfter" @delete-row="deleteRow"
          @add-column-before="addColumnBefore" @add-column-after="addColumnAfter" @delete-column="deleteColumn"
          @merge-cells="mergeCells" @split-cell="splitCell" @toggle-header-row="toggleHeaderRow" @delete-table="deleteTable" @set-cell="setCell"
          @cadre-cell="cadreCell" @retirer-cell="retirerCell" @figure-largeur="figureLargeur" @figure-delete="figureDelete" />
      </Teleport>
    </div>

    <div class="proto-f__page">
      <EditorContent v-if="editor" :editor="editor" />
      <PrototypeStatePanel v-if="modifier" :model="modelF()" @reinitialiser="reinitialiser" />
    </div>
  </div>
</template>
