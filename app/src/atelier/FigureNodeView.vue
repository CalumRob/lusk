<script setup lang="ts">
import { computed, getCurrentInstance, inject, onBeforeUnmount, onMounted, ref, shallowRef, watch, type Ref } from 'vue'
import { NodeViewWrapper, NodeViewContent, nodeViewProps } from '@tiptap/vue-3'

import type { AdmittedCohort } from '@/atelier/types'
import type { FigureDiscoveryResource } from '@/cahier/figure/discovery'
import { comparaisonFigure, type MembreGroupeComparaison } from '@/cahier/figure/groupComparison'
import type { Territoire } from '@/payload/types'
import { nextFigureId, type AlignementFigure, type HauteurFigure, type LargeurFigure } from '@/cahier/document'
import { NodeSelection } from '@tiptap/pm/state'
import { META_FIGURE_AUTO_SUPPRESS } from './editorSchema'
import { definirLibelleBarre } from '@/cahier/figure/barres/brouillon'
import type { CahierFigureSpec, FigureDisplay } from '@/cahier/figure/types'
import type { FigureModel, FigurePoint, FigureTerritory } from '@/cahier/figure/grammar'
import { composeFigure, recolourFigure } from '@/cahier/figure/grammar'
import { figureReadLevel, figureReads } from '@/cahier/figure/read'
import { cohortKey } from '@/atelier/figureReadPlan'
import CahierScatterCloud from '@/cahier/figure/marks/CahierScatterCloud.vue'
import CahierBarChart from '@/cahier/figure/marks/CahierBarChart.vue'
import CahierFigureLegend from '@/fiche/prototype/CahierFigureLegend.vue'
import EditableText from './EditableText.vue'
import { couleursLegendeBarres, entreesLegendeBarres } from '@/cahier/figure/barres/modele'
import { definirLibelleLegende } from '@/cahier/figure/barres/brouillon'
import { FIGURE_BARRES_NON_DISPONIBLE_LABEL, FIGURE_LEGENDE_LABEL, FIGURE_LEGENDE_LIBELLE_LABEL, FIGURE_RETABLIR_LABEL } from '@/cahier/content'
import CahierColourScaleLegend from '@/cahier/figure/CahierColourScaleLegend.vue'
import { CAHIER_SCATTER_HEIGHTS, scatterAxisTitleGeometry, type CahierScatterPoint, type CahierScatterTooltipContent, type ScatterTitleBox } from '@/cahier/figure/marks/cahierScatterGeometry'
import { NOMS_TYPES } from '@/fiche/onglets'
import { FIGURE_COMMANDES_LABEL, FIGURE_VALEURS_CHARGEMENT_TEXT, FIGURE_X_LABEL, FIGURE_Y_LABEL, figurePlotLabel } from '@/cahier/content'

interface AttrsFigure {
  spec: CahierFigureSpec | null
  id?: string | null
  width?: LargeurFigure
  align?: AlignementFigure
  height?: HauteurFigure
}

export interface FigureContext {
  reference: { value: readonly Territoire[] | null }
  cohorts: { value: readonly AdmittedCohort[] }
  discovery: { value: readonly FigureDiscoveryResource[] | null }
  loading: { value: boolean }
  erreur: { value: string | null }
  editable: { value: boolean }
}

const props = defineProps(nodeViewProps)
const ctx = inject<FigureContext | null>('cahierFigureContext', null)
const wrapper = ref<{ $el?: HTMLElement } | null>(null)

function shouldSelectFigure(event: Event): boolean {
  if ('button' in event && (event as MouseEvent).button !== 0) return false
  const raw = event.target as Node | null
  const target = (raw instanceof Element ? raw : raw?.parentElement) as HTMLElement | null
  if (!target) return false
  // Clicks inside editable figure texts keep normal caret placement.
  if (target.closest('.cahier-figure-texts')) return false
  // Une étiquette de barre éditable reçoit son propre clic (caret + saisie).
  if (target.closest('[data-nom-barre]')) return false
  // Keep native controls/links working.
  if (target.closest('button, a, input, select, textarea')) return false
  return typeof props.getPos === 'function'
}

function selectFigureNode(): void {
  const pos = typeof props.getPos === 'function' ? props.getPos() : null
  if (typeof pos !== 'number') return
  props.editor.commands.setNodeSelection(pos)
}

