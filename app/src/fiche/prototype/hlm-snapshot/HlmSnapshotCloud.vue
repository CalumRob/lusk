<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, useId, watch } from 'vue'
import { Circle } from 'lucide-vue-next'
import type { FigureLegendEntry } from '@/fiche/cahierFigureGrammaire'
import { number, percent, statusLabels, statusOrder } from './model'
import type { HabitatSruEvidence, HabitatSruStatus } from '@/fiche/content/habitatSruSnapshot'
import CahierFigureFrame from '../CahierFigureFrame.vue'
import CahierFigureAxes from '../CahierFigureAxes.vue'
import CahierFigureAxisLabels from '../CahierFigureAxisLabels.vue'
import CahierFigureLegend from '../CahierFigureLegend.vue'
import CahierFigureTooltip from '../CahierFigureTooltip.vue'
import CahierFigureViewControl from '../CahierFigureViewControl.vue'
import CahierActionButton from '../CahierActionButton.vue'
import { GROUPE_COMPARE_LABEL } from '@/fiche/content/comparisonWording'
import { cloudTooltipAnchor, nearestCloudPoint } from './cloudGeometry'

const props = defineProps<{ evidence: HabitatSruEvidence }>()
const scrollport = ref<HTMLElement | null>(null)
const plot = ref<HTMLElement | null>(null)
const renderedWidth = ref(440)
const scrollLeft = ref(0)
const viewportWidth = ref(440)
const maxScroll = ref(0)
const scrollportId = `hlm-cloud-plot-${useId()}`
const tooltipId = `hlm-cloud-tooltip-${useId()}`
const selectedCode = ref<string | null>(null)
const pinnedCode = ref<string | null>(null)
let observer: ResizeObserver | undefined

onMounted(() => {
  observer = new ResizeObserver(() => {
    if (plot.value?.clientWidth) renderedWidth.value = plot.value.clientWidth
    syncScroll()
  })
  if (plot.value) observer.observe(plot.value)
  if (scrollport.value) observer.observe(scrollport.value)
})
onBeforeUnmount(() => observer?.disconnect())

const geometry = computed(() => ({
  width: renderedWidth.value,
  height: renderedWidth.value < 500 ? 300 : 340,
  margin: { top: 26, right: 18, bottom: 55, left: 60 },
}))
type View = 'members' | 'comparison'
const preferredView = ref<View>('comparison')
const canCompare = computed(() => !props.evidence.comparisonNone && props.evidence.points.some((point) => !point.isFocal))
const view = computed<View>({
  get: () => canCompare.value ? preferredView.value : 'members',
  set: (value) => { preferredView.value = value },
})
const views = computed(() => [
  { value: 'members' as const, label: 'Communes du territoire' },
  { value: 'comparison' as const, label: GROUPE_COMPARE_LABEL, disabled: !canCompare.value },
])
const memberView = computed(() => props.evidence.memberPoints !== undefined && view.value === 'members')
const points = computed(() => memberView.value ? props.evidence.memberPoints! : props.evidence.points)
const kind = computed(() => memberView.value ? 'commune' : props.evidence.territory.type)
const unit = computed(() => kind.value === 'epci' ? 'EPCI' : kind.value === 'departement' ? 'départements' : 'communes')
const title = computed(() => memberView.value
  ? `Le parc social dans les communes · ${props.evidence.focalName}`
  : props.evidence.figureTitles.cloud)
const focalPoint = computed(() => points.value.find((point) => point.isFocal) ?? null)
watch(() => [memberView.value, props.evidence.territory.code], () => {
  selectedCode.value = pinnedCode.value = null
  scrollport.value?.scrollTo({ left: 0 })
})
const maximum = computed(() => Math.max(5, Math.ceil(Math.max(
  props.evidence.target ?? 0,
  ...points.value.flatMap((point) => [point.x, point.y]),
) / 5) * 5))
const x = (value: number) => geometry.value.margin.left + value / maximum.value * (geometry.value.width - geometry.value.margin.left - geometry.value.margin.right)
const y = (value: number) => geometry.value.height - geometry.value.margin.bottom - value / maximum.value * (geometry.value.height - geometry.value.margin.bottom - geometry.value.margin.top)
const plotted = computed(() => points.value.map((point) => ({ point, x: x(point.x), y: y(point.y) })))
const ticks = computed(() => Array.from({ length: 5 }, (_, index) => maximum.value * index / 4))
const xTicks = computed(() => ticks.value.map((tick) => ({ key: tick, position: x(tick), label: number(tick, tick % 1 ? 1 : 0) })))
const yTicks = computed(() => ticks.value.map((tick) => ({ key: tick, position: y(tick), label: number(tick, tick % 1 ? 1 : 0) })))

