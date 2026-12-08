<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import {
  AlignCenter, AlignJustify, AlignLeft, AlignRight,
  AlignVerticalJustifyCenter, AlignVerticalJustifyEnd, AlignVerticalJustifyStart,
  Baseline, Bold, ChartScatter, ChevronDown, ChevronRight, Columns3, Combine, Database, Eye, Highlighter, Image as ImageIcon,
  Italic, LayoutGrid, List, ListOrdered, Minus, PaintBucket, Palette, PanelBottom, PanelLeft, PanelRight, PanelTop,
  Plus, Redo2, Rows3, Split, Square, Table as TableIcon, Trash2, Underline, Undo2,
} from 'lucide-vue-next'
import type { Editor } from '@tiptap/core'
import type { FigureDisplay, FigureEncoding } from '@/cahier/figure/types'
import { FIGURE_ENCODINGS } from '@/cahier/figure/types'
import { celluleLabel } from '@/atelier/celluleLabels'
import {
  FIGURE_AUCUNE_LABEL, FIGURE_CHOISIR_LABEL, FIGURE_CLASSES_LABEL, FIGURE_CONTINU_LABEL,
  FIGURE_ECHELLE_COULEUR_LABEL, FIGURE_ECHELLE_DIVERGENTE_LABEL, FIGURE_ECHELLE_SEQUENTIELLE_LABEL,
  FIGURE_CLASSES_NOMBRE_LABEL, FIGURE_RENDU_LABEL, FIGURE_TEINTES_LABEL, FIGURE_TEINTE_BAS_LABEL,
  FIGURE_TEINTE_DEBUT_LABEL, FIGURE_TEINTE_FIN_LABEL, FIGURE_TEINTE_HAUT_LABEL, FIGURE_TEINTE_MILIEU_LABEL,
  FIGURE_ENCODING_COURT_LABELS, FIGURE_MILIEU_LABEL, FIGURE_MILIEU_VALEUR_LABEL, FIGURE_MILIEU_ZERO_LABEL,
  FIGURE_SECTION_AFFICHER_LABEL, FIGURE_SECTION_COULEURS_LABEL,
  FIGURE_SECTION_DONNEES_LABEL, FIGURE_SECTION_MISE_EN_PAGE_LABEL, FIGURE_VALEUR_SEUIL_LABEL,
} from '@/cahier/content'
import { FIGURE_PREREGLAGES } from '@/cahier/figure/prereglages'
import { GROUPES_COULEURS_PREDEFINIES } from '@/cahier/palettesCouleurs'
const COULEURS_PREDEFINIES = GROUPES_COULEURS_PREDEFINIES.flatMap((g) => g.couleurs)
import { PADDINGS_CELLULE } from '@/cahier/document'
import { POLICES_DECLAREES } from '@/cahier/fonts'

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
  textColor?: string | null
  highlightColor?: string | null
  fontSize?: string | null
  fontFamily?: string | null
  textAlign?: string
  isFigure?: boolean
  figureAttrs?: Record<string, unknown> | null
  figureMarkColor?: string | null
  figureCategories?: Array<{ key: string; label: string; color: string }>
  figureDiscovery?: readonly { resource_id: string; label: string; cellule?: any }[]
}>()
const emit = defineEmits<{
  bold: []; italic: []; underline: []; bullet: []; ordered: []; undo: []; redo: []; table: [rows: number, cols: number]
  addRowBefore: []; addRowAfter: []; deleteRow: []
  addColumnBefore: []; addColumnAfter: []; deleteColumn: []
  mergeCells: []; splitCell: []; scinderColonnes: []; scinderLignes: []; deleteTable: []
  setCell: [name: string, value: unknown]
  insertFigure: []; insertImage: []
  setTextColor: [color: string | null]
  setHighlight: [color: string | null]
  stepFontSize: [delta: number]
  setFontSize: [px: number]
  setFontFamily: [family: string | null]
  setTextAlign: [align: string]
  setFigureAttr: [name: string, value: unknown]
  setFigureMarkColor: [color: string | null]
  setFigureCategoryColor: [key: string, color: string | null]
  setFigureColourScale: [scale: unknown | null]
  editFigure: [encoding?: FigureEncoding]
  removeFigure: []
  setFigureDisplay: [key: keyof FigureDisplay, value: boolean]
}>()

const ouvert = ref('')
const figureSectionsOuvertes = ref<Set<string>>(new Set(['donnees']))
const figurePanelOpen = ref(false)
const categorieOuverte = ref<string | null>(null)
const isPhone = ref(false)
let mediaQuery: MediaQueryList | null = null
function syncPhone() { isPhone.value = typeof window !== 'undefined' && window.matchMedia('(max-width: 760px)').matches }
onMounted(() => { mediaQuery = window.matchMedia('(max-width: 760px)'); syncPhone(); mediaQuery.addEventListener('change', syncPhone) })
onBeforeUnmount(() => mediaQuery?.removeEventListener('change', syncPhone))
const rows = ref(2)
const cols = ref(2)
function basculerFigurePanneau() {
  figurePanelOpen.value = !figurePanelOpen.value
  if (!figurePanelOpen.value) return
  nextTick(() => {
    document.querySelector('[data-cahier-figure]')?.scrollIntoView({ block: 'center', behavior: 'auto' })
  })
}
function basculer(n: string) { ouvert.value = ouvert.value === n ? '' : n }
function basculerSection(n: string) {
  const next = new Set(figureSectionsOuvertes.value)
  if (next.has(n)) next.delete(n); else next.add(n)
  figureSectionsOuvertes.value = next
}
function sectionOuverte(n: string) { return figureSectionsOuvertes.value.has(n) }
function toggle(name: string) { if (ouvert.value === name) { ouvert.value = ''; categorieOuverte.value = null } else { ouvert.value = name; if (name !== 'figureCategory') categorieOuverte.value = null } }
function pick(action: () => void) { action(); ouvert.value = ''; categorieOuverte.value = null }
const figurePrereglageLabel = computed(() => {
  const id = (props.figureAttrs as { spec?: { prereglage?: string } } | null)?.spec?.prereglage
  return FIGURE_PREREGLAGES.find((p) => p.id === id)?.label ?? ''
})

const figureDisplay = computed(() => {
  const spec = (props.figureAttrs as any)?.spec
  const d = spec?.display ?? {}
  return {
    title: d.title !== false,
    subtitle: d.subtitle !== false,
    axisTitles: d.axisTitles !== false,
    legend: d.legend !== false,
    sources: d.sources !== false,
  }
})