function onFigurePointerDown(event: PointerEvent): void {
  if (!shouldSelectFigure(event)) return
  selectFigureNode()
}

function onFigureMouseDown(event: MouseEvent): void {
  if (!shouldSelectFigure(event)) return
  selectFigureNode()
  // Prevent ProseMirror from moving selection away from the node on mouse/touch click.
  event.preventDefault()
}

function onFigureClick(event: MouseEvent): void {
  if (!shouldSelectFigure(event)) return
  selectFigureNode()
  // Prevent ProseMirror from moving selection away from the node on click/tap.
  event.preventDefault()
  event.stopPropagation()
}

let boundEl: HTMLElement | null = null
function resolveWrapperEl(): HTMLElement | null {
  const direct = wrapper.value?.$el ?? wrapper.value
  if (direct instanceof HTMLElement) return direct
  const inst = getCurrentInstance()?.proxy?.$el
  if (inst instanceof HTMLElement) return inst
  const byUid = document.querySelector(`[data-figure-uid="${uid.value}"]`)
  return byUid instanceof HTMLElement ? byUid : null
}

onMounted(() => {
  boundEl = resolveWrapperEl()
  if (boundEl) {
    boundEl.addEventListener('pointerdown', onFigurePointerDown, { capture: true })
    boundEl.addEventListener('mousedown', onFigureMouseDown, { capture: true })
    boundEl.addEventListener('click', onFigureClick, { capture: true })
  }
})
onBeforeUnmount(() => {
  if (boundEl) {
    boundEl.removeEventListener('pointerdown', onFigurePointerDown, { capture: true })
    boundEl.removeEventListener('mousedown', onFigureMouseDown, { capture: true })
    boundEl.removeEventListener('click', onFigureClick, { capture: true })
  }
  boundEl = null
})

const attrs = computed(() => props.node.attrs as AttrsFigure)
const spec = computed(() => attrs.value.spec)
// Stable local fallback for display only; the document id is assigned at insertion/conversion/load.
const localId = attrs.value.id || nextFigureId()
const width = computed<LargeurFigure>(() => attrs.value.width ?? 'full')
const align = computed<AlignementFigure>(() => attrs.value.align ?? 'left')
const height = computed(() => attrs.value.height ?? 'normal')
const figureStyle = computed(() => {
  const w = width.value
  const a = align.value
  const h = height.value
  const maxWidth = w === 'third' ? '33%' : w === 'half' ? '50%' : w === 'two-thirds' ? '66.666%' : '100%'
  const marginLeft = a === 'center' ? 'auto' : a === 'right' ? 'auto' : '0'
  const marginRight = a === 'center' ? 'auto' : a === 'right' ? '0' : 'auto'
  const minHeight = h === 'compact' ? '180px' : h === 'tall' ? '520px' : '320px'
  return { maxWidth, marginLeft, marginRight, minHeight, width: '100%' } as Record<string, string>
})
const uid = computed(() => {
  const prereglage = spec.value?.prereglage ?? 'figure'
  return `fig-${prereglage}-${attrs.value.id || localId}`
})

const display = computed(() => {
  const d: FigureDisplay | undefined = spec.value?.display
  return {
    title: d?.title !== false,
    subtitle: d?.subtitle !== false,
    axisTitles: d?.axisTitles !== false,
    legend: d?.legend !== false,
    sources: d?.sources !== false,
  }
})

const cahierTerritoire = inject<Ref<Territoire | null>>('cahierTerritoire', ref<Territoire | null>(null))
const cahierComparaisonMembres = inject<Ref<readonly MembreGroupeComparaison[] | null>>('cahierComparaisonMembres', ref<readonly MembreGroupeComparaison[] | null>(null))
// Le filtre de comparaison est décidé par la Figure : il ne s'applique que si
// elle lit à la maille du territoire du Cahier (#1274).
const comparaison = computed(() => comparaisonFigure({
  niveauFigure: spec.value ? figureReadLevel(spec.value) : 'commune',
  territoire: cahierTerritoire?.value ?? null,
  membres: cahierComparaisonMembres?.value ?? null,
  reference: (ctx?.reference.value ?? []) as readonly Territoire[],
}))
const modele = shallowRef<FigureModel | null>(null)
let lastComposeKey = ''
let lastColoursKey = ''
let lastComposeRefs: readonly unknown[] = []
let lastCohortSig = ''

