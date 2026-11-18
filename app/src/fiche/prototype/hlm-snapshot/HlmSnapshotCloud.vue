<script setup lang="ts">
import { computed, inject, onBeforeUnmount, onMounted, ref, useId, watch } from 'vue'
import { routeLocationKey, routerKey } from 'vue-router'
import { ArrowLeft, ArrowRight, Circle, RotateCcw, ZoomIn, ZoomOut } from 'lucide-vue-next'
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
import { PARAM_COMPARAISON } from '@/fiche/comparisonContext'
import { cloudTooltipAnchor, nearestCloudPoint } from './cloudGeometry'
import {
  axisTicks,
  CLOUD_DRAG_TOLERANCE,
  CLOUD_ZOOM_MAX,
  CLOUD_ZOOM_MIN,
  CLOUD_ZOOM_STEP,
  clampCloudZoom,
  panOrigin,
  visibleSpan,
  wheelZoomFactor,
  zoomOrigin,
} from './cloudViewport'

const props = defineProps<{ evidence: HabitatSruEvidence }>()
const router = inject(routerKey, null)
const route = inject(routeLocationKey, null)
const scrollport = ref<HTMLElement | null>(null)
const plot = ref<HTMLElement | null>(null)
const renderedWidth = ref(440)
const scrollLeft = ref(0)
const viewportWidth = ref(440)
const maxScroll = ref(0)
const scrollportId = `hlm-cloud-plot-${useId()}`
const tooltipId = `hlm-cloud-tooltip-${useId()}`
const clipId = `hlm-cloud-clip-${useId()}`
const selectedCode = ref<string | null>(null)
const pinnedCode = ref<string | null>(null)
const zoom = ref(CLOUD_ZOOM_MIN)
const originX = ref(0)
const originY = ref(0)
const zoomed = computed(() => zoom.value > CLOUD_ZOOM_MIN)
const scrollable = computed(() => maxScroll.value > 1 || zoomed.value)
let observer: ResizeObserver | undefined
let drag: { id: number; startX: number; startY: number; x: number; y: number; moved: boolean } | null = null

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
const plotWidth = computed(() => geometry.value.width - geometry.value.margin.left - geometry.value.margin.right)
const plotHeight = computed(() => geometry.value.height - geometry.value.margin.top - geometry.value.margin.bottom)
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
const maximum = computed(() => Math.max(5, Math.ceil(Math.max(
  props.evidence.target ?? 0,
  ...points.value.flatMap((point) => [point.x, point.y]),
) / 5) * 5))
const span = computed(() => visibleSpan(maximum.value, zoom.value))
watch([memberView, () => props.evidence.territory.code, maximum], () => {
  selectedCode.value = pinnedCode.value = null
  resetZoom()
  scrollport.value?.scrollTo({ left: 0 })
})
const x = (value: number) => geometry.value.margin.left + (value - originX.value) / span.value * plotWidth.value
const y = (value: number) => geometry.value.height - geometry.value.margin.bottom - (value - originY.value) / span.value * plotHeight.value
const plotted = computed(() => points.value.map((point) => {
  const px = x(point.x)
  const py = y(point.y)
  const inside = px >= geometry.value.margin.left && px <= geometry.value.width - geometry.value.margin.right
    && py >= geometry.value.margin.top && py <= geometry.value.height - geometry.value.margin.bottom
  return { point, x: px, y: py, inside }
}))
const xTicks = computed(() => axisTicks(originX.value, span.value, maximum.value)
  .map((tick) => ({ key: tick.value, position: x(tick.value), label: number(tick.value, tick.digits) })))
const yTicks = computed(() => axisTicks(originY.value, span.value, maximum.value)
  .map((tick) => ({ key: tick.value, position: y(tick.value), label: number(tick.value, tick.digits) })))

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
  const { margin, width, height } = geometry.value
  if (px < margin.left || px > width - margin.right || py < margin.top || py > height - margin.bottom) return null
  const anchorEnd = px > width - margin.right - 100
  const below = py < margin.top + 18
  return {
    x: px + (anchorEnd ? -8 : 8),
    y: py + (below ? 16 : -8),
    anchor: anchorEnd ? 'end' : 'start',
  }
})

const canPanBack = computed(() => zoomed.value ? originX.value > 1e-9 : scrollLeft.value > 1)
const canPanForward = computed(() => zoomed.value
  ? originX.value < maximum.value - span.value - 1e-9
  : scrollLeft.value < maxScroll.value - 1)

function clampUnit(value: number): number {
  return Math.min(1, Math.max(0, value))
}
/** Cursor position as fractions of the plot: fx from the left, fy from the bottom. */
function plotFraction(event: { clientX: number; clientY: number }, svg: SVGSVGElement): { fx: number; fy: number } {
  const box = svg.getBoundingClientRect()
  if (!box.width || !box.height) return { fx: 0.5, fy: 0.5 }
  const px = (event.clientX - box.left) * geometry.value.width / box.width
  const py = (event.clientY - box.top) * geometry.value.height / box.height
  return {
    fx: clampUnit((px - geometry.value.margin.left) / plotWidth.value),
    fy: clampUnit((geometry.value.height - geometry.value.margin.bottom - py) / plotHeight.value),
  }
}
function pointAtPointer(event: PointerEvent) {
  const svg = event.currentTarget as SVGSVGElement
  const box = svg.getBoundingClientRect()
  if (!box.width || !box.height) return null
  const px = (event.clientX - box.left) * geometry.value.width / box.width
  const py = (event.clientY - box.top) * geometry.value.height / box.height
  const candidates = plotted.value.filter((plot) => plot.inside)
  return nearestCloudPoint(candidates, px, py, 24 * geometry.value.width / box.width)?.point ?? null
}