const figureSpec = computed(() => ((props.figureAttrs as any)?.spec ?? null) as any)
const figureColourCell = computed(() => figureSpec.value?.encodings?.colour ?? null)
const figureColourScale = computed(() => figureSpec.value?.colours?.scale ?? null)

function defaultSequentialScale() {
  return { kind: 'sequentielle', mode: 'classes', classes: 5, colors: ['var(--surface-tertiary)', 'var(--cahier-theme-strong)'] }
}
function defaultDivergentScale() {
  return { kind: 'divergente', mode: 'classes', classes: 5, colors: ['#4a7a8c', '#f2efe9', '#b35a1f'], center: { kind: 'zero' } }
}
function ensureScale(kind: 'sequentielle' | 'divergente') {
  const cur = figureColourScale.value
  if (cur?.kind === kind) return cur
  return kind === 'divergente' ? defaultDivergentScale() : defaultSequentialScale()
}
function setScaleKind(kind: 'sequentielle' | 'divergente') { emit('setFigureColourScale', ensureScale(kind)) }
function setScaleMode(mode: 'classes' | 'continu') {
  const base = figureColourScale.value ?? defaultSequentialScale()
  emit('setFigureColourScale', { ...base, mode })
}
function setScaleClasses(value: number) {
  const base = figureColourScale.value ?? defaultSequentialScale()
  const classes = Math.max(2, Math.min(9, Math.round(value || 5)))
  emit('setFigureColourScale', { ...base, mode: 'classes', classes })
}
function setScaleColor(index: number, color: string) {
  const base = figureColourScale.value ?? defaultSequentialScale()
  const colors = [...(base.colors ?? [])]
  colors[index] = color
  emit('setFigureColourScale', { ...base, colors })
}
function setScaleCenter(kind: 'zero' | 'value', value?: number) {
  const base = figureColourScale.value ?? defaultDivergentScale()
  if (kind === 'zero') emit('setFigureColourScale', { ...base, kind: 'divergente', center: { kind: 'zero' } })
  else emit('setFigureColourScale', { ...base, kind: 'divergente', center: { kind: 'value', value: Number.isFinite(value as number) ? (value as number) : 0 } })
}
function onScaleCenterValue(ev: Event) {
  const v = Number((ev.target as HTMLInputElement).value)
  if (Number.isFinite(v)) setScaleCenter('value', v)
}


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
const cellBackground = computed(() => {
  void props.editor?.state?.selection
  const all = selectedCellAttrs()
  if (all.length === 0) return null
  const v = (all[0].background ?? null) as string | null
  return all.every(a => (a.background ?? null) === v) ? v : null
})

function onBorderSide(side: 'borderTop' | 'borderRight' | 'borderBottom' | 'borderLeft', ev: Event) {
  emit('setCell', side, (ev.target as HTMLInputElement).checked)
}

const fontSizeLabel = computed(() => {
  const m = String(props.fontSize || '').match(/^(\d+(?:\.\d+)?)px$/)
  return m ? String(Math.round(Number(m[1]))) : '16'
})
function onFontSizeInput(ev: Event) {
  const v = Number((ev.target as HTMLInputElement).value)
  if (Number.isFinite(v) && v > 0) emit('setFontSize', v)
}

function onFontFamilyChange(ev: Event) {
  const v = (ev.target as HTMLSelectElement).value
  emit('setFontFamily', v || null)
}

const paddingLabels: Record<string, string> = { none: 'Aucune', small: 'Petite', normal: 'Normale' }