let lastTerritoireSig: string | null = null
function cohortSig(s: CahierFigureSpec, cohorts: readonly AdmittedCohort[]): string {
  const byKey = new Map(cohorts.map((cohort) => [cohortKey(cohort.cell, cohort.level), cohort]))
  return figureReads(s, cahierTerritoire?.value?.type ?? null).map((read) => {
    const cohort = byKey.get(cohortKey(read.cell, read.level))
    return cohort ? `${cohort.key}:${cohort.availability.status}:${cohort.values.length}|` : 'none|'
  }).join('')
}
function buildModel(): void {
  const s = spec.value
  const reference = ctx?.reference.value as readonly Territoire[] | null | undefined
  const discovery = ctx?.discovery.value as readonly FigureDiscoveryResource[] | null | undefined
  const cohorts = (ctx?.cohorts.value ?? []) as readonly AdmittedCohort[]
  if (!s || !ctx || !reference || !discovery) { modele.value = null; return }
  modele.value = composeFigure({ spec: s, reference, cohorts, discovery,
    groupTerritoryIds: comparaison.value.groupTerritoryIds,
    focusTerritoryId: comparaison.value.focusTerritoryId,
    cahierTerritory: cahierTerritoire?.value ?? null })
}
const myCohortSig = computed(() => {
  const s = spec.value
  if (!s) return ''
  return cohortSig(s, (ctx?.cohorts.value ?? []) as readonly AdmittedCohort[])
})
watch(
  () => {
    const s = spec.value
    if (!s || !ctx) return null
    return [s.prereglage, s.mark, s.rows, s.encodings, s.texts, s.bars, s.colours, ctx.reference.value, myCohortSig.value, ctx.discovery.value,
      cahierTerritoire?.value?.territoire ?? null, cahierTerritoire?.value?.type ?? null, cahierComparaisonMembres?.value ?? null] as const
  },
  () => {
    const s = spec.value
    const reference = ctx?.reference.value as readonly Territoire[] | null | undefined
    const discovery = ctx?.discovery.value as readonly FigureDiscoveryResource[] | null | undefined
    if (!s || !ctx || !reference || !discovery) { modele.value = null; lastComposeKey = ''; lastColoursKey = ''; lastComposeRefs = []; lastCohortSig = ''; return }
    // Spec-data key is small; context uses identity to avoid serialising 1200+ points on each display toggle.
    const key = JSON.stringify([s.prereglage, s.mark, s.rows, s.encodings, s.texts, s.bars ?? null])
    const coloursKey = JSON.stringify(s.colours ?? null)
    const refs = [ctx.reference.value, ctx.discovery.value] as const
    const sig = myCohortSig.value
    const territoireSig = JSON.stringify([
      comparaison.value.focusTerritoryId,
      comparaison.value.groupTerritoryIds ? [...comparaison.value.groupTerritoryIds].sort() : null,
    ])
    // Le territoire ou le groupe change les données affichées : recomposer, pas recolorer.
    const sameData = refs[0] === lastComposeRefs[0] && refs[1] === lastComposeRefs[1] &&
      sig === lastCohortSig && territoireSig === lastTerritoireSig
    if (key === lastComposeKey && sameData) {
      if (coloursKey === lastColoursKey) return
      lastColoursKey = coloursKey
      // Une échelle change, pas les données : on recolore le modèle déjà composé.
      const recoloured = modele.value ? recolourFigure(modele.value, s) : null
      if (recoloured) { modele.value = recoloured; return }
      buildModel()
      return
    }
    lastComposeKey = key
    lastColoursKey = coloursKey
    lastComposeRefs = refs
    lastCohortSig = sig
    lastTerritoireSig = territoireSig
    buildModel()
  },
  { immediate: true },
)

const territoires = computed(() => new Map((modele.value?.points ?? []).map((point) => [point.key, point.territory])))
const nombre = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 })
function valeur(value: number, unite: string | null): string {
  const texte = nombre.format(value)
  return unite ? `${texte} ${unite}` : texte
}

