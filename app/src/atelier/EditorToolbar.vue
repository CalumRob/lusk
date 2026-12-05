<script setup lang="ts">
import { computed, ref } from 'vue'
import { Bold, Italic, Underline, List, ListOrdered, Undo2, Redo2, Table as TableIcon, ChartScatter, Combine, Split, Trash2, PaintBucket, Square, AlignVerticalJustifyStart, AlignVerticalJustifyCenter, AlignVerticalJustifyEnd } from 'lucide-vue-next'
import type { Editor } from '@tiptap/core'
import { PALETTE_COULEURS } from './editorSchema'
import { ALIGNEMENTS_VERTICAUX_CELLULE, PADDINGS_CELLULE } from '@/cahier/document'

const props = defineProps<{
  editor: Editor
  inTable: boolean
  canUndo: boolean
  canRedo: boolean
  isBold: boolean
  isItalic: boolean
  isUnderline: boolean
  isBullet: boolean
  isOrdered: boolean
}>()
const emit = defineEmits<{
bold: []; italic: []; underline: []; bullet: []; ordered: []; undo: []; redo: []; table: [rows: number, cols: number]
  addRowBefore: []; addRowAfter: []; deleteRow: []
  addColumnBefore: []; addColumnAfter: []; deleteColumn: []
  mergeCells: []; splitCell: []; scinderColonnes: []; scinderLignes: []; deleteTable: []
  setCell: [name: string, value: unknown]
  insertFigure: []
}>()

const ouvert = ref('')
const rows = ref(2)
const cols = ref(2)
function basculer(n: string) { ouvert.value = ouvert.value === n ? '' : n }
function pick(action: () => void) { action(); ouvert.value = '' }

type CellAttrs = Record<string, unknown>
function selectedCellAttrs(): CellAttrs[] {
  const ed = props.editor
  if (!ed) return []
  const sel = ed.state.selection as unknown as { forEachCell?: (fn: (node: { attrs?: CellAttrs }) => void) => void; $from: { depth: number; node: (d: number) => { type: { name: string }; attrs?: CellAttrs } } }
  const out: CellAttrs[] = []
  if (typeof sel.forEachCell === 'function') {
    sel.forEachCell((node) => out.push((node.attrs ?? {}) as CellAttrs))
    return out
  }
  for (let d = sel.$from.depth; d > 0; d--) {
    const node = sel.$from.node(d)
    if (node.type.name === 'tableCell' || node.type.name === 'tableHeader') { out.push((node.attrs ?? {}) as CellAttrs); break }
  }
  return out
}

const cellBorderState = computed(() => {
  // depend on selection/editor state
  void props.editor?.state?.selection
  const all = selectedCellAttrs()
  const sides = ['borderTop', 'borderRight', 'borderBottom', 'borderLeft'] as const
  const out = {} as Record<(typeof sides)[number], boolean | 'mixed'>
  for (const s of sides) {
    if (all.length === 0) { out[s] = true; continue }
    const vals = all.map(a => a[s] !== false)
    const allTrue = vals.every(Boolean)
    const allFalse = vals.every(v => !v)
    out[s] = allTrue ? true : allFalse ? false : 'mixed'
  }
  return out
})

const cellPadding = computed(() => {
  void props.editor?.state?.selection
  const all = selectedCellAttrs()
  if (all.length === 0) return 'normal'
  const v = String(all[0].padding ?? 'normal')
  return all.every(a => String(a.padding ?? 'normal') === v) ? v : ''
})

const cellVAlign = computed(() => {
  void props.editor?.state?.selection
  const all = selectedCellAttrs()
  if (all.length === 0) return 'top'
  const v = String(all[0].verticalAlign ?? 'top')
  return all.every(a => String(a.verticalAlign ?? 'top') === v) ? v : ''
})

const borderWidth = computed(() => {
  void props.editor?.state?.selection
  const all = selectedCellAttrs()
  if (all.length === 0) return 1
  const v = Number(all[0].borderWidth ?? 1)
  return all.every(a => Number(a.borderWidth ?? 1) === v) ? v : 1
})

const borderColor = computed(() => {
  void props.editor?.state?.selection
  const all = selectedCellAttrs()
  if (all.length === 0) return null
  const v = (all[0].borderColor ?? null) as string | null
  return all.every(a => (a.borderColor ?? null) === v) ? v : null
})

function onBorderSide(side: 'borderTop' | 'borderRight' | 'borderBottom' | 'borderLeft', ev: Event) {
  emit('setCell', side, (ev.target as HTMLInputElement).checked)
}

