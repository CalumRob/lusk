<script setup lang="ts">
/**
 * Shared Cahier multi-series line plot, following the Mobilité raccordement
 * curve grammar: straight segments, no permanent point markers, hover/focus
 * emphasis only, grid + axes + anchored tooltip. Domain-neutral; the owner
 * supplies labels, colours, values and the tooltip reading.
 */
import { computed, ref } from 'vue'
import type {
  CahierFigureAxisTick,
  CahierFigureGeometry,
  CahierFigureTooltipAnchor,
  FigureLegendEntry,
} from '@/fiche/cahierFigureGrammaire'
import type { CahierLineSeries, CahierLineSelection, CahierLineReading } from './cahierLineChart'
import CahierFigureAxisLabels from './CahierFigureAxisLabels.vue'
import CahierFigureFrame from './CahierFigureFrame.vue'
import CahierFigureLegend from './CahierFigureLegend.vue'
import CahierFigureTooltip from './CahierFigureTooltip.vue'
import { useMeasuredCahierFigureGeometry } from './useMeasuredCahierFigureGeometry'

const props = withDefaults(defineProps<{
  title?: string
  xLabels: readonly string[]
  series: readonly CahierLineSeries[]
  yMinimum: number
  yMaximum: number
  yTicks: readonly number[]
  xTitle?: string
  yTitle?: string
  legendLabel?: string
  endLabels?: boolean
  legendOverride?: readonly FigureLegendEntry[]
  legendColorsOverride?: Readonly<Record<string, string>>
  inspect?: 'x' | 'series'
  formatTick?: (value: number) => string
  describe?: (selection: CahierLineSelection) => CahierLineReading | null
}>(), { inspect: 'x', endLabels: false, title: '', xTitle: '', yTitle: '', legendLabel: '' })

const BASE: CahierFigureGeometry = {
  width: 640, height: 300, margin: { top: 22, right: 68, bottom: 62, left: 64 },
}
const plotElement = ref<HTMLElement | null>(null)
const yTickLabels = computed(() => props.yTicks.map((value) => props.formatTick?.(value) ?? String(value)))
const geometry = useMeasuredCahierFigureGeometry(plotElement, yTickLabels, BASE)
const plotWidth = computed(() => geometry.value.width - geometry.value.margin.left - geometry.value.margin.right)
const plotHeight = computed(() => geometry.value.height - geometry.value.margin.top - geometry.value.margin.bottom)
const plotBottom = computed(() => geometry.value.margin.top + plotHeight.value)
const span = computed(() => Math.max(1e-9, props.yMaximum - props.yMinimum))
const xFor = (index: number): number => geometry.value.margin.left
  + (props.xLabels.length > 1 ? index * plotWidth.value / (props.xLabels.length - 1) : plotWidth.value / 2)
const yFor = (value: number): number => geometry.value.margin.top
  + (1 - (value - props.yMinimum) / span.value) * plotHeight.value

const xTicks = computed<readonly CahierFigureAxisTick[]>(() => props.xLabels.map((label, index) => ({
  key: index, label, position: xFor(index),
})))
/** Thin the year rail on narrow figures: endpoints always survive. */
const visibleXTicks = computed<readonly CahierFigureAxisTick[]>(() => {
  const ticks = xTicks.value
  if (ticks.length <= 8) return ticks
  const step = Math.ceil(ticks.length / 8)
  const kept = ticks.filter((_, index) => index % step === 0)
  if (kept.at(-1) !== ticks.at(-1)) { kept.pop(); kept.push(ticks.at(-1)!) }
  return kept
})
const yTickPositions = computed<readonly CahierFigureAxisTick[]>(() => props.yTicks.map((value) => ({
  key: value, label: props.formatTick?.(value) ?? String(value), position: yFor(value),
})))

function pathFor(series: CahierLineSeries): string {
  let started = false
  return series.points.map((value, index) => {
    if (value === null || !Number.isFinite(value)) { started = false; return '' }
    const command = `${started ? 'L' : 'M'}${xFor(index).toFixed(2)},${yFor(value).toFixed(2)}`
    started = true
    return command
  }).filter(Boolean).join(' ')
}
const paths = computed(() => props.series.map((series) => ({ series, d: pathFor(series) })))

const cursor = ref<number | null>(null)
const selectedSeries = ref<string | null>(null)
const selection = computed<CahierLineSelection | null>(() => props.inspect === 'x'
  ? (cursor.value === null ? null : { kind: 'x', index: cursor.value })
  : (selectedSeries.value === null ? null : { kind: 'series', key: selectedSeries.value }))
const reading = computed(() => selection.value && props.describe ? props.describe(selection.value) : null)