const activePlot = computed(() => plotted.value.find((plot) => plot.point.code === selectedCode.value) ?? null)
const active = computed(() => activePlot.value?.point ?? null)
function displayStatus(status: HabitatSruStatus | null): HabitatSruStatus | null {
  return status === 'discordant' ? 'near' : status === 'entrant' ? null : status
}
const statuses = computed(() => statusOrder.filter((status) =>
  points.value.some((point) => displayStatus(point.status) === status)))
const entries = computed<FigureLegendEntry[]>(() => [
  ...statuses.value.map((status) => ({
    key: status,
    label: statusLabels[status],
    marker: status === 'met' ? 'icon' as const : 'dot' as const,
    iconKey: status === 'met' ? 'met' : undefined,
  })),
  ...(props.evidence.target !== null
    ? [{ key: 'objective', label: `Objectif ${percent(props.evidence.target)}`, marker: 'dash' as const }]
    : []),
])
const legendIcons = { met: Circle }
const markColors = Object.fromEntries([
  ...statusOrder.map((status) => [status, `var(--hlm-status-${status})`]),
  ['objective', 'var(--ink)'],
]) as Readonly<Record<string, string>>

const tooltipAnchor = computed(() => {
  if (!activePlot.value) return { x: '50%', y: '8px', above: false }
  return cloudTooltipAnchor(
    { x: activePlot.value.x, y: activePlot.value.y },
    geometry.value,
    viewportWidth.value,
    scrollLeft.value,
  )
})
const tooltipRows = computed(() => {
  const point = active.value
  if (!point) return []
  return [
    { label: point.actualLabel, value: percent(point.x), tone: 'neutral' as const },
    { label: 'Base virtuelle', value: percent(point.y), tone: 'neutral' as const },
    ...(point.target !== null
      ? [{ label: 'Objectif légal', value: percent(point.target), tone: 'neutral' as const }]
      : []),
  ]
})

const focalLabel = computed(() => {
  const point = focalPoint.value
  if (!point) return null
  const px = x(point.x)
  const py = y(point.y)
  const anchorEnd = px > geometry.value.width - geometry.value.margin.right - 100
  const below = py < geometry.value.margin.top + 18
  return {
    x: px + (anchorEnd ? -8 : 8),
    y: py + (below ? 16 : -8),
    anchor: anchorEnd ? 'end' : 'start',
  }
})

function pointAtPointer(event: PointerEvent) {
  const svg = event.currentTarget as SVGSVGElement
  const box = svg.getBoundingClientRect()
  if (!box.width || !box.height) return null
  const px = (event.clientX - box.left) * geometry.value.width / box.width
  const py = (event.clientY - box.top) * geometry.value.height / box.height
  return nearestCloudPoint(plotted.value, px, py, 24 * geometry.value.width / box.width)?.point ?? null
}
function onPointerMove(event: PointerEvent): void {
  if (event.pointerType !== 'mouse') return
  selectedCode.value = pointAtPointer(event)?.code ?? null
  pinnedCode.value = null
}
function onPointerUp(event: PointerEvent): void {
  const point = pointAtPointer(event)
  selectedCode.value = point?.code ?? null
  pinnedCode.value = point?.code ?? null
}
function onPointerLeave(): void {
  if (pinnedCode.value === null) selectedCode.value = null
}
function syncScroll(): void {
  if (!scrollport.value?.clientWidth) return
  scrollLeft.value = scrollport.value.scrollLeft
  viewportWidth.value = scrollport.value.clientWidth
  maxScroll.value = scrollport.value.scrollWidth - viewportWidth.value
}
function pan(direction: -1 | 1): void {
  if (direction < 0 ? scrollLeft.value <= 1 : scrollLeft.value >= maxScroll.value - 1) return
  scrollport.value?.scrollBy({ left: direction * Math.max(48, viewportWidth.value * 0.4) })
}
function onScrollKeydown(event: KeyboardEvent): void {
  if (maxScroll.value <= 1 || (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight')) return
  event.preventDefault()
  pan(event.key === 'ArrowRight' ? 1 : -1)
}
function revealSelected(): void {
  const frame = scrollport.value
  const point = activePlot.value
  if (!frame || !point || !frame.clientWidth) return
  const margin = 16
  if (point.x < frame.scrollLeft + margin) frame.scrollLeft = point.x - margin
  if (point.x > frame.scrollLeft + frame.clientWidth - margin) frame.scrollLeft = point.x - frame.clientWidth + margin
  syncScroll()
}
function onFocus(event: FocusEvent): void {
  if (selectedCode.value === null) {
    selectedCode.value = focalPoint.value?.code ?? points.value[0]?.code ?? null
  }
  if ((event.currentTarget as SVGSVGElement).matches(':focus-visible')) revealSelected()
}
function onBlur(): void {
  if (pinnedCode.value === null) selectedCode.value = null
}
function cycle(delta: number): void {
  if (!points.value.length) return
  const current = points.value.findIndex((point) => point.code === selectedCode.value)
  const index = (current + delta + points.value.length) % points.value.length
  selectedCode.value = points.value[index]!.code
  pinnedCode.value = null
}
function onKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape') {
    selectedCode.value = null
    pinnedCode.value = null
    return
  }
  if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return
  event.preventDefault()
  cycle(event.key === 'ArrowRight' ? 1 : -1)
  revealSelected()
}
function pointColor(status: HabitatSruStatus | null, isFocal: boolean): string {
  if (status === null) return isFocal ? 'var(--ink)' : 'var(--cahier-theme-strong)'
  if (status === 'met') return 'var(--paper)'
  return `var(--hlm-status-${displayStatus(status) ?? 'entrant'})`
}
</script>