const paddingLabels: Record<string, string> = { none: 'Aucune', small: 'Petite', normal: 'Normale' }
const vAlignLabels: Record<string, string> = { top: 'Haut', middle: 'Milieu', bottom: 'Bas' }
</script>

<template>
  <div class="ed-toolbar" role="toolbar" aria-label="Mise en forme" @keydown.escape="ouvert = ''">
    <div class="ed-toolbar__main">
      <div class="ed-group">
        <button type="button" class="ed-btn" :aria-pressed="isBold" title="Gras" aria-label="Gras" @mousedown.prevent @click="emit('bold')"><Bold :size="16" /></button>
        <button type="button" class="ed-btn" :aria-pressed="isItalic" title="Italique" aria-label="Italique" @mousedown.prevent @click="emit('italic')"><Italic :size="16" /></button>
        <button type="button" class="ed-btn" :aria-pressed="isUnderline" title="Souligner" aria-label="Souligner" @mousedown.prevent @click="emit('underline')"><Underline :size="16" /></button>
      </div>
      <div class="ed-group">
        <button type="button" class="ed-btn" :aria-pressed="isBullet" title="Liste à puces" aria-label="Liste à puces" @mousedown.prevent @click="emit('bullet')"><List :size="16" /></button>
        <button type="button" class="ed-btn" :aria-pressed="isOrdered" title="Liste numérotée" aria-label="Liste numérotée" @mousedown.prevent @click="emit('ordered')"><ListOrdered :size="16" /></button>
      </div>
      <div class="ed-group">
        <button type="button" class="ed-btn" title="Insérer une figure" aria-label="Insérer une figure" @mousedown.prevent @click="emit('insertFigure')"><ChartScatter :size="16" /></button>
        <span class="ed-picker">
          <button type="button" class="ed-btn" :disabled="inTable" :aria-pressed="ouvert === 'table'" title="Insérer un tableau" aria-label="Insérer un tableau" @mousedown.prevent @click="basculer('table')"><TableIcon :size="16" /></button>
          <div v-if="ouvert === 'table'" class="ed-pop" role="group" aria-label="Insérer un tableau">
            <label class="ed-pop__row">Lignes <input type="number" min="1" max="10" v-model.number="rows" /></label>
            <label class="ed-pop__row">Colonnes <input type="number" min="1" max="10" v-model.number="cols" /></label>
            <button type="button" class="ed-btn ed-btn--text" @mousedown.prevent @click="pick(() => emit('table', rows, cols))">Insérer</button>
          </div>
        </span>
      </div>
      <div class="ed-group">
        <button type="button" class="ed-btn" :disabled="!canUndo" title="Annuler" aria-label="Annuler" @mousedown.prevent @click="emit('undo')"><Undo2 :size="16" /></button>
        <button type="button" class="ed-btn" :disabled="!canRedo" title="Rétablir" aria-label="Rétablir" @mousedown.prevent @click="emit('redo')"><Redo2 :size="16" /></button>
      </div>
    </div>

    <div v-if="inTable" class="ed-toolbar__context" role="group" aria-label="Tableau">
      <span class="ed-context-label">Tableau</span>
      <div class="ed-group">
        <button type="button" class="ed-btn ed-btn--text" title="Ajouter une ligne avant" aria-label="Ajouter une ligne avant" @mousedown.prevent @click="emit('addRowBefore')">+ ligne ↑</button>
        <button type="button" class="ed-btn ed-btn--text" title="Ajouter une ligne après" aria-label="Ajouter une ligne après" @mousedown.prevent @click="emit('addRowAfter')">+ ligne ↓</button>
        <button type="button" class="ed-btn ed-btn--text" title="Supprimer la ligne" aria-label="Supprimer la ligne" @mousedown.prevent @click="emit('deleteRow')">Suppr. ligne</button>
      </div>
      <div class="ed-group">
        <button type="button" class="ed-btn ed-btn--text" title="Ajouter une colonne avant" aria-label="Ajouter une colonne avant" @mousedown.prevent @click="emit('addColumnBefore')">+ col. ←</button>
        <button type="button" class="ed-btn ed-btn--text" title="Ajouter une colonne après" aria-label="Ajouter une colonne après" @mousedown.prevent @click="emit('addColumnAfter')">+ col. →</button>
        <button type="button" class="ed-btn ed-btn--text" title="Supprimer la colonne" aria-label="Supprimer la colonne" @mousedown.prevent @click="emit('deleteColumn')">Suppr. col.</button>
      </div>
      <div class="ed-group">
        <button type="button" class="ed-btn ed-btn--text" title="Fusionner les cellules" aria-label="Fusionner les cellules" @mousedown.prevent @click="emit('mergeCells')"><Combine :size="14" /> Fusionner</button>
        <button type="button" class="ed-btn ed-btn--text" title="Scinder en colonnes" aria-label="Scinder en colonnes" @mousedown.prevent @click="emit('scinderColonnes')"><Split :size="14" /> Scinder colonnes</button>
        <button type="button" class="ed-btn ed-btn--text" title="Scinder en lignes" aria-label="Scinder en lignes" @mousedown.prevent @click="emit('scinderLignes')"><Split :size="14" /> Scinder lignes</button>
        <button type="button" class="ed-btn ed-btn--text" title="Annuler la fusion" aria-label="Annuler la fusion" @mousedown.prevent @click="emit('splitCell')">Annuler la fusion</button>
      </div>
      <div class="ed-group">
        <span class="ed-picker">
          <button type="button" class="ed-btn ed-btn--text" title="Remplissage" aria-label="Remplissage" :aria-pressed="ouvert === 'fill'" @mousedown.prevent @click="basculer('fill')"><PaintBucket :size="14" /> Remplissage</button>
          <div v-if="ouvert === 'fill'" class="ed-pop ed-pop--colors" role="group" aria-label="Remplissage">
            <button v-for="c in PALETTE_COULEURS" :key="c.value" type="button" class="ed-swatch" :style="{ background: c.value }" :title="c.label" :aria-label="c.label" @mousedown.prevent @click="pick(() => emit('setCell', 'background', c.value))" />
            <button type="button" class="ed-btn ed-btn--text" @mousedown.prevent @click="pick(() => emit('setCell', 'background', null))">Aucune</button>
          </div>
        </span>
        <span class="ed-picker">
          <button type="button" class="ed-btn ed-btn--text" title="Bordure" aria-label="Bordure" :aria-pressed="ouvert === 'border'" @mousedown.prevent @click="basculer('border')"><Square :size="14" /> Bordure</button>
          <div v-if="ouvert === 'border'" class="ed-pop ed-pop--border" role="group" aria-label="Bordure">
            <div class="ed-pop__row ed-pop__row--wrap">
              <label><input type="checkbox" :checked="cellBorderState.borderTop === true" :indeterminate="cellBorderState.borderTop === 'mixed'" @change="onBorderSide('borderTop', $event)" /> Haut</label>
              <label><input type="checkbox" :checked="cellBorderState.borderRight === true" :indeterminate="cellBorderState.borderRight === 'mixed'" @change="onBorderSide('borderRight', $event)" /> Droite</label>
              <label><input type="checkbox" :checked="cellBorderState.borderBottom === true" :indeterminate="cellBorderState.borderBottom === 'mixed'" @change="onBorderSide('borderBottom', $event)" /> Bas</label>
              <label><input type="checkbox" :checked="cellBorderState.borderLeft === true" :indeterminate="cellBorderState.borderLeft === 'mixed'" @change="onBorderSide('borderLeft', $event)" /> Gauche</label>
            </div>
            <div class="ed-swatches">
              <button v-for="c in PALETTE_COULEURS" :key="c.value" type="button" class="ed-swatch" :style="{ background: c.value, outline: borderColor === c.value ? '2px solid var(--accent-primary, #b3261e)' : 'none' }" :title="c.label" :aria-label="`Couleur de bordure : ${c.label}`" @mousedown.prevent @click="emit('setCell', 'borderColor', c.value)" />
            </div>
            <label class="ed-pop__row">Largeur <input type="number" min="1" max="3" :value="borderWidth" @change="emit('setCell', 'borderWidth', Number(($event.target as HTMLInputElement).value))" /></label>
            <button type="button" class="ed-btn ed-btn--text" @mousedown.prevent @click="pick(() => { emit('setCell','borderTop',false); emit('setCell','borderRight',false); emit('setCell','borderBottom',false); emit('setCell','borderLeft',false) })">Aucune bordure</button>
          </div>
        </span>
        <span class="ed-picker">
          <button type="button" class="ed-btn ed-btn--text" title="Marge intérieure" aria-label="Marge intérieure" :aria-pressed="ouvert === 'padding'" @mousedown.prevent @click="basculer('padding')">Marge</button>
          <div v-if="ouvert === 'padding'" class="ed-pop" role="group" aria-label="Marge intérieure">
            <button v-for="p in PADDINGS_CELLULE" :key="p" type="button" class="ed-btn ed-btn--text" :aria-pressed="cellPadding === p" @mousedown.prevent @click="pick(() => emit('setCell', 'padding', p))">{{ paddingLabels[p] ?? p }}</button>
          </div>
        </span>
        <span class="ed-picker">
          <button type="button" class="ed-btn ed-btn--text" title="Alignement vertical" aria-label="Alignement vertical" :aria-pressed="ouvert === 'valign'" @mousedown.prevent @click="basculer('valign')">Align. vertical</button>
          <div v-if="ouvert === 'valign'" class="ed-pop" role="group" aria-label="Alignement vertical">
            <button v-for="a in ALIGNEMENTS_VERTICAUX_CELLULE" :key="a" type="button" class="ed-btn ed-btn--text" :aria-pressed="cellVAlign === a" @mousedown.prevent @click="pick(() => emit('setCell', 'verticalAlign', a))">
              <AlignVerticalJustifyStart v-if="a === 'top'" :size="14" />
              <AlignVerticalJustifyCenter v-else-if="a === 'middle'" :size="14" />
              <AlignVerticalJustifyEnd v-else :size="14" />
              {{ vAlignLabels[a] ?? a }}
            </button>
          </div>
        </span>
        <button type="button" class="ed-btn ed-btn--text ed-btn--danger" title="Supprimer le tableau" aria-label="Supprimer le tableau" @mousedown.prevent @click="emit('deleteTable')"><Trash2 :size="14" /> Supprimer</button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.ed-toolbar { display: grid; gap: 8px; padding: 10px; background: var(--editorial-paper, var(--paper, #fff)); border: 1px solid var(--editorial-page-border-color, #ddd); box-sizing: border-box; width: 100%; color: var(--editorial-ink, var(--ink, #1b1b1b)); }
.ed-toolbar__main, .ed-toolbar__context { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.ed-toolbar__context { border-top: 1px solid var(--editorial-page-border-color, #ddd); padding-top: 8px; }
.ed-context-label { font-size: 12px; font-weight: 700; color: var(--editorial-muted, var(--muted, #666)); }
.ed-group { display: inline-flex; flex-wrap: wrap; align-items: center; gap: 4px; }
.ed-btn { min-height: 32px; min-width: 32px; padding: 0 6px; display: inline-flex; align-items: center; justify-content: center; gap: 4px; border: 1px solid transparent; background: transparent; color: inherit; cursor: pointer; font: inherit; font-size: 13px; }
.ed-btn:hover { background: color-mix(in srgb, var(--editorial-ink, #000) 6%, transparent); }
.ed-btn[aria-pressed="true"] { background: color-mix(in srgb, var(--accent-primary, #b3261e) 12%, transparent); border-color: color-mix(in srgb, var(--accent-primary, #b3261e) 30%, transparent); }
.ed-btn:disabled { opacity: 0.45; cursor: default; }
.ed-btn--text { min-width: auto; padding: 0 8px; }
.ed-btn--danger { color: var(--red, #b3261e); }
.ed-picker { position: relative; display: inline-flex; }
.ed-pop { position: absolute; top: 100%; left: 0; z-index: 30; margin-top: 4px; padding: 8px; background: var(--editorial-paper, #fff); border: 1px solid var(--editorial-page-border-color, #ddd); display: grid; gap: 8px; min-width: 180px; box-shadow: 0 4px 12px rgba(0,0,0,.08); }
.ed-pop__row { display: flex; align-items: center; gap: 8px; font-size: 13px; }
.ed-pop__row--wrap { flex-wrap: wrap; }
.ed-pop__row input[type="number"] { width: 56px; }
.ed-swatches { display: flex; flex-wrap: wrap; gap: 4px; }
.ed-swatch { width: 22px; height: 22px; border: 1px solid var(--editorial-page-border-color, #ddd); padding: 0; cursor: pointer; }
@media (max-width: 760px) {
  .ed-toolbar { border-left: 0; border-right: 0; border-bottom: 0; overflow-x: auto; overflow-y: hidden; -webkit-overflow-scrolling: touch; display: flex; flex-wrap: nowrap; align-items: center; gap: 8px; max-height: 56px; }
  .ed-toolbar__main, .ed-toolbar__context { flex-wrap: nowrap; flex: 0 0 auto; }
  .ed-group { flex-wrap: nowrap; flex: 0 0 auto; }
  .ed-btn { min-height: 44px; min-width: 44px; }
  .ed-pop { position: fixed; bottom: 56px; left: 8px; right: 8px; top: auto; max-height: 33vh; overflow: auto; }
}
</style>