/** The reader-facing name of an encoding's Cellule, through the one labelling module. */
function encodingLabel(enc: FigureEncoding): string {
  const cell = (props.figureAttrs as any)?.spec?.encodings?.[enc]
  if (!cell) return FIGURE_CHOISIR_LABEL
  const res = (props.figureDiscovery ?? []).find((r) => r.resource_id === cell.resource)
  const lbl = celluleLabel(res as any, cell)
  return [lbl.resourceLabel, ...lbl.coordinateLabels].filter(Boolean).join(' · ') || FIGURE_CHOISIR_LABEL
}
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
        <button type="button" class="ed-btn ed-btn--color" :aria-pressed="ouvert === 'textColor'" title="Couleur du texte" aria-label="Couleur du texte" @mousedown.prevent @click="basculer('textColor')">
          <Baseline :size="16" />
          <span class="ed-color-bar" :style="{ background: textColor || 'currentColor' }"></span>
        </button>
        <button type="button" class="ed-btn ed-btn--color" :aria-pressed="ouvert === 'highlight'" title="Surlignage" aria-label="Surlignage" @mousedown.prevent @click="basculer('highlight')">
          <Highlighter :size="16" />
          <span class="ed-color-bar" :style="{ background: highlightColor || 'transparent', boxShadow: highlightColor ? 'none' : 'inset 0 0 0 1px currentColor' }"></span>
        </button>
      </div>

      <div class="ed-group ed-size" aria-label="Taille du texte">
        <button type="button" class="ed-btn" title="Réduire la taille" aria-label="Réduire la taille" @mousedown.prevent @click="emit('stepFontSize', -1)"><Minus :size="14" /></button>
        <input class="ed-size__input" type="number" min="10" max="72" :value="fontSizeLabel" title="Taille du texte" aria-label="Taille du texte" @change="onFontSizeInput" />
        <button type="button" class="ed-btn" title="Augmenter la taille" aria-label="Augmenter la taille" @mousedown.prevent @click="emit('stepFontSize', 1)"><Plus :size="14" /></button>
      </div>

      <div class="ed-group ed-font" aria-label="Police">
        <select class="ed-font__select" :value="fontFamily ?? ''" title="Police" aria-label="Police" @change="onFontFamilyChange">
          <option value="" :style="{ fontFamily: 'inherit' }">Police</option>
          <option v-for="p in POLICES_DECLAREES" :key="p.id" :value="p.cssValue" :style="{ fontFamily: p.cssValue }">{{ p.label }}</option>
        </select>
      </div>

      <div class="ed-group">
        <button type="button" class="ed-btn" :aria-pressed="(textAlign || 'left') === 'left'" title="Aligner à gauche" aria-label="Aligner à gauche" @mousedown.prevent @click="emit('setTextAlign', 'left')"><AlignLeft :size="16" /></button>
        <button type="button" class="ed-btn" :aria-pressed="textAlign === 'center'" title="Centrer" aria-label="Centrer" @mousedown.prevent @click="emit('setTextAlign', 'center')"><AlignCenter :size="16" /></button>
        <button type="button" class="ed-btn" :aria-pressed="textAlign === 'right'" title="Aligner à droite" aria-label="Aligner à droite" @mousedown.prevent @click="emit('setTextAlign', 'right')"><AlignRight :size="16" /></button>
        <button type="button" class="ed-btn" :aria-pressed="textAlign === 'justify'" title="Justifier" aria-label="Justifier" @mousedown.prevent @click="emit('setTextAlign', 'justify')"><AlignJustify :size="16" /></button>
      </div>

      <div class="ed-group">
        <button type="button" class="ed-btn" :aria-pressed="isBullet" title="Liste à puces" aria-label="Liste à puces" @mousedown.prevent @click="emit('bullet')"><List :size="16" /></button>
        <button type="button" class="ed-btn" :aria-pressed="isOrdered" title="Liste numérotée" aria-label="Liste numérotée" @mousedown.prevent @click="emit('ordered')"><ListOrdered :size="16" /></button>
      </div>

      <div class="ed-group">
        <button type="button" class="ed-btn" title="Insérer une figure" aria-label="Insérer une figure" @mousedown.prevent @click="emit('insertFigure')"><ChartScatter :size="16" /></button>
        <button type="button" class="ed-btn" title="Insérer une image" aria-label="Insérer une image" @mousedown.prevent @click="emit('insertImage')"><ImageIcon :size="16" /></button>
        <button type="button" class="ed-btn" :disabled="inTable" :aria-pressed="ouvert === 'table'" title="Insérer un tableau" aria-label="Insérer un tableau" @mousedown.prevent @click="basculer('table')"><TableIcon :size="16" /></button>
      </div>

      <div class="ed-group">
        <button type="button" class="ed-btn" :disabled="!canUndo" title="Annuler" aria-label="Annuler" @mousedown.prevent @click="emit('undo')"><Undo2 :size="16" /></button>
        <button type="button" class="ed-btn" :disabled="!canRedo" title="Rétablir" aria-label="Rétablir" @mousedown.prevent @click="emit('redo')"><Redo2 :size="16" /></button>
      </div>
    </div>

    <div v-if="isFigure" class="ed-toolbar__context ed-toolbar__context--figure" role="group" aria-label="Figure">
      <div class="ed-figure-head">
        <span v-if="!isPhone" class="ed-context-label">Figure</span>
        <button v-if="isPhone" type="button" class="ed-btn ed-btn--text ed-btn--section" :aria-expanded="figurePanelOpen" @mousedown.prevent @click="basculerFigurePanneau">Figure</button>
        <button type="button" class="ed-btn ed-btn--danger" title="Supprimer la figure" aria-label="Supprimer la figure" @mousedown.prevent @click="emit('removeFigure')"><Trash2 :size="16" /></button>
      </div>

      <div v-if="!isPhone || figurePanelOpen" class="ed-figure-panel">
        <div class="ed-figure-sections">
          <div class="ed-figure-section-wrap">
            <button type="button" class="ed-btn ed-btn--text ed-btn--section" :aria-expanded="sectionOuverte('donnees')" @mousedown.prevent @click="basculerSection('donnees')">
              <Database :size="14" />
              <span class="ed-section-name">{{ FIGURE_SECTION_DONNEES_LABEL }}</span>
              <component :is="sectionOuverte('donnees') ? ChevronDown : ChevronRight" class="ed-section-chevron" :size="14" aria-hidden="true" />
            </button>
            <div v-if="sectionOuverte('donnees')" class="ed-figure-section ed-figure-section--donnees" role="group" :aria-label="FIGURE_SECTION_DONNEES_LABEL">
              <p class="ed-figure-type">{{ figurePrereglageLabel }}</p>
              <button
                v-for="enc in FIGURE_ENCODINGS"
                :key="enc"
                type="button"
                class="ed-figure-row"
                :title="encodingLabel(enc as FigureEncoding)"
                :aria-label="`${FIGURE_ENCODING_COURT_LABELS[enc as FigureEncoding]} : ${encodingLabel(enc as FigureEncoding)}`"
                @mousedown.prevent
                @click="emit('editFigure', enc as FigureEncoding)"
              >
                <span class="ed-figure-row__label">{{ FIGURE_ENCODING_COURT_LABELS[enc as FigureEncoding] }} :</span>
                <span class="ed-figure-row__value">{{ encodingLabel(enc as FigureEncoding) }}</span>
              </button>
            </div>
          </div>

          <div class="ed-figure-section-wrap">
            <button type="button" class="ed-btn ed-btn--text ed-btn--section" :aria-expanded="sectionOuverte('afficher')" @mousedown.prevent @click="basculerSection('afficher')">
              <Eye :size="14" />
              <span class="ed-section-name">{{ FIGURE_SECTION_AFFICHER_LABEL }}</span>
              <component :is="sectionOuverte('afficher') ? ChevronDown : ChevronRight" class="ed-section-chevron" :size="14" aria-hidden="true" />
            </button>
            <div v-if="sectionOuverte('afficher')" class="ed-figure-section" role="group" :aria-label="FIGURE_SECTION_AFFICHER_LABEL">
              <label class="ed-check"><input type="checkbox" :checked="figureDisplay.title" @change="emit('setFigureDisplay', 'title', ($event.target as HTMLInputElement).checked)" /> Titre</label>
              <label class="ed-check"><input type="checkbox" :checked="figureDisplay.subtitle" @change="emit('setFigureDisplay', 'subtitle', ($event.target as HTMLInputElement).checked)" /> Sous-titre</label>
              <label class="ed-check"><input type="checkbox" :checked="figureDisplay.axisTitles" @change="emit('setFigureDisplay', 'axisTitles', ($event.target as HTMLInputElement).checked)" /> Titres des axes</label>
              <label class="ed-check"><input type="checkbox" :checked="figureDisplay.legend" @change="emit('setFigureDisplay', 'legend', ($event.target as HTMLInputElement).checked)" /> Légende</label>
              <label class="ed-check"><input type="checkbox" :checked="figureDisplay.sources" @change="emit('setFigureDisplay', 'sources', ($event.target as HTMLInputElement).checked)" /> Sources</label>
            </div>
          </div>

          <div class="ed-figure-section-wrap">
            <button type="button" class="ed-btn ed-btn--text ed-btn--section" :aria-expanded="sectionOuverte('mise-en-page')" @mousedown.prevent @click="basculerSection('mise-en-page')">
              <LayoutGrid :size="14" />
              <span class="ed-section-name">{{ FIGURE_SECTION_MISE_EN_PAGE_LABEL }}</span>
              <component :is="sectionOuverte('mise-en-page') ? ChevronDown : ChevronRight" class="ed-section-chevron" :size="14" aria-hidden="true" />
            </button>
            <div v-if="sectionOuverte('mise-en-page')" class="ed-figure-section" role="group" :aria-label="FIGURE_SECTION_MISE_EN_PAGE_LABEL">
              <div class="ed-group" aria-label="Largeur">
                <span class="ed-panel__label">Largeur</span>
                <button type="button" class="ed-btn ed-btn--text" :aria-pressed="(figureAttrs?.width ?? 'full') === 'full'" title="Pleine largeur" aria-label="Pleine largeur" @mousedown.prevent @click="emit('setFigureAttr','width','full')">100%</button>
                <button type="button" class="ed-btn ed-btn--text" :aria-pressed="figureAttrs?.width === 'two-thirds'" title="Deux tiers" aria-label="Deux tiers" @mousedown.prevent @click="emit('setFigureAttr','width','two-thirds')">2/3</button>
                <button type="button" class="ed-btn ed-btn--text" :aria-pressed="figureAttrs?.width === 'half'" title="Moitié" aria-label="Moitié" @mousedown.prevent @click="emit('setFigureAttr','width','half')">1/2</button>
                <button type="button" class="ed-btn ed-btn--text" :aria-pressed="figureAttrs?.width === 'third'" title="Tiers" aria-label="Tiers" @mousedown.prevent @click="emit('setFigureAttr','width','third')">1/3</button>
              </div>
              <div class="ed-group" aria-label="Alignement">
                <span class="ed-panel__label">Alignement</span>
                <button type="button" class="ed-btn" :aria-pressed="(figureAttrs?.align ?? 'left') === 'left'" title="Aligner à gauche" aria-label="Aligner la figure à gauche" @mousedown.prevent @click="emit('setFigureAttr','align','left')"><AlignLeft :size="16" /></button>
                <button type="button" class="ed-btn" :aria-pressed="figureAttrs?.align === 'center'" title="Centrer" aria-label="Centrer la figure" @mousedown.prevent @click="emit('setFigureAttr','align','center')"><AlignCenter :size="16" /></button>
                <button type="button" class="ed-btn" :aria-pressed="figureAttrs?.align === 'right'" title="Aligner à droite" aria-label="Aligner la figure à droite" @mousedown.prevent @click="emit('setFigureAttr','align','right')"><AlignRight :size="16" /></button>
              </div>
              <div class="ed-group" aria-label="Hauteur">
                <span class="ed-panel__label">Hauteur</span>
                <button type="button" class="ed-btn ed-btn--text" :aria-pressed="figureAttrs?.height === 'compact'" title="Compacte" aria-label="Hauteur compacte" @mousedown.prevent @click="emit('setFigureAttr','height','compact')">Compacte</button>
                <button type="button" class="ed-btn ed-btn--text" :aria-pressed="(figureAttrs?.height ?? 'normal') === 'normal'" title="Normale" aria-label="Hauteur normale" @mousedown.prevent @click="emit('setFigureAttr','height','normal')">Normale</button>
                <button type="button" class="ed-btn ed-btn--text" :aria-pressed="figureAttrs?.height === 'tall'" title="Haute" aria-label="Hauteur haute" @mousedown.prevent @click="emit('setFigureAttr','height','tall')">Haute</button>
              </div>
            </div>
          </div>

          <div class="ed-figure-section-wrap">
            <button type="button" class="ed-btn ed-btn--text ed-btn--section" :aria-expanded="sectionOuverte('couleurs')" @mousedown.prevent @click="basculerSection('couleurs')">
              <Palette :size="14" />
              <span class="ed-section-name">{{ FIGURE_SECTION_COULEURS_LABEL }}</span>
              <component :is="sectionOuverte('couleurs') ? ChevronDown : ChevronRight" class="ed-section-chevron" :size="14" aria-hidden="true" />
            </button>
            <div v-if="sectionOuverte('couleurs')" class="ed-figure-section" role="group" :aria-label="FIGURE_SECTION_COULEURS_LABEL">
              <div v-if="!figureColourScale" class="ed-group" aria-label="Couleur">
                <button type="button" class="ed-btn ed-btn--text" :aria-pressed="ouvert === 'figureColor'" aria-label="Couleur du repère" @mousedown.prevent @click="toggle('figureColor')">Couleur du repère <span class="ed-swatch ed-swatch--inline" :style="{ background: (figureMarkColor as string) || 'var(--cahier-theme-strong)' }"></span></button>
              </div>
              <div v-if="!figureColourScale && figureCategories && figureCategories.length" class="ed-group ed-group--categories" aria-label="Couleurs des catégories">
                <span class="ed-panel__label">Catégories</span>
                <button v-for="cat in figureCategories" :key="cat.key" type="button" class="ed-btn ed-btn--text ed-btn--category" :aria-pressed="ouvert === 'figureCategory' && categorieOuverte === cat.key" @mousedown.prevent @click="categorieOuverte = cat.key; toggle('figureCategory')">
                  <span class="ed-swatch ed-swatch--inline" :style="{ background: cat.color }"></span>
                  <span>{{ cat.label }}</span>
                </button>
              </div>
              <div v-if="figureColourCell" class="ed-scale" aria-label="Échelle de couleur">
                <div class="ed-field">
                  <span class="ed-panel__label">{{ FIGURE_ECHELLE_COULEUR_LABEL }}</span>
                  <div class="ed-segmented ed-segmented--three">
                    <button type="button" class="ed-btn ed-btn--text" :aria-pressed="figureColourScale?.kind === 'sequentielle'" @mousedown.prevent @click="setScaleKind('sequentielle')">{{ FIGURE_ECHELLE_SEQUENTIELLE_LABEL }}</button>
                    <button type="button" class="ed-btn ed-btn--text" :aria-pressed="figureColourScale?.kind === 'divergente'" @mousedown.prevent @click="setScaleKind('divergente')">{{ FIGURE_ECHELLE_DIVERGENTE_LABEL }}</button>
                    <button type="button" class="ed-btn ed-btn--text" :aria-pressed="!figureColourScale" @mousedown.prevent @click="emit('setFigureColourScale', null)">{{ FIGURE_AUCUNE_LABEL }}</button>
                  </div>
                </div>
                <template v-if="figureColourScale">
                  <div class="ed-field">
                    <span class="ed-panel__label">{{ FIGURE_RENDU_LABEL }}</span>
                    <div class="ed-segmented">
                      <button type="button" class="ed-btn ed-btn--text" :aria-pressed="figureColourScale.mode === 'classes'" @mousedown.prevent @click="setScaleMode('classes')">{{ FIGURE_CLASSES_LABEL }}</button>
                      <button type="button" class="ed-btn ed-btn--text" :aria-pressed="figureColourScale.mode === 'continu'" @mousedown.prevent @click="setScaleMode('continu')">{{ FIGURE_CONTINU_LABEL }}</button>
                    </div>
                  </div>
                  <label v-if="figureColourScale.mode === 'classes'" class="ed-field">
                    <span class="ed-panel__label">{{ FIGURE_CLASSES_NOMBRE_LABEL }}</span>
                    <input class="ed-field__input" type="number" min="2" max="9" :value="figureColourScale.classes" @change="setScaleClasses(Number(($event.target as HTMLInputElement).value))" />
                  </label>
                  <div class="ed-field">
                    <span class="ed-panel__label">{{ FIGURE_TEINTES_LABEL }}</span>
                    <div class="ed-scale__colors">
                      <label class="ed-custom-color">{{ figureColourScale.kind === 'divergente' ? FIGURE_TEINTE_BAS_LABEL : FIGURE_TEINTE_DEBUT_LABEL }} <input type="color" :value="typeof figureColourScale.colors?.[0] === 'string' && figureColourScale.colors[0].startsWith('#') ? figureColourScale.colors[0] : '#f2efe9'" @input="setScaleColor(0, ($event.target as HTMLInputElement).value)" /></label>
                      <label v-if="figureColourScale.kind === 'divergente'" class="ed-custom-color">{{ FIGURE_TEINTE_MILIEU_LABEL }} <input type="color" :value="typeof figureColourScale.colors?.[1] === 'string' && figureColourScale.colors[1].startsWith('#') ? figureColourScale.colors[1] : '#f7f7f7'" @input="setScaleColor(1, ($event.target as HTMLInputElement).value)" /></label>
                      <label class="ed-custom-color">{{ figureColourScale.kind === 'divergente' ? FIGURE_TEINTE_HAUT_LABEL : FIGURE_TEINTE_FIN_LABEL }} <input type="color" :value="typeof figureColourScale.colors?.[figureColourScale.kind==='divergente'?2:1] === 'string' && (figureColourScale.colors?.[figureColourScale.kind==='divergente'?2:1] as string).startsWith('#') ? (figureColourScale.colors?.[figureColourScale.kind==='divergente'?2:1] as string) : '#b35a1f'" @input="setScaleColor(figureColourScale.kind==='divergente'?2:1, ($event.target as HTMLInputElement).value)" /></label>
                    </div>
                  </div>
                  <template v-if="figureColourScale.kind === 'divergente'">
                    <div class="ed-field">
                      <span class="ed-panel__label">{{ FIGURE_MILIEU_LABEL }}</span>
                      <div class="ed-segmented">
                        <button type="button" class="ed-btn ed-btn--text" :aria-pressed="(figureColourScale.center?.kind ?? 'zero') === 'zero'" @mousedown.prevent @click="setScaleCenter('zero')">{{ FIGURE_MILIEU_ZERO_LABEL }}</button>
                        <button type="button" class="ed-btn ed-btn--text" :aria-pressed="figureColourScale.center?.kind === 'value'" @mousedown.prevent @click="setScaleCenter('value', figureColourScale.center?.kind === 'value' ? figureColourScale.center.value : 0)">{{ FIGURE_MILIEU_VALEUR_LABEL }}</button>
                      </div>
                    </div>
                    <label v-if="figureColourScale.center?.kind === 'value'" class="ed-field">
                      <span class="ed-panel__label">{{ FIGURE_VALEUR_SEUIL_LABEL }}</span>
                      <input class="ed-field__input" type="number" step="any" :value="figureColourScale.center.value" @change="onScaleCenterValue" />
                    </label>
                  </template>
                </template>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>

    <div v-if="isFigure && ouvert === 'figureColor'" class="ed-panel ed-panel--colors" role="group" aria-label="Couleur du repère">
      <div class="ed-swatches">
          <button v-for="c in COULEURS_PREDEFINIES" :key="c.value" type="button" class="ed-swatch" :style="{ background: c.value, outline: figureMarkColor === c.value ? '2px solid var(--accent-primary, #b3261e)' : 'none' }" :title="c.label" :aria-label="`Couleur du repère : ${c.label}`" @mousedown.prevent @click="pick(() => emit('setFigureMarkColor', c.value))" />
        </div>
      <div class="ed-panel__actions">
        <button type="button" class="ed-btn ed-btn--text" @mousedown.prevent @click="pick(() => emit('setFigureMarkColor', null))">Par défaut</button>
        <label class="ed-custom-color">Personnalisée… <input type="color" :value="typeof figureMarkColor === 'string' && figureMarkColor.startsWith('#') ? figureMarkColor : '#57726f'" @input="emit('setFigureMarkColor', ($event.target as HTMLInputElement).value)" /></label>
      </div>
    </div>

    <div v-if="isFigure && ouvert === 'figureCategory' && categorieOuverte" class="ed-panel ed-panel--colors" role="group" aria-label="Couleur de catégorie">
      <div class="ed-swatches">
          <button v-for="c in COULEURS_PREDEFINIES" :key="c.value" type="button" class="ed-swatch" :style="{ background: c.value, outline: (figureCategories || []).find(x => x.key === categorieOuverte)?.color === c.value ? '2px solid var(--accent-primary, #b3261e)' : 'none' }" :title="c.label" :aria-label="`Couleur ${c.label}`" @mousedown.prevent @click="pick(() => emit('setFigureCategoryColor', categorieOuverte as string, c.value))" />
        </div>
      <div class="ed-panel__actions">
        <button type="button" class="ed-btn ed-btn--text" @mousedown.prevent @click="pick(() => emit('setFigureCategoryColor', categorieOuverte as string, null))">Par défaut</button>
        <label class="ed-custom-color">Personnalisée… <input type="color" @input="emit('setFigureCategoryColor', categorieOuverte as string, ($event.target as HTMLInputElement).value)" /></label>
      </div>
    </div>


    <div v-if="ouvert === 'textColor'" class="ed-panel ed-panel--colors" role="group" aria-label="Couleur du texte">
      <span class="ed-panel__label">Couleur du texte</span>
      <div class="ed-swatches">
          <button v-for="c in COULEURS_PREDEFINIES" :key="c.value" type="button" class="ed-swatch" :style="{ background: c.value, outline: textColor === c.value ? '2px solid var(--accent-primary, #b3261e)' : 'none' }" :title="c.label" :aria-label="`Couleur du texte : ${c.label}`" @mousedown.prevent @click="pick(() => emit('setTextColor', c.value))" />
        </div>
      <div class="ed-panel__actions">
        <button type="button" class="ed-btn ed-btn--text" @mousedown.prevent @click="pick(() => emit('setTextColor', null))">Aucune</button>
        <label class="ed-custom-color">Personnalisée… <input type="color" :value="typeof textColor === 'string' && textColor.startsWith('#') ? textColor : '#1b1b1b'" @input="emit('setTextColor', ($event.target as HTMLInputElement).value)" /></label>
      </div>
    </div>

    <div v-if="ouvert === 'highlight'" class="ed-panel ed-panel--colors" role="group" aria-label="Surlignage">
      <span class="ed-panel__label">Surlignage</span>
      <div class="ed-swatches">
          <button v-for="c in COULEURS_PREDEFINIES" :key="c.value" type="button" class="ed-swatch" :style="{ background: c.value, outline: highlightColor === c.value ? '2px solid var(--accent-primary, #b3261e)' : 'none' }" :title="c.label" :aria-label="`Surlignage : ${c.label}`" @mousedown.prevent @click="pick(() => emit('setHighlight', c.value))" />
        </div>
      <div class="ed-panel__actions">
        <button type="button" class="ed-btn ed-btn--text" @mousedown.prevent @click="pick(() => emit('setHighlight', null))">Aucun</button>
        <label class="ed-custom-color">Personnalisée… <input type="color" :value="typeof highlightColor === 'string' && highlightColor.startsWith('#') ? highlightColor : '#fff59d'" @input="emit('setHighlight', ($event.target as HTMLInputElement).value)" /></label>
      </div>
    </div>

    <div v-if="ouvert === 'table'" class="ed-panel" role="group" aria-label="Insérer un tableau">
      <span class="ed-panel__label">Insérer un tableau</span>
      <label class="ed-pop__row">Lignes <input type="number" min="1" max="10" v-model.number="rows" /></label>
      <label class="ed-pop__row">Colonnes <input type="number" min="1" max="10" v-model.number="cols" /></label>
      <button type="button" class="ed-btn ed-btn--text" @mousedown.prevent @click="pick(() => emit('table', rows, cols))">Insérer</button>
    </div>

    <div v-if="inTable" class="ed-toolbar__context" role="group" aria-label="Tableau">
      <span class="ed-context-label">Tableau</span>
      <div class="ed-group" aria-label="Lignes">
        <span class="ed-group__label"><Rows3 :size="14" /></span>
        <button type="button" class="ed-btn" title="Ajouter une ligne avant" aria-label="Ajouter une ligne avant" @mousedown.prevent @click="emit('addRowBefore')"><PanelTop :size="16" /></button>
        <button type="button" class="ed-btn" title="Ajouter une ligne après" aria-label="Ajouter une ligne après" @mousedown.prevent @click="emit('addRowAfter')"><PanelBottom :size="16" /></button>
        <button type="button" class="ed-btn" title="Supprimer la ligne" aria-label="Supprimer la ligne" @mousedown.prevent @click="emit('deleteRow')"><Trash2 :size="16" /></button>
      </div>
      <div class="ed-group" aria-label="Colonnes">
        <span class="ed-group__label"><Columns3 :size="14" /></span>
        <button type="button" class="ed-btn" title="Ajouter une colonne avant" aria-label="Ajouter une colonne avant" @mousedown.prevent @click="emit('addColumnBefore')"><PanelLeft :size="16" /></button>
        <button type="button" class="ed-btn" title="Ajouter une colonne après" aria-label="Ajouter une colonne après" @mousedown.prevent @click="emit('addColumnAfter')"><PanelRight :size="16" /></button>
        <button type="button" class="ed-btn" title="Supprimer la colonne" aria-label="Supprimer la colonne" @mousedown.prevent @click="emit('deleteColumn')"><Trash2 :size="16" /></button>
      </div>
      <div class="ed-group" aria-label="Fusion">
        <button type="button" class="ed-btn" title="Fusionner les cellules" aria-label="Fusionner les cellules" @mousedown.prevent @click="emit('mergeCells')"><Combine :size="16" /></button>
        <button type="button" class="ed-btn" title="Scinder en colonnes" aria-label="Scinder en colonnes" @mousedown.prevent @click="emit('scinderColonnes')"><Split :size="16" /></button>
        <button type="button" class="ed-btn" title="Scinder en lignes" aria-label="Scinder en lignes" @mousedown.prevent @click="emit('scinderLignes')"><Rows3 :size="16" /></button>
        <button type="button" class="ed-btn ed-btn--text" title="Annuler la fusion" aria-label="Annuler la fusion" @mousedown.prevent @click="emit('splitCell')">Défusionner</button>
      </div>
      <div class="ed-group" aria-label="Cellule">
        <button type="button" class="ed-btn ed-btn--color" :aria-pressed="ouvert === 'fill'" title="Remplissage" aria-label="Remplissage" @mousedown.prevent @click="basculer('fill')">
          <PaintBucket :size="16" />
          <span class="ed-color-bar" :style="{ background: cellBackground || 'transparent', boxShadow: cellBackground ? 'none' : 'inset 0 0 0 1px currentColor' }"></span>
        </button>
        <button type="button" class="ed-btn ed-btn--color" :aria-pressed="ouvert === 'border'" title="Bordure" aria-label="Bordure" @mousedown.prevent @click="basculer('border')">
          <Square :size="16" />
          <span class="ed-color-bar" :style="{ background: borderColor || 'currentColor' }"></span>
        </button>
        <button type="button" class="ed-btn ed-btn--text" :aria-pressed="ouvert === 'padding'" title="Marge intérieure" aria-label="Marge intérieure" @mousedown.prevent @click="basculer('padding')">Marge</button>
        <button type="button" class="ed-btn" :aria-pressed="ouvert === 'valign'" title="Alignement vertical" aria-label="Alignement vertical" @mousedown.prevent @click="basculer('valign')"><AlignVerticalJustifyCenter :size="16" /></button>
        <button type="button" class="ed-btn ed-btn--danger" title="Supprimer le tableau" aria-label="Supprimer le tableau" @mousedown.prevent @click="emit('deleteTable')"><Trash2 :size="16" /></button>
      </div>
    </div>

    <div v-if="inTable && ouvert === 'fill'" class="ed-panel" role="group" aria-label="Remplissage">
      <span class="ed-panel__label">Remplissage</span>
      <div class="ed-swatches">
        <button v-for="c in GROUPES_COULEURS_PREDEFINIES.flatMap(g => g.couleurs)" :key="c.value + c.label" type="button" class="ed-swatch" :style="{ background: c.value, outline: cellBackground === c.value ? '2px solid var(--accent-primary, #b3261e)' : 'none' }" :title="c.label" :aria-label="`Remplissage : ${c.label}`" @mousedown.prevent @click="pick(() => emit('setCell', 'background', c.value))" />
      </div>
      <button type="button" class="ed-btn ed-btn--text" @mousedown.prevent @click="pick(() => emit('setCell', 'background', null))">Aucune</button>
      <label class="ed-custom-color">Personnalisée… <input type="color" :value="typeof cellBackground === 'string' && cellBackground.startsWith('#') ? cellBackground : '#ffffff'" @input="emit('setCell', 'background', ($event.target as HTMLInputElement).value)" /></label>
    </div>

    <div v-if="inTable && ouvert === 'border'" class="ed-panel" role="group" aria-label="Bordure">
      <span class="ed-panel__label">Bordure</span>
      <div class="ed-pop__row ed-pop__row--wrap">
        <label><input type="checkbox" :checked="cellBorderState.borderTop === true" :indeterminate="cellBorderState.borderTop === 'mixed'" @change="onBorderSide('borderTop', $event)" /> Haut</label>
        <label><input type="checkbox" :checked="cellBorderState.borderRight === true" :indeterminate="cellBorderState.borderRight === 'mixed'" @change="onBorderSide('borderRight', $event)" /> Droite</label>
        <label><input type="checkbox" :checked="cellBorderState.borderBottom === true" :indeterminate="cellBorderState.borderBottom === 'mixed'" @change="onBorderSide('borderBottom', $event)" /> Bas</label>
        <label><input type="checkbox" :checked="cellBorderState.borderLeft === true" :indeterminate="cellBorderState.borderLeft === 'mixed'" @change="onBorderSide('borderLeft', $event)" /> Gauche</label>
      </div>
      <div class="ed-swatches">
        <button v-for="c in GROUPES_COULEURS_PREDEFINIES.flatMap(g => g.couleurs)" :key="c.value + c.label" type="button" class="ed-swatch" :style="{ background: c.value, outline: borderColor === c.value ? '2px solid var(--accent-primary, #b3261e)' : 'none' }" :title="c.label" :aria-label="`Couleur de bordure : ${c.label}`" @mousedown.prevent @click="emit('setCell', 'borderColor', c.value)" />
      </div>
      <button type="button" class="ed-btn ed-btn--text" @mousedown.prevent @click="pick(() => emit('setCell', 'borderColor', null))">Aucune</button>
      <label class="ed-custom-color">Personnalisée… <input type="color" :value="typeof borderColor === 'string' && borderColor.startsWith('#') ? borderColor : '#1b1b1b'" @input="emit('setCell', 'borderColor', ($event.target as HTMLInputElement).value)" /></label>
      <label class="ed-pop__row">Largeur <input type="number" min="1" max="3" :value="borderWidth" @change="emit('setCell', 'borderWidth', Number(($event.target as HTMLInputElement).value))" /></label>
      <button type="button" class="ed-btn ed-btn--text" @mousedown.prevent @click="pick(() => { emit('setCell','borderTop',false); emit('setCell','borderRight',false); emit('setCell','borderBottom',false); emit('setCell','borderLeft',false) })">Aucune bordure</button>
    </div>

    <div v-if="inTable && ouvert === 'padding'" class="ed-panel" role="group" aria-label="Marge intérieure">
      <span class="ed-panel__label">Marge intérieure</span>
      <div class="ed-group">
        <button v-for="p in PADDINGS_CELLULE" :key="p" type="button" class="ed-btn ed-btn--text" :aria-pressed="cellPadding === p" @mousedown.prevent @click="pick(() => emit('setCell', 'padding', p))">{{ paddingLabels[p] ?? p }}</button>
      </div>
    </div>

    <div v-if="inTable && ouvert === 'valign'" class="ed-panel" role="group" aria-label="Alignement vertical">
      <span class="ed-panel__label">Alignement vertical</span>
      <div class="ed-group">
        <button type="button" class="ed-btn" :aria-pressed="cellVAlign === 'top'" title="Haut" aria-label="Haut" @mousedown.prevent @click="pick(() => emit('setCell', 'verticalAlign', 'top'))"><AlignVerticalJustifyStart :size="16" /></button>
        <button type="button" class="ed-btn" :aria-pressed="cellVAlign === 'middle'" title="Milieu" aria-label="Milieu" @mousedown.prevent @click="pick(() => emit('setCell', 'verticalAlign', 'middle'))"><AlignVerticalJustifyCenter :size="16" /></button>
        <button type="button" class="ed-btn" :aria-pressed="cellVAlign === 'bottom'" title="Bas" aria-label="Bas" @mousedown.prevent @click="pick(() => emit('setCell', 'verticalAlign', 'bottom'))"><AlignVerticalJustifyEnd :size="16" /></button>
      </div>
    </div>
  </div>