const tooltipAnchor = computed<CahierFigureTooltipAnchor | undefined>(() => {
  const sel = selection.value
  if (!sel) return undefined
  let x = 0, y = props.yMinimum
  if (sel.kind === 'x') {
    x = xFor(sel.index)
    for (const series of props.series) y = Math.max(y, series.points[sel.index] ?? props.yMinimum)
  } else {
    const series = props.series.find((item) => item.key === sel.key)
    x = xFor(0)
    y = Math.max(...(series?.points.filter((v): v is number => v !== null) ?? [props.yMinimum]))
  }
  const rendered = plotElement.value?.getBoundingClientRect().width ?? 0
  const tipWidth = rendered > 0 ? Math.min(320, Math.max(0, window.innerWidth - 32), Math.max(0, rendered - 16)) : 0
  const half = rendered > 0 ? tipWidth / 2 / rendered : 0.5
  const xPercent = Math.max(half, Math.min(1 - half, x / geometry.value.width))
  return { x: `${xPercent * 100}%`, y: `${Math.max(0.14, Math.min(0.84, yFor(y) / geometry.value.height)) * 100}%` }
})

function nearestIndex(clientX: number, element: HTMLElement): number | null {
  const rect = element.getBoundingClientRect()
  if (!rect.width || !props.xLabels.length) return null
  const x = ((clientX - rect.left) / rect.width) * geometry.value.width
  let best = 0
  props.xLabels.forEach((_, index) => {
    if (Math.abs(xFor(index) - x) < Math.abs(xFor(best) - x)) best = index
  })
  return best
}
function onPointerMove(event: PointerEvent): void { cursor.value = nearestIndex(event.clientX, event.currentTarget as HTMLElement) }
function onPointerLeave(): void { if (props.inspect === 'x') cursor.value = null }
function onFocus(): void { if (props.inspect === 'x' && cursor.value === null) cursor.value = 0 }
function onKeydown(event: KeyboardEvent): void {
  if (props.inspect !== 'x') return
  if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
    event.preventDefault()
    const delta = event.key === 'ArrowRight' ? 1 : -1
    cursor.value = Math.max(0, Math.min(props.xLabels.length - 1, (cursor.value ?? 0) + delta))
  }
  if (event.key === 'Escape') { event.preventDefault(); cursor.value = null }
}
const hitStyle = computed(() => ({
  left: `${geometry.value.margin.left / geometry.value.width * 100}%`,
  top: `${geometry.value.margin.top / geometry.value.height * 100}%`,
  width: `${plotWidth.value / geometry.value.width * 100}%`,
  height: `${plotHeight.value / geometry.value.height * 100}%`,
}))

/** Stack endpoint labels vertically so seven products never collide. */
const seriesCursorPoints = computed(() => {
  const series = props.series.find((item) => item.key === selectedSeries.value)
  if (!series) return []
  return series.points.flatMap((value, index) => value === null
    ? [] : [{ key: `${series.key}-${index}`, x: xFor(index), y: yFor(value), color: series.color }])
})

const endLabelRows = computed(() => {
  if (!props.endLabels || props.xLabels.length < 2) return []
  return [props.xLabels.length - 1].map((end) => {
    const entries = props.series.flatMap((series) => {
      const value = series.points[end]
      return value === null ? [] : [{ key: series.key, label: series.label, color: series.color, wanted: yFor(value), value }]
    }).sort((a, b) => a.wanted - b.wanted)
    let previous = geometry.value.margin.top - 20
    const placed = entries.map((entry) => {
      const y = Math.max(entry.wanted, previous + 28)
      previous = y
      return { ...entry, y }
    })
    const overflow = (placed.at(-1)?.y ?? 0) - (plotBottom.value - 4)
    if (overflow > 0) placed.forEach((entry) => { entry.y = Math.max(geometry.value.margin.top, entry.y - overflow) })
    return { end, entries: placed }
  })
})

const legend = computed<readonly FigureLegendEntry[]>(() => props.legendOverride?.length ? props.legendOverride : props.series.map((series) => ({
  key: series.key, label: series.label,
  marker: series.comparison ? 'dash' as const : 'line' as const,
})))
const legendColors = computed<Readonly<Record<string, string>>>(() => props.legendColorsOverride
  ? props.legendColorsOverride
  : Object.fromEntries(props.series.map((series) => [series.key, series.color])))
const accessible = computed(() => `${props.title}. ${props.xLabels.join(', ')}.`)
</script>

