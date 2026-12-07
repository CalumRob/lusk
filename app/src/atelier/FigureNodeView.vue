<script setup lang="ts">
import { computed, inject } from 'vue'
import { NodeViewWrapper, NodeViewContent, nodeViewProps } from '@tiptap/vue-3'

import type { AdmittedCohort } from '@/atelier/types'
import type { FigureDiscoveryResource } from '@/cahier/figure/discovery'
import type { Territoire } from '@/payload/types'
import { nextFigureId } from '@/cahier/document'
import type { CahierFigureSpec } from '@/cahier/figure/types'
import { composeFigure } from '@/cahier/figure/grammar'
import CahierScatterCloud from '@/cahier/figure/marks/CahierScatterCloud.vue'
import type { CahierScatterPoint, CahierScatterTooltipContent } from '@/cahier/figure/marks/cahierScatterGeometry'
import { CAHIER_SCATTER_HEIGHTS } from '@/cahier/figure/marks/cahierScatterGeometry'
import { NOMS_TYPES } from '@/fiche/onglets'
import { FIGURE_COMMANDES_LABEL, FIGURE_SOURCES_CHARGEMENT_TEXT, FIGURE_VALEURS_CHARGEMENT_TEXT, FIGURE_X_LABEL, FIGURE_Y_LABEL, SOURCES_LABEL, figurePlotLabel } from '@/cahier/content'

export interface FigureContext {
  reference: { value: readonly Territoire[] }
  cohorts: { value: readonly AdmittedCohort[] }
  discovery: { value: readonly FigureDiscoveryResource[] }
  loading: { value: boolean }
  erreur: { value: string | null }
  editable: { value: boolean }
  figureSettingsOpen?: { value: boolean }
}

const props = defineProps(nodeViewProps)
const ctx = inject<FigureContext | null>('cahierFigureContext', null)

const spec = computed(() => props.node.attrs.spec as CahierFigureSpec | null)
// Stable local fallback for display only; the document id is assigned at insertion/conversion/load.
const localId = (props.node.attrs.id as string | undefined) || nextFigureId()
const width = computed(() => String(props.node.attrs.width ?? 'full'))
const align = computed(() => String(props.node.attrs.align ?? 'left'))
const height = computed(() => String(props.node.attrs.height ?? 'normal'))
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
  const s = spec.value
  const prereglage = s && typeof s.prereglage === 'string' ? s.prereglage : 'figure'
  const id = (props.node.attrs.id as string | undefined) || localId
  return `fig-${prereglage}-${id}`
})

const display = computed(() => {
  const d = spec.value?.display ?? ({} as any)
  return {
    title: d.title !== false,
    subtitle: d.subtitle !== false,
    axisTitles: d.axisTitles !== false,
    legend: d.legend !== false,
    sources: d.sources !== false,
  }
})

const modele = computed(() => {
  if (!spec.value || !ctx) return null
  return composeFigure({
    spec: spec.value,
    reference: (ctx.reference.value ?? []) as any,
    cohorts: (ctx.cohorts.value ?? []) as any,
    discovery: (ctx.discovery.value ?? []) as any,
  })
})

const territoires = computed(() => new Map((modele.value?.points ?? []).map((point: any) => [point.key, point.territory])))
const nombre = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 })
function valeur(value: number, unite: string | null): string {
  const texte = nombre.format(value)
  return unite ? `${texte} ${unite}` : texte
}

const markColor = computed(() => spec.value?.colours?.mark ?? 'var(--cahier-theme-strong)')
const markStyle = computed<Record<string, string>>(() => ({ '--cahier-figure-mark-color': markColor.value }))
const scatterPoints = computed<CahierScatterPoint[]>(() => (modele.value?.points ?? []).map((point: any) => ({
  key: point.key, x: point.x, y: point.y, isFocal: false, fill: markColor.value,
})))
function describe(point: CahierScatterPoint): CahierScatterTooltipContent {
  const territoire = territoires.value.get(point.key) as any
  return {
    title: territoire?.nom ?? point.key,
    subtitle: NOMS_TYPES[(modele.value as any)?.level as keyof typeof NOMS_TYPES] ?? '',
    rows: [
      { label: FIGURE_X_LABEL, value: valeur(point.x, (modele.value as any)?.axes?.x?.unit ?? null), tone: 'neutral' as const },
      { label: FIGURE_Y_LABEL, value: valeur(point.y, (modele.value as any)?.axes?.y?.unit ?? null), tone: 'neutral' as const },
    ],
  }
}
const domainKey = computed(() => JSON.stringify(spec.value?.encodings ?? {}))
const plotLabel = computed(() => figurePlotLabel((modele.value?.points?.length ?? 0), (modele.value as any)?.title ?? 'Figure'))
function axe(encoding: 'x' | 'y') { return (modele.value as any)?.axes?.[encoding] }

const sourceEntries = computed(() => ((modele.value as any)?.sources?.entries ?? []) as any[])