</template>

<style scoped>
/* One column that may shrink below its content: a long data name is truncated, never widens the toolbox. */
.ed-toolbar { display: grid; grid-template-columns: minmax(0, 1fr); gap: 8px; padding: 10px; background: var(--editorial-paper, var(--paper, #fff)); border: 1px solid var(--editorial-page-border-color, #ddd); box-sizing: border-box; width: 100%; min-width: 0; color: var(--editorial-ink, var(--ink, #1b1b1b)); }
.ed-toolbar__main, .ed-toolbar__context { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; min-width: 0; }
.ed-toolbar__context { border-top: 1px solid var(--editorial-page-border-color, #ddd); padding-top: 8px; }
.ed-toolbar__context--figure { flex-direction: column; align-items: stretch; }
.ed-figure-head { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.ed-figure-sections { display: grid; grid-template-columns: minmax(0, 1fr); gap: 2px; min-width: 0; }
.ed-figure-panel { display: block; min-width: 0; }
.ed-figure-section-wrap > .ed-btn--section { width: 100%; justify-content: flex-start; padding: 0 4px; text-align: left; }
.ed-section-name { flex: 0 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ed-section-chevron { margin-left: auto; flex: 0 0 auto; color: var(--editorial-muted, var(--muted, #666)); }
@media (max-width: 760px) {
  .ed-figure-panel { position: fixed; left: 0; right: 0; bottom: 64px; max-height: 60vh; overflow: auto; background: var(--editorial-paper, var(--paper, #fff)); border-top: 1px solid var(--editorial-page-border-color, #ddd); padding: 10px; z-index: 130; box-shadow: 0 -4px 16px rgba(0,0,0,0.08); }
  .ed-figure-sections { flex-direction: column; flex-wrap: nowrap; }
  /* The figure command must be reachable at rest in the scrolling phone bar. */
  .ed-toolbar__context--figure { order: -1; }
}
.ed-figure-section-wrap { display: grid; grid-template-columns: minmax(0, 1fr); gap: 4px; min-width: 0; }
.ed-figure-section { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding: 4px 0; min-width: 0; }
.ed-btn--section { font-weight: 600; gap: 6px; justify-content: flex-start; }
.ed-figure-section--donnees { flex-direction: column; align-items: stretch; }
.ed-figure-type { margin: 0; font-size: 12px; color: var(--editorial-muted, var(--muted, #666)); }
.ed-figure-row { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 6px; align-items: baseline; width: 100%; min-width: 0; box-sizing: border-box; padding: 4px 0; border: 0; background: transparent; color: inherit; font: inherit; font-size: 13px; text-align: left; cursor: pointer; }
.ed-figure-row:hover, .ed-figure-row:focus-visible { text-decoration: underline; outline: none; }
.ed-figure-row__label { color: var(--editorial-muted, var(--muted, #666)); flex: 0 0 auto; }
.ed-figure-row__value { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ed-check { display: inline-flex; align-items: center; gap: 6px; font-size: 13px; }
.ed-context-label { font-size: 12px; font-weight: 700; color: var(--editorial-muted, var(--muted, #666)); }
.ed-group { display: inline-flex; flex-wrap: wrap; align-items: center; gap: 4px; }
.ed-group__label { display: inline-flex; align-items: center; color: var(--editorial-muted, var(--muted, #666)); padding: 0 2px; }
.ed-btn { min-height: 32px; min-width: 32px; padding: 0 6px; display: inline-flex; align-items: center; justify-content: center; gap: 4px; border: 1px solid transparent; background: transparent; color: inherit; cursor: pointer; font: inherit; font-size: 13px; position: relative; }
.ed-btn:hover { background: color-mix(in srgb, var(--editorial-ink, #000) 6%, transparent); }
.ed-btn[aria-pressed="true"] { background: color-mix(in srgb, var(--accent-primary, #b3261e) 12%, transparent); border-color: color-mix(in srgb, var(--accent-primary, #b3261e) 30%, transparent); }
.ed-btn:disabled { opacity: 0.45; cursor: default; }
.ed-btn--text { min-width: auto; padding: 0 8px; }
.ed-btn--danger { color: var(--red, #b3261e); }
.ed-btn--color { flex-direction: column; gap: 2px; padding-top: 4px; padding-bottom: 3px; }
.ed-color-bar { width: 16px; height: 3px; border-radius: 1px; display: block; }
.ed-size { gap: 2px; }
.ed-size__input { width: 48px; min-height: 32px; border: 1px solid var(--editorial-page-border-color, #ddd); background: transparent; color: inherit; font: inherit; font-size: 13px; padding: 0 4px; box-sizing: border-box; }
.ed-font__select { min-height: 32px; max-width: 160px; border: 1px solid var(--editorial-page-border-color, #ddd); background: transparent; color: inherit; font-size: 13px; padding: 0 4px; box-sizing: border-box; }
.ed-font__select option { font-size: 14px; }
.ed-panel { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding: 8px 0 0; border-top: 1px solid color-mix(in srgb, var(--editorial-page-border-color, #ddd) 60%, transparent); }
.ed-panel__label { font-size: 12px; font-weight: 700; color: var(--editorial-muted, var(--muted, #666)); }
.ed-panel--colors { align-items: flex-start; }
.ed-color-group { display: grid; gap: 4px; min-width: 120px; }
.ed-color-group__label { font-size: 11px; color: var(--editorial-muted, var(--muted, #666)); }
.ed-panel__actions { display: inline-flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.ed-pop__row { display: flex; align-items: center; gap: 8px; font-size: 13px; }
.ed-pop__row--wrap { flex-wrap: wrap; }
.ed-pop__row input[type="number"] { width: 56px; }
.ed-swatches { display: flex; flex-wrap: wrap; gap: 4px; align-items: center; }
.ed-swatch { width: 22px; height: 22px; border: 1px solid var(--editorial-page-border-color, #ddd); padding: 0; cursor: pointer; background: transparent; }
.ed-custom-color { display: inline-flex; align-items: center; gap: 6px; font-size: 13px; }
.ed-custom-color input[type="color"] { width: 28px; height: 28px; padding: 0; border: 1px solid var(--editorial-page-border-color, #ddd); background: transparent; }
.ed-scale { display: grid; gap: 8px; min-width: 0; width: 100%; }
.ed-field { display: grid; gap: 4px; min-width: 0; }
.ed-segmented { display: grid; grid-auto-flow: column; grid-auto-columns: minmax(0, 1fr); gap: 2px; min-width: 0; }
.ed-segmented .ed-btn { min-width: 0; padding: 0 4px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 12px; }
.ed-segmented--three { grid-auto-columns: auto; }
.ed-segmented--three .ed-btn { padding: 0 2px; font-size: 11px; letter-spacing: -0.01em; }
.ed-field__input { width: 64px; min-height: 32px; border: 1px solid var(--editorial-page-border-color, #ddd); background: transparent; color: inherit; font: inherit; font-size: 13px; padding: 0 4px; box-sizing: border-box; }
.ed-scale__colors { display: grid; grid-auto-flow: column; grid-auto-columns: minmax(0, 1fr); gap: 4px; }
.ed-scale__colors .ed-custom-color { display: grid; gap: 2px; justify-items: start; font-size: 12px; color: var(--editorial-muted, var(--muted, #666)); }
@media (max-width: 760px) {
  .ed-toolbar { border-left: 0; border-right: 0; border-bottom: 0; display: flex; flex-wrap: nowrap; align-items: flex-start; gap: 8px; overflow-x: auto; overflow-y: auto; -webkit-overflow-scrolling: touch; max-height: 60vh; }
  .ed-toolbar__main, .ed-toolbar__context { flex-wrap: nowrap; flex: 0 0 auto; }
  .ed-panel { flex: 0 0 auto; border-top: 0; border-left: 1px solid color-mix(in srgb, var(--editorial-page-border-color, #ddd) 60%, transparent); padding: 0 0 0 8px; max-width: 320px; }
  .ed-group { flex-wrap: nowrap; flex: 0 0 auto; }
  .ed-btn { min-height: 44px; min-width: 44px; }
  .ed-size__input { min-height: 44px; }
  .ed-scale { width: 100%; }
}
</style>