const markColor = computed(() => spec.value?.colours?.mark ?? 'var(--cahier-theme-strong)')
const markStyle = computed<Record<string, string>>(() => ({
  '--cahier-figure-mark-color': markColor.value,
}))
/** La légende des Barres : celle du Nuage, glyphe carré par entrée (#1369 r7). */
const barLegendEntries = computed(() => (modele.value?.bars ? entreesLegendeBarres(modele.value.bars.legend) : []))
const barLegendColors = computed(() => (modele.value?.bars ? couleursLegendeBarres(modele.value.bars.legend) : {}))
function barLegendEntry(key: string) {
  return modele.value?.bars?.legend.find((entree) => entree.key === key) ?? null
}
function onLegendCommit(key: string, libelle: string): void {
  const current = spec.value
  if (!current?.bars) return
  mettreAJourSpec({ ...current, bars: definirLibelleLegende(current.bars, key, libelle || null) })
}
function onLegendReset(key: string): void {
  const current = spec.value
  if (!current?.bars) return
  mettreAJourSpec({ ...current, bars: definirLibelleLegende(current.bars, key, null) })
}
const EMPTY_DOMAIN: number[] = []
const scatterPoints = computed<CahierScatterPoint[]>(() => (modele.value?.points ?? []).map((point: FigurePoint) => ({
  key: point.key, x: point.x, y: point.y, isFocal: Boolean(point.isFocal), fill: point.fill ?? markColor.value,
})))
function describe(point: CahierScatterPoint): CahierScatterTooltipContent {
  const territoire: FigureTerritory | undefined = territoires.value.get(point.key)
  const axes = modele.value?.axes
  return {
    title: territoire?.nom ?? point.key,
    subtitle: modele.value ? NOMS_TYPES[modele.value.level] ?? '' : '',
    rows: [
      { label: FIGURE_X_LABEL, value: valeur(point.x, axes?.x?.unit ?? null), tone: 'neutral' },
      { label: FIGURE_Y_LABEL, value: valeur(point.y, axes?.y?.unit ?? null), tone: 'neutral' },
    ],
  }
}
const domainKey = computed(() => JSON.stringify(spec.value?.encodings ?? {}))
const plotLabel = computed(() => figurePlotLabel(modele.value?.points.length ?? 0, modele.value?.title ?? 'Figure'))

function axe(encoding: 'x' | 'y') { return modele.value?.axes?.[encoding] }

function childText(type: string): string {
  for (let i = 0; i < props.node.childCount; i += 1) {
    const child = props.node.child(i)
    if (child.type.name === type) return child.textContent
  }
  return ''
}

/** The title the rail must reserve: the actual node text. */
const axisYText = computed(() => {
  const text = childText('figureAxisY').trim()
  if (text) return text
  return display.value.axisTitles ? (modele.value?.axes?.y?.title ?? '') : ''
})
/** La boîte du titre d'axe Y vient de la géométrie du nuage, pas de nombres écrits ici. */
const titleBox = ref<ScatterTitleBox>(scatterAxisTitleGeometry(CAHIER_SCATTER_HEIGHTS[height.value]))
function onGeometry(box: ScatterTitleBox) { titleBox.value = box }

/**
 * Écrit la spec de cette Figure (#1369) : même chemin que les options de la
 * boîte à outils — `setNodeMarkup` marqué, sélection du nœud restaurée.
 */
function mettreAJourSpec(next: CahierFigureSpec): void {
  const pos = typeof props.getPos === 'function' ? props.getPos() : null
  if (typeof pos !== 'number' || !props.node.attrs) return
  const tr = props.editor.state.tr.setNodeMarkup(pos, undefined, { ...props.node.attrs, spec: next })
  tr.setMeta(META_FIGURE_AUTO_SUPPRESS, true)
  tr.setSelection(NodeSelection.create(tr.doc, pos))
  props.editor.view.dispatch(tr)
}

function onEditBarLabel(barId: string, libelle: string | null): void {
  const current = spec.value
  if (!current?.bars) return
  mettreAJourSpec({ ...current, bars: definirLibelleBarre(current.bars, barId, libelle) })
}
const layoutStyle = computed<Record<string, string>>(() => ({
  '--figure-plot-height': `${titleBox.value.plotHeight}px`,
  '--figure-axis-y-bottom': `${titleBox.value.bottomMargin}px`,
}))
</script>