const sourceNodeHasText = computed(() => {
  const n = props.node
  const last = n.childCount > 0 ? n.child(n.childCount - 1) : null
  return Boolean(last && last.type.name === 'figureSource' && last.textContent.trim())
})
const sourcePlaceholder = computed(() => {
  if (sourceNodeHasText.value) return ''
  if (sourceEntries.value.length) return sourceEntries.value.map((s: any) => [s.name, s.version ?? s.vintageId].filter(Boolean).join(' ')).join(' · ')
  return ctx?.loading.value ? FIGURE_SOURCES_CHARGEMENT_TEXT : 'Aucune source pour cette figure.'
})

const defaultTexts = computed<Record<string, string>>(() => ({
  figureTitle: (modele.value as any)?.title ?? '',
  figureSubtitle: (modele.value as any)?.subtitle ?? '',
  figureAxisX: (modele.value as any)?.axes?.x?.title ?? '',
  figureAxisY: (modele.value as any)?.axes?.y?.title ?? '',
  figureLegend: (modele.value as any)?.legend?.entries?.[0]?.label ?? '',
  figureSource: sourcePlaceholder.value,
}))

function childText(type: string): string {
  const n = props.node
  for (let i = 0; i < n.childCount; i += 1) {
    const child = n.child(i)
    if (child.type.name === type) return child.textContent
  }
  return ''
}
/** The title the rail must reserve: the author's text, else the derived one. */
const axisYText = computed(() => {
  const authored = childText('figureAxisY').trim()
  if (authored) return authored
  return display.value.axisTitles ? (defaultTexts.value.figureAxisY ?? '') : ''
})
/** Height of the chart and of its inner plot, shared with the frame's rail. */
const chartHeight = computed(() => (CAHIER_SCATTER_HEIGHTS as any)[height.value] ?? 340)
const plotInnerHeight = computed(() => chartHeight.value - 96)
const layoutStyle = computed<Record<string, string>>(() => ({
  '--figure-plot-height': `${plotInnerHeight.value}px`,
  '--figure-sources-label': cssString(`${SOURCES_LABEL} :`),
}))

/**
 * A CSS string for `content`. An untouched figure text shows its default from
 * the stylesheet at render time: defaults are never written into the document,
 * so nothing here dispatches a transaction (ADR-0052 / #1325).
 */
function cssString(value: unknown): string {
  const text = String(value ?? '').replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\r?\n/g, ' ')
  return `"${text}"`
}
const placeholderStyle = computed<Record<string, string>>(() => {
  const d = defaultTexts.value
  return {
    '--figure-ph-title': cssString(d.figureTitle),
    '--figure-ph-subtitle': cssString(d.figureSubtitle),
    '--figure-ph-axis-x': cssString(d.figureAxisX),
    '--figure-ph-axis-y': cssString(d.figureAxisY),
    '--figure-ph-legend': cssString(d.figureLegend),
    '--figure-ph-source': cssString(d.figureSource),
  }
})
</script>

<template>
  <NodeViewWrapper
    as="figure"
    class="cahier-figure-node"
    data-cahier-figure
    :data-figure-uid="uid"
    :style="[figureStyle, placeholderStyle, layoutStyle, markStyle]"
    :data-largeur="width"
    :data-align="align"
    :data-hauteur="height"
    :data-hide-title="!display.title ? '' : undefined"
    :data-hide-subtitle="!display.subtitle ? '' : undefined"
    :data-hide-axes="!display.axisTitles ? '' : undefined"
    :data-hide-legend="!display.legend ? '' : undefined"
    :data-hide-sources="!display.sources ? '' : undefined"
  >
    <div v-if="spec && ctx && modele" class="cahier-figure-grid">
      <NodeViewContent class="cahier-figure-texts" />

      <div class="cahier-figure-chart-area">
        <CahierScatterCloud
          v-if="(modele as any).mark === 'point'"
          class="cahier-figure__nuage"
          :points="scatterPoints"
          title=""
          x-title=""
          :y-title="axisYText"
          :describe="describe"
          :domain-values="[]"
          :x-minimum="axe('x')?.minimum"
          :x-maximum="axe('x')?.maximum"
          :y-minimum="axe('y')?.minimum"
          :y-maximum="axe('y')?.maximum"
          :domain-key="domainKey"
          :region-id="`${uid}-nuage`"
          :uid="uid"
          :plot-height="(CAHIER_SCATTER_HEIGHTS as any)[height] ?? 320"
          :plot-label="plotLabel"
          :empty-text="(modele as any).emptyText ?? ''"
          :loading="ctx.loading.value"
          :loading-text="FIGURE_VALEURS_CHARGEMENT_TEXT"
          :error-text="ctx.erreur.value ?? ''"
          :controls-label="FIGURE_COMMANDES_LABEL"
        >
          <!-- The rotated title is the editable text node; the frame reserves
               its rail from `y-title` but draws no second copy. -->
          <template #y-title />
        </CahierScatterCloud>
        <p v-else class="cahier-figure__non-rendue">Ce type de figure n'est pas encore disponible.</p>
      </div>

    </div>
    <figcaption v-else class="cahier-figure-node__placeholder">Figure</figcaption>
  </NodeViewWrapper>
</template>