/** Zoom to `next`, keeping the data under the anchor fractions fixed. Returns whether it changed. */
function setZoom(next: number, fx = 0.5, fy = 0.5): boolean {
  const target = clampCloudZoom(next)
  if (target === zoom.value) return false
  originX.value = zoomOrigin(originX.value, maximum.value, zoom.value, target, fx)
  originY.value = zoomOrigin(originY.value, maximum.value, zoom.value, target, fy)
  zoom.value = target
  return true
}
function zoomIn(): void { setZoom(zoom.value * CLOUD_ZOOM_STEP) }
function zoomOut(): void { setZoom(zoom.value / CLOUD_ZOOM_STEP) }
function resetZoom(): void {
  zoom.value = CLOUD_ZOOM_MIN
  originX.value = 0
  originY.value = 0
}
/** Shift the zoomed window by pixels of the plot (positive x: content moves right). */
function panBy(pixelsX: number, pixelsY: number): void {
  if (!zoomed.value) return
  originX.value = panOrigin(originX.value, maximum.value, span.value, pixelsX, plotWidth.value)
  originY.value = panOrigin(originY.value, maximum.value, span.value, pixelsY, plotHeight.value, true)
}
function onWheel(event: WheelEvent): void {
  const pinch = event.ctrlKey || event.metaKey
  if (!pinch && !zoomed.value) return
  const { fx, fy } = plotFraction(event, event.currentTarget as SVGSVGElement)
  const changed = setZoom(zoom.value * wheelZoomFactor(event.deltaY, event.deltaMode), fx, fy)
  if (pinch || changed) event.preventDefault()
}
function onPointerDown(event: PointerEvent): void {
  if (event.button !== 0) return
  drag = { id: event.pointerId, startX: event.clientX, startY: event.clientY, x: event.clientX, y: event.clientY, moved: false }
  ;(event.currentTarget as Element).setPointerCapture?.(event.pointerId)
}
function onPointerMove(event: PointerEvent): void {
  if (drag !== null && drag.id === event.pointerId) {
    if (!drag.moved && Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) > CLOUD_DRAG_TOLERANCE) {
      drag.moved = true
    }
    if (drag.moved) {
      const box = (event.currentTarget as SVGSVGElement).getBoundingClientRect()
      if (box.width && box.height) {
        panBy(
          (event.clientX - drag.x) * geometry.value.width / box.width,
          (event.clientY - drag.y) * geometry.value.height / box.height,
        )
      }
      drag.x = event.clientX
      drag.y = event.clientY
      return
    }
  }
  if (event.pointerType !== 'mouse') return
  selectedCode.value = pointAtPointer(event)?.code ?? null
  pinnedCode.value = null
}
function onPointerUp(event: PointerEvent): void {
  if (drag !== null && drag.id === event.pointerId) {
    const moved = drag.moved
    drag = null
    if (moved) return
  }
  const point = pointAtPointer(event)
  selectedCode.value = point?.code ?? null
  pinnedCode.value = point?.code ?? null
  if (point) openTerritory(point.code)
}
function onPointerCancel(event: PointerEvent): void {
  if (drag !== null && drag.id === event.pointerId) drag = null
}
function onPointerLeave(): void {
  if (pinnedCode.value === null) selectedCode.value = null
}
function queryText(value: unknown): string | undefined {
  const first = Array.isArray(value) ? value[0] : value
  return typeof first === 'string' ? first : undefined
}
/** Open a plotted territory in a new tab, keeping theme, prototype and the comparison selection. */
function openTerritory(code: string): void {
  if (!router) return
  const current = route?.query ?? {}
  const query: Record<string, string> = {
    theme: queryText(current.theme) ?? 'habitat',
    prototype: queryText(current.prototype) ?? 'hlm',
  }
  const comparison = queryText(current[PARAM_COMPARAISON])
  if (comparison !== undefined) query[PARAM_COMPARAISON] = comparison
  const { href } = router.resolve({ name: 'territoire', params: { type: kind.value, id: code }, query })
  window.open(href, '_blank', 'noopener')
}
function syncScroll(): void {
  if (!scrollport.value?.clientWidth) return
  scrollLeft.value = scrollport.value.scrollLeft
  viewportWidth.value = scrollport.value.clientWidth
  maxScroll.value = scrollport.value.scrollWidth - viewportWidth.value
}
/** Pan buttons and keys: the zoomed window when zoomed, otherwise the horizontal overflow. */
function pan(direction: -1 | 1): void {
  if (zoomed.value) {
    panBy(-direction * plotWidth.value / 4, 0)
    return
  }
  if (direction < 0 ? scrollLeft.value <= 1 : scrollLeft.value >= maxScroll.value - 1) return
  scrollport.value?.scrollBy({ left: direction * Math.max(48, viewportWidth.value * 0.4) })
}
function onScrollKeydown(event: KeyboardEvent): void {
  if (!scrollable.value || (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight')) return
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
  if (event.key === 'Enter') {
    if (active.value) {
      event.preventDefault()
      openTerritory(active.value.code)
    }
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
    <!-- Fixed five-slot row: every slot is always rendered, so nothing reflows when
      pan arrows become usable, unavailable or hidden. Pan arrows are hidden with
      visibility (space kept) when there is nothing to pan. -->
    <div class="snapshot-cloud-tools" role="group" aria-label="Zoom et défilement du graphique">
      <CahierActionButton class="snapshot-cloud-tool" :class="{ 'is-unavailable': !scrollable }"
        aria-label="Défiler vers la gauche" title="Défiler vers la gauche" :aria-controls="scrollportId"
        :disabled="!scrollable || !canPanBack" @click="pan(-1)">
        <ArrowLeft />
      </CahierActionButton>
      <CahierActionButton class="snapshot-cloud-tool" aria-label="Dézoomer" title="Dézoomer"
        :disabled="!zoomed" @click="zoomOut">
        <ZoomOut />
      </CahierActionButton>
      <CahierActionButton class="snapshot-cloud-tool" aria-label="Zoomer" title="Zoomer"
        :disabled="zoom >= CLOUD_ZOOM_MAX" @click="zoomIn">
        <ZoomIn />
      </CahierActionButton>
      <CahierActionButton class="snapshot-cloud-tool" aria-label="Réinitialiser le zoom" title="Réinitialiser le zoom"
        :disabled="!zoomed" @click="resetZoom">
        <RotateCcw />
      </CahierActionButton>
      <CahierActionButton class="snapshot-cloud-tool" :class="{ 'is-unavailable': !scrollable }"
        aria-label="Défiler vers la droite" title="Défiler vers la droite" :aria-controls="scrollportId"
        :disabled="!scrollable || !canPanForward" @click="pan(1)">
        <ArrowRight />
      </CahierActionButton>
    </div>
    <p v-if="!points.length" class="cahier-evidence-source">Aucun point disponible pour cette vue.</p>
    <div :id="scrollportId" ref="scrollport" class="snapshot-cloud-scroll" role="region" :tabindex="scrollable ? 0 : -1"
      :aria-label="scrollable ? 'Graphique défilant : flèches gauche et droite pour faire défiler' : 'Graphique'"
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
            :class="{ 'is-zoomed': zoomed }"
            :viewBox="`0 0 ${geometry.width} ${geometry.height}`"
            role="img"
            tabindex="0"
            :aria-label="`${points.length} ${unit}. ${focalPoint ? `Repère : ${focalPoint.name}. ` : ''}Flèches gauche et droite pour examiner les points ; Entrée ou clic pour ouvrir le territoire dans un nouvel onglet ; Échap pour fermer le détail.`"
            :aria-describedby="active ? tooltipId : undefined"
            @keydown="onKeydown"
            @focus="onFocus"
            @blur="onBlur"
            @wheel="onWheel"
            @pointerdown="onPointerDown"
            @pointermove="onPointerMove"
            @pointerup="onPointerUp"
            @pointercancel="onPointerCancel"
            @pointerleave="onPointerLeave"
          >
            <defs>
              <clipPath :id="clipId">
                <rect :x="geometry.margin.left" :y="geometry.margin.top" :width="plotWidth" :height="plotHeight" />
              </clipPath>
            </defs>
            <CahierFigureAxes :geometry="geometry" :x-ticks="xTicks" :y-ticks="yTicks" :show-labels="false" />
            <g :clip-path="`url(#${clipId})`">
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
.snapshot-cloud-tools { display: flex; flex-wrap: nowrap; justify-content: center; align-items: center; gap: var(--space-1); margin-block: var(--space-2); }
.snapshot-cloud-tools .snapshot-cloud-tool { display: inline-grid; place-items: center; flex: none; min-inline-size: var(--space-8); min-block-size: var(--space-8); padding: 0; }
.snapshot-cloud-tools .snapshot-cloud-tool svg { inline-size: 1.25em; block-size: 1.25em; }
.snapshot-cloud-tools .snapshot-cloud-tool.is-unavailable { visibility: hidden; }
.snapshot-cloud-scroll { overflow-x: auto; }
.snapshot-cloud-scroll > .cahier-figure-frame { min-inline-size: 440px; }
.snapshot-cloud-plot { position: relative; width: 100%; -webkit-tap-highlight-color: transparent; }
.snapshot-cloud-svg { display: block; width: 100%; height: 100%; overflow: visible; cursor: pointer; user-select: none; -webkit-tap-highlight-color: transparent; }
.snapshot-cloud-svg.is-zoomed { cursor: grab; touch-action: none; }
.snapshot-cloud-svg.is-zoomed:active { cursor: grabbing; }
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