<template>
  <NodeViewWrapper
    ref="wrapper"
    as="figure"
    class="cahier-figure-node"
    data-cahier-figure
    :data-figure-uid="uid"
    :style="[figureStyle, layoutStyle, markStyle]"
    :data-largeur="width"
    :data-align="align"
    :data-hauteur="height"
    :data-hide-title="!display.title ? '' : undefined"
    :data-hide-subtitle="!display.subtitle ? '' : undefined"
    :data-hide-axes="!display.axisTitles ? '' : undefined"
    :data-hide-legend="!display.legend ? '' : undefined"
    :data-colour-scale="modele?.colourLegend ? '' : undefined"
    :data-hide-sources="!display.sources ? '' : undefined"
    :data-mark="modele?.mark"
  >
    <div v-if="spec" class="cahier-figure-grid">
      <NodeViewContent class="cahier-figure-texts" />

      <div class="cahier-figure-chart-area">
        <CahierScatterCloud
          v-if="modele && modele.mark === 'point'"
          class="cahier-figure__nuage"
          :points="scatterPoints"
          title=""
          x-title=""
          :y-title="axisYText"
          :describe="describe"
          :domain-values="EMPTY_DOMAIN"
          :x-minimum="axe('x')?.minimum"
          :x-maximum="axe('x')?.maximum"
          :y-minimum="axe('y')?.minimum"
          :y-maximum="axe('y')?.maximum"
          :domain-key="domainKey"
          :region-id="`${uid}-nuage`"
          :uid="uid"
          :plot-height="CAHIER_SCATTER_HEIGHTS[height]"
          :plot-label="plotLabel"
          :empty-text="modele?.emptyText ?? ''"
          :loading="Boolean(ctx?.loading.value) && scatterPoints.length === 0"
          :loading-text="FIGURE_VALEURS_CHARGEMENT_TEXT"
          :error-text="scatterPoints.length === 0 ? (ctx?.erreur.value ?? '') : ''"
          :controls-label="FIGURE_COMMANDES_LABEL"
          :focal-text="modele?.points.find((point) => point.isFocal)?.territory.nom ?? null"
          @geometry="onGeometry"
        >
          <!-- The rotated title is the editable text node; the frame reserves
               its rail from `y-title` but draws no second copy. -->
          <template #y-title />
        </CahierScatterCloud>
        <CahierBarChart
          v-else-if="modele && modele.bars"
          class="cahier-figure__barres"
          :bars="modele.bars"
          :title="modele.title"
          :height="height"
          mode="modele"
          :editable-labels="Boolean(ctx?.editable.value)"
          :loading="Boolean(ctx?.loading.value)"
          :y-title="axisYText"
          @geometry="onGeometry"
          @edit-bar-label="onEditBarLabel"
        />
        <p v-else-if="modele" class="cahier-figure__non-rendue">Ce type de figure n'est pas encore disponible.</p>
        <p v-else class="cahier-figure-node__placeholder">{{ ctx?.loading.value ? FIGURE_VALEURS_CHARGEMENT_TEXT : 'Figure' }}</p>
      </div>

      <div
        v-if="modele?.bars && display.legend && modele.bars.legend.length"
        class="cahier-figure-barres-legend"
        data-barres-legende
      >
        <CahierFigureLegend
          :entries="barLegendEntries"
          :label="FIGURE_LEGENDE_LABEL"
          :mark-colors="barLegendColors"
        >
          <template v-if="ctx?.editable.value" #label="{ entry }">
            <EditableText
              tag="span"
              class="cahier-figure-legend-label"
              :label="FIGURE_LEGENDE_LIBELLE_LABEL"
              :model-value="barLegendEntry(entry.key)?.label ?? entry.label"
              :resettable="Boolean(barLegendEntry(entry.key)?.customLabel)"
              :reset-label="FIGURE_RETABLIR_LABEL"
              @commit="onLegendCommit(entry.key, $event)"
              @reset="onLegendReset(entry.key)"
            />
            <span v-if="barLegendEntry(entry.key)?.missing" class="cahier-figure-legend-label"> ({{ FIGURE_BARRES_NON_DISPONIBLE_LABEL }})</span>
          </template>
        </CahierFigureLegend>
      </div>

      <CahierColourScaleLegend v-if="modele && display.legend && modele.colourLegend" :legend="modele.colourLegend" />

    </div>
    <figcaption v-else class="cahier-figure-node__placeholder">Figure</figcaption>
  </NodeViewWrapper>
</template>

<style scoped>
.cahier-figure-node[data-mark="number"] :deep([data-figure-text="figureAxisX"]),
.cahier-figure-node[data-mark="number"] :deep([data-figure-text="figureAxisY"]),
.cahier-figure-node[data-mark="number"] :deep([data-figure-text="figureLegend"]) { display: none; }
</style>