<template>
  <figure class="cahier-line-chart">
    <figcaption v-if="title" class="cahier-figure-title">{{ title }}</figcaption>
    <CahierFigureFrame size="compact" :geometry="geometry" :x-title="xTitle" :y-title="yTitle">
      <template #plot>
        <div ref="plotElement" class="cahier-line-chart__plot cahier-figure-plot">
          <svg class="cahier-line-chart__svg" :viewBox="`0 0 ${geometry.width} ${geometry.height}`"
            preserveAspectRatio="xMidYMid meet" role="img" :aria-label="accessible">
            <g class="cahier-line-chart__grid" aria-hidden="true">
              <line v-for="tick in yTickPositions" :key="`y-${tick.key}`"
                :x1="geometry.margin.left" :x2="geometry.width - geometry.margin.right" :y1="tick.position" :y2="tick.position" />
              <line v-for="tick in visibleXTicks" :key="`x-${tick.key}`"
                :x1="tick.position" :x2="tick.position" :y1="geometry.margin.top" :y2="plotBottom" />
              <line class="cahier-line-chart__axis" :x1="geometry.margin.left"
                :x2="geometry.width - geometry.margin.right" :y1="plotBottom" :y2="plotBottom" />
            </g>
            <g class="cahier-line-chart__series" aria-hidden="true">
              <path v-for="item in paths" :key="item.series.key" :d="item.d"
                :class="{ 'is-comparison': item.series.comparison, 'is-selected': selectedSeries === item.series.key }"
                :stroke="item.series.color" fill="none" />
            </g>
            <g v-if="inspect === 'x' && cursor !== null" class="cahier-line-chart__cursor" aria-hidden="true">
              <line :x1="xFor(cursor)" :x2="xFor(cursor)" :y1="geometry.margin.top" :y2="plotBottom" />
              <circle v-for="line in series" :key="line.key"
                :cx="xFor(cursor)" :cy="yFor(line.points[cursor] ?? yMinimum)" r="3.5"
                :fill="'var(--paper, var(--editorial-paper))'" :stroke="line.color" />
            </g>
            <g v-if="inspect === 'series' && selectedSeries" class="cahier-line-chart__cursor" aria-hidden="true">
              <circle v-for="point in seriesCursorPoints" :key="point.key"
                :cx="point.x" :cy="point.y" r="3.5"
                :fill="'var(--paper, var(--editorial-paper))'" :stroke="point.color" />
            </g>
            <g v-if="endLabelRows.length" class="cahier-line-chart__end-labels" aria-hidden="true">
              <template v-for="row in endLabelRows" :key="row.end">
                <text v-for="entry in row.entries" :key="`${row.end}-${entry.key}`"
                  :x="row.end === 0 ? geometry.margin.left + 6 : geometry.width - geometry.margin.right - 6"
                  :y="entry.y" :text-anchor="row.end === 0 ? 'start' : 'end'" :fill="entry.color">{{ entry.label }}</text>
              </template>
            </g>
            <g v-if="inspect === 'series'" class="cahier-line-chart__hits">
              <path v-for="item in paths" :key="`hit-${item.series.key}`" :d="item.d"
                class="cahier-line-chart__series-hit" @mouseenter="selectedSeries = item.series.key"
                @mouseleave="selectedSeries = null" @focus="selectedSeries = item.series.key" @blur="selectedSeries = null"
                tabindex="0" role="button" :aria-label="item.series.label" />
            </g>
          </svg>
          <CahierFigureAxisLabels :geometry="geometry" :x-ticks="visibleXTicks" :y-ticks="yTickPositions" :x-label-offset="8" />
          <template v-if="inspect === 'x'">
            <button type="button" class="cahier-line-chart__hit" :style="hitStyle"
              aria-label="Explorer les valeurs. Flèches gauche et droite pour changer de repère."
              @pointermove="onPointerMove" @pointerleave="onPointerLeave" @focus="onFocus" @blur="onPointerLeave"
              @keydown="onKeydown" />
          </template>
          <CahierFigureTooltip v-if="reading" class="cahier-line-chart__tooltip cahier-figure-tooltip--chart"
            :title="reading.title" :rows="reading.rows" :anchor="tooltipAnchor" aria-live="polite" />
        </div>
      </template>
    </CahierFigureFrame>
    <CahierFigureLegend v-if="legend.length" :entries="legend" :mark-colors="legendColors" :label="legendLabel" />
  </figure>
</template>

<style scoped>
.cahier-line-chart { display: grid; gap: var(--space-3); min-width: 0; margin: 0; }
.cahier-line-chart__plot { position: relative; width: 100%; }
.cahier-line-chart__svg { display: block; width: 100%; height: auto; overflow: visible; }
.cahier-line-chart__grid line { stroke: color-mix(in srgb, var(--cahier-theme) 17%, transparent); stroke-width: 1; }
.cahier-line-chart__grid .cahier-line-chart__axis { stroke: var(--cahier-theme-strong); stroke-width: 1.5; }
.cahier-line-chart__series path { stroke-width: 2.5; stroke-linecap: round; stroke-linejoin: round; }
.cahier-line-chart__series path.is-comparison { stroke-width: 2; stroke-dasharray: 10 6; opacity: 0.72; }
.cahier-line-chart__series path.is-selected { stroke-width: 3.5; }
.cahier-line-chart__cursor line { stroke: color-mix(in srgb, var(--cahier-theme) 38%, transparent); stroke-width: 1; }
.cahier-line-chart__end-labels text { font: var(--type-figure-label); letter-spacing: normal; }
.cahier-line-chart__hit {
  position: absolute; margin: 0; padding: 0; border: 0; background: transparent;
  cursor: crosshair; touch-action: manipulation;
}
.cahier-line-chart__hit:focus-visible { outline: var(--focus-ring); outline-offset: -2px; }
.cahier-line-chart__series-hit { fill: none; stroke: transparent; stroke-width: 14; pointer-events: stroke; cursor: help; }
.cahier-line-chart__series-hit:focus-visible { outline: var(--focus-ring); }
.cahier-line-chart__tooltip { width: min(320px, calc(100vw - 32px)); max-width: calc(100% - 16px); pointer-events: none; }
</style>