<template>
  <figure class="snapshot-cloud">
    <figcaption class="cahier-figure-title">{{ title }}</figcaption>
    <div v-if="evidence.memberPoints" class="snapshot-cloud-views">
      <CahierFigureViewControl v-model="view" :options="views" label="Vue du nuage" :controls="scrollportId" />
      <p v-if="!canCompare && !evidence.comparisonNone" class="cahier-evidence-source">Aucun autre territoire du groupe ne peut être représenté.</p>
    </div>
    <div v-if="maxScroll > 1" class="snapshot-cloud-pan" role="group" aria-label="Défilement du graphique">
      <span class="type-figure-label">Défilement horizontal</span>
      <CahierActionButton aria-label="Défiler vers la gauche" :aria-controls="scrollportId"
        :aria-disabled="scrollLeft <= 1" @click="pan(-1)">←</CahierActionButton>
      <CahierActionButton aria-label="Défiler vers la droite" :aria-controls="scrollportId"
        :aria-disabled="scrollLeft >= maxScroll - 1" @click="pan(1)">→</CahierActionButton>
    </div>
    <p v-if="!points.length" class="cahier-evidence-source">Aucun point disponible pour cette vue.</p>
    <div :id="scrollportId" ref="scrollport" class="snapshot-cloud-scroll" role="region" :tabindex="maxScroll > 1 ? 0 : -1"
      :aria-label="maxScroll > 1 ? 'Graphique défilant : flèches gauche et droite pour faire défiler' : 'Graphique'"
      @scroll.passive="syncScroll" @keydown.self="onScrollKeydown">
    <CahierFigureFrame
      :x-title="kind === 'commune' ? 'Base SRU, sinon résidences principales (%)' : 'Résidences principales (%)'"
      y-title="Base virtuelle (%)"
      :geometry="geometry"
      size="standard"
    >
      <template #plot>
        <div ref="plot" class="snapshot-cloud-plot" :style="{ aspectRatio: `${geometry.width} / ${geometry.height}` }">
          <svg
            class="snapshot-cloud-svg"
            :viewBox="`0 0 ${geometry.width} ${geometry.height}`"
            role="img"
            tabindex="0"
            :aria-label="`${points.length} ${unit}. ${focalPoint ? `Repère : ${focalPoint.name}. ` : ''}Flèches gauche et droite pour examiner les points ; Échap pour fermer le détail.`"
            :aria-describedby="active ? tooltipId : undefined"
            @keydown="onKeydown"
            @focus="onFocus"
            @blur="onBlur"
            @pointermove="onPointerMove"
            @pointerup="onPointerUp"
            @pointerleave="onPointerLeave"
          >
            <CahierFigureAxes :geometry="geometry" :x-ticks="xTicks" :y-ticks="yTicks" :show-labels="false" />
            <g v-if="evidence.target !== null" class="snapshot-objectives" aria-hidden="true">
              <line
                v-if="focalPoint && focalPoint.legalRate !== null"
                :x1="x(evidence.target)"
                :x2="x(evidence.target)"
                :y1="geometry.margin.top"
                :y2="geometry.height - geometry.margin.bottom"
              />
              <line
                :x1="geometry.margin.left"
                :x2="geometry.width - geometry.margin.right"
                :y1="y(evidence.target)"
                :y2="y(evidence.target)"
              />
            </g>
            <g class="snapshot-cloud-points" aria-hidden="true">
              <circle
                v-for="plot in plotted"
                :key="plot.point.code"
                :cx="plot.x"
                :cy="plot.y"
                r="4"
                :fill="pointColor(plot.point.status, plot.point.isFocal)"
                :class="{ 'is-selected': selectedCode === plot.point.code, 'is-met': plot.point.status === 'met', 'is-deficit': plot.point.status === 'deficit' }"
              />
            </g>
            <text
              v-if="focalLabel"
              class="snapshot-cloud-focal-label"
              :x="focalLabel.x"
              :y="focalLabel.y"
              :text-anchor="focalLabel.anchor"
            >{{ evidence.focalName }}</text>
          </svg>
          <CahierFigureAxisLabels :geometry="geometry" :x-ticks="xTicks" :y-ticks="yTicks" />
          <CahierFigureTooltip
            v-if="active"
            :id="tooltipId"
            class="cahier-figure-tooltip--chart snapshot-cloud-tooltip"
            :class="{ 'is-above': tooltipAnchor.above }"
            :style="{ pointerEvents: 'none', maxWidth: `${Math.max(0, viewportWidth - 24)}px` }"
            :title="active.name"
            :subtitle="active.status === 'discordant' ? `Proches* · ${active.sourceLabel}` : !active.statusLabel || active.status === 'entrant' ? active.sourceLabel : `${active.statusLabel} · ${active.sourceLabel}`"
            :anchor="{ x: tooltipAnchor.x, y: tooltipAnchor.y }"
            aria-live="polite"
            :rows="tooltipRows"
          />
        </div>
      </template>
    </CahierFigureFrame>
    </div>
    <CahierFigureLegend v-if="entries.length" :entries="entries" :icons="legendIcons" :mark-colors="markColors" :label="evidence.target === null ? 'Situations SRU' : 'Situations SRU et objectif'" />
    <p v-if="evidence.partialEpciNote" class="cahier-evidence-source snapshot-cloud-note">{{ evidence.partialEpciNote }}</p>
  </figure>
</template>

<style scoped>
.snapshot-cloud { min-width: 0; margin: 0; }
.snapshot-cloud-views { margin-block: var(--space-3); text-align: center; }
.snapshot-cloud-pan { display: flex; flex-wrap: wrap; align-items: center; justify-content: flex-end; gap: var(--space-2); margin-block: var(--space-2); }
.snapshot-cloud-pan button { min-inline-size: 44px; min-block-size: 44px; }
.snapshot-cloud-pan button[aria-disabled="true"] { color: var(--text-muted); cursor: default; }
.snapshot-cloud-scroll { overflow-x: auto; }
.snapshot-cloud-scroll > .cahier-figure-frame { min-inline-size: 440px; }
.snapshot-cloud-plot { position: relative; width: 100%; -webkit-tap-highlight-color: transparent; }
.snapshot-cloud-svg { display: block; width: 100%; height: 100%; overflow: visible; cursor: pointer; -webkit-tap-highlight-color: transparent; }
.snapshot-cloud-scroll:focus-visible,
.snapshot-cloud-svg:focus-visible { outline: var(--focus-ring); outline-offset: -2px; }
.snapshot-objectives line { stroke: var(--ink); stroke-width: 1.8; stroke-dasharray: 7 5; opacity: .85; }
.snapshot-cloud-points circle { opacity: .78; }
.snapshot-cloud-points circle.is-met { stroke: var(--hlm-status-met); stroke-width: 1.6; opacity: 1; }
.snapshot-cloud-points circle.is-deficit { opacity: 1; }
.snapshot-cloud-points circle.is-selected { opacity: 1; stroke: var(--ink); stroke-width: 2; }
.snapshot-cloud-focal-label { fill: var(--ink); stroke: var(--paper); stroke-width: 3px; paint-order: stroke; font: var(--type-figure-label); letter-spacing: normal; pointer-events: none; }
.snapshot-cloud-note { margin-top: var(--space-3); }
.snapshot-cloud-tooltip.is-above { transform: translate(-50%, -100%); }
</style>
<style>
@import "../cahierEvidenceSource.css";
</style>
