<script setup lang="ts">
import { computed, ref, useId } from 'vue'

import type {
  CahierFigureAxisTick,
  CahierFigureTooltipAnchor,
  CahierGroupedBarSegment,
  CahierGroupedVerticalBarFigureData,
  CahierGroupedVerticalBarSeries,
  CahierTooltipRow,
  FigureLegendEntry,
} from '@/fiche/cahierFigureGrammaire'
import {
  cahierChartTooltipXShare,
  cahierIntegerYAxisScale,
} from '@/fiche/cahierFigureGrammaire'
import type { CahierFigureGeometry } from '@/fiche/cahierFigureGrammaire'
import {
  groupedBarAccessibleLabel,
  groupedBarCategoryAria,
  groupedBarTooltipRows,
  visibleGroupedBarSeries,
} from './cahierFigureReadings'
import CahierFigureAxisLabels from './CahierFigureAxisLabels.vue'
import CahierFigureFrame from './CahierFigureFrame.vue'
import CahierFigureLegend from './CahierFigureLegend.vue'
import CahierFigureTooltip from './CahierFigureTooltip.vue'
import { useMeasuredCahierFigureGeometry } from './useMeasuredCahierFigureGeometry'

const props = withDefaults(defineProps<{
  figure: CahierGroupedVerticalBarFigureData
  hiddenSeriesKeys?: readonly string[]
}>(), {
  hiddenSeriesKeys: () => [],
})

const BASE_FIGURE_GEOMETRY = {
  width: 640,
  height: 300,
  margin: { top: 22, right: 68, bottom: 62, left: 64 },
} as const satisfies CahierFigureGeometry
const BAR_GAP = 2
const MAX_BAR_WIDTH = 12
const plotElement = ref<HTMLElement | null>(null)

function formatAxisTick(value: number): string {
  return props.figure.formatAxisTick?.(value)
    ?? new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 }).format(value)
}

const categoryCount = computed(() => props.figure.categories.length)
const visibleSeries = computed(() => visibleGroupedBarSeries(props.figure, props.hiddenSeriesKeys))
const seriesCount = computed(() => visibleSeries.value.length)
const finiteValues = computed(() => visibleSeries.value.flatMap((series) =>
  series.values.flatMap((value, categoryIndex) => {
    // Stacked mode: the drawn height is the sum of positive segments, so the
    // axis domain reads that sum, not the series value (grammar contract).
    const segments = series.segments?.[categoryIndex]
    const effective = segments === null || segments === undefined
      ? value
      : segments.reduce((total, segment) => total + (segment.value !== null && segment.value !== undefined
        && Number.isFinite(segment.value) && segment.value > 0 ? segment.value : 0), 0)
    return effective === null || effective === undefined || !Number.isFinite(effective) ? [] : [effective]
  }),
))
const yDomain = computed(() => cahierIntegerYAxisScale(finiteValues.value))
const yTickLabels = computed(() => yDomain.value.ticks.map(formatAxisTick))
const figureGeometry = useMeasuredCahierFigureGeometry(
  plotElement,
  yTickLabels,
  BASE_FIGURE_GEOMETRY,
)
const plotWidth = computed(() => figureGeometry.value.width -
  figureGeometry.value.margin.left - figureGeometry.value.margin.right)
const plotHeight = computed(() => figureGeometry.value.height -
  figureGeometry.value.margin.top - figureGeometry.value.margin.bottom)
const plotBottom = computed(() => figureGeometry.value.margin.top + plotHeight.value)

function yFor(value: number): number {
  const span = yDomain.value.maximum - yDomain.value.minimum
  return figureGeometry.value.margin.top + (1 - (value - yDomain.value.minimum) / span) * plotHeight.value
}

const groupWidth = computed(() => plotWidth.value / Math.max(1, categoryCount.value))

function barWidth(): number {
  if (seriesCount.value === 0) return 0
  const available = groupWidth.value * 0.84 - (seriesCount.value - 1) * BAR_GAP
  return Math.max(1.5, Math.min(MAX_BAR_WIDTH, available / seriesCount.value))
}

function barX(categoryIndex: number, seriesIndex: number): number {
  const width = barWidth()
  const clusterWidth = width * seriesCount.value + BAR_GAP * (seriesCount.value - 1)
  return figureGeometry.value.margin.left + categoryIndex * groupWidth.value +
    (groupWidth.value - clusterWidth) / 2 + seriesIndex * (width + BAR_GAP)
}

function barHeight(value: number): number {
  return Math.max(1, Math.abs(yFor(value) - yFor(0)))
}

/**
 * Opt-in stacked segments for one bar.
 * null = no segments declared here, so the plain single-rect bar applies;
 * [] = stacked bar with nothing positive to draw (zero-height: no sliver).
 */
function isDrawnSegment(segment: CahierGroupedBarSegment): boolean {
  return segment.value !== null && segment.value !== undefined
    && Number.isFinite(segment.value) && segment.value > 0
}

function positiveSegments(series: CahierGroupedVerticalBarSeries, categoryIndex: number): readonly CahierGroupedBarSegment[] | null {
  const segments = series.segments?.[categoryIndex]
  if (segments === null || segments === undefined) return null
  return segments.filter(isDrawnSegment)
}

function segmentBase(segments: readonly CahierGroupedBarSegment[], index: number): number {
  return segments.slice(0, index).reduce((total, segment) => total + (segment.value ?? 0), 0)
}

const hatchIdPrefix = useId()
interface HatchPattern { key: string; id: string; base: string; line: string }
const hatchPatterns = computed<HatchPattern[]>(() => {
  const patterns = new Map<string, HatchPattern>()
  for (const series of visibleSeries.value) {
    for (const segments of series.segments ?? []) {
      for (const segment of segments ?? []) {
        if (segment.pattern !== 'hatch' || !isDrawnSegment(segment)) continue
        const key = `${series.key}:${segment.key}`
        if (!patterns.has(key)) patterns.set(key, { key, id: '', base: segment.color, line: series.color })
      }
    }
  }
  return [...patterns.values()].map((pattern, index) => ({ ...pattern, id: `${hatchIdPrefix}-hatch-${index}` }))
})
function hatchPatternFor(seriesKey: string, segmentKey: string): HatchPattern | undefined {
  return hatchPatterns.value.find((pattern) => pattern.key === `${seriesKey}:${segmentKey}`)
}
function hatchPatternId(series: CahierGroupedVerticalBarSeries, segment: CahierGroupedBarSegment): string {
  return `url(#${hatchPatternFor(series.key, segment.key)?.id ?? `${hatchIdPrefix}-hatch--1`})`
}

const segmentLegend = computed(() => {
  const label = props.figure.segmentLegendLabel
  if (!label) return null
  // Union across every visible series of kinds with a drawn (positive)
  // segment — the primitive itself excludes zero/null segments here, never
  // relying on the caller to pre-filter. First drawn occurrence wins for
  // colour and label, so the focal family's tints lead; a hatched kind
  // references that very occurrence's SVG pattern (single hatch definition).
  const byKey = new Map<string, { segment: CahierGroupedBarSegment; seriesKey: string }>()
  for (const series of visibleSeries.value) {
    for (const segments of series.segments ?? []) {
      for (const segment of segments ?? []) {
        if (!isDrawnSegment(segment)) continue
        if (!byKey.has(segment.key)) byKey.set(segment.key, { segment, seriesKey: series.key })
      }
    }
  }
  if (!byKey.size) return null
  const ordered = [...byKey.values()]
  const listed = props.figure.segmentOrder ?? []
  ordered.sort((a, b) => {
    const rank = (key: string) => {
      const index = listed.indexOf(key)
      return index >= 0 ? index : listed.length
    }
    return rank(a.segment.key) - rank(b.segment.key)
  })
  const entries: FigureLegendEntry[] = ordered.map(({ segment, seriesKey }) => {
    const pattern = segment.pattern === 'hatch' ? hatchPatternFor(seriesKey, segment.key) : undefined
    return {
      key: segment.key,
      label: segment.label,
      marker: 'dot' as const,
      ...(pattern ? { markPatternId: pattern.id } : {}),
    }
  })
  const markColors = Object.fromEntries(ordered.map(({ segment }) => [segment.key, segment.color]))
  return { label, entries, markColors }
})

const xTicks = computed<CahierFigureAxisTick[]>(() => props.figure.categories.map((category, index) => ({
  key: category.key,
  position: figureGeometry.value.margin.left + (index + 0.5) * groupWidth.value,
  label: category.axisLabel,
})))

const yTicks = computed<CahierFigureAxisTick[]>(() => yDomain.value.ticks.map((value) => ({
  key: value,
  position: yFor(value),
  label: formatAxisTick(value),
})))

const selectedCategoryIndex = ref<number | null>(null)

function selectCategory(index: number): void {
  selectedCategoryIndex.value = index
}

function clearCategory(index: number): void {
  if (selectedCategoryIndex.value === index) selectedCategoryIndex.value = null
}

function categoryLabel(index: number): string {
  return groupedBarCategoryAria(props.figure, index, props.hiddenSeriesKeys)
}

const tooltipRows = computed<readonly CahierTooltipRow[]>(() =>
  groupedBarTooltipRows(props.figure, selectedCategoryIndex.value, props.hiddenSeriesKeys))

const selectedCategoryTitle = computed(() => selectedCategoryIndex.value === null
  ? ''
  : props.figure.categories[selectedCategoryIndex.value]!.label)

const activeTooltipRows = computed<readonly CahierTooltipRow[]>(() => {
  const base = tooltipRows.value
  const extra = selectedCategoryIndex.value === null ? null : props.figure.categoryRows?.[selectedCategoryIndex.value]
  if (props.figure.replaceRows && extra?.length) return extra
  return extra?.length ? [...base, ...extra] : base
})

const tooltipAnchor = computed<CahierFigureTooltipAnchor | undefined>(() => {
  if (selectedCategoryIndex.value === null) return undefined
  const values = props.figure.series.flatMap((series) => {
    const value = series.values[selectedCategoryIndex.value!]
    return value === null || value === undefined || !Number.isFinite(value) ? [] : [value]
  })
  const highest = Math.max(0, ...values)
  const rendered = plotElement.value?.getBoundingClientRect().width ?? 0
  const share = (figureGeometry.value.margin.left + (selectedCategoryIndex.value + 0.5) * groupWidth.value) / figureGeometry.value.width
  return {
    x: `${cahierChartTooltipXShare(share, rendered, window.innerWidth) * 100}%`,
    y: `${Math.max(0.14, Math.min(0.84, yFor(highest) / figureGeometry.value.height)) * 100}%`,
  }
})

const accessibleLabel = computed(() =>
  groupedBarAccessibleLabel(props.figure, props.hiddenSeriesKeys))

function categoryHitboxStyle(index: number): Record<string, string> {
  return {
    left: `${(figureGeometry.value.margin.left + index * groupWidth.value) / figureGeometry.value.width * 100}%`,
    top: `${figureGeometry.value.margin.top / figureGeometry.value.height * 100}%`,
    width: `${groupWidth.value / figureGeometry.value.width * 100}%`,
    height: `${plotHeight.value / figureGeometry.value.height * 100}%`,
  }
}
</script>

<template>
  <CahierFigureFrame
    class="cahier-grouped-vertical-bar-chart"
    size="compact"
    :geometry="figureGeometry"
    :x-title="figure.xAxisTitle"
    :y-title="figure.yAxisTitle"
  >
    <template #plot>
      <div ref="plotElement" class="cahier-grouped-vertical-bar-chart__plot cahier-figure-plot">
        <svg
          class="cahier-grouped-vertical-bar-chart__svg"
          :viewBox="`0 0 ${figureGeometry.width} ${figureGeometry.height}`"
          preserveAspectRatio="xMidYMid meet"
          role="img"
          :aria-label="accessibleLabel"
        >
          <g class="cahier-grouped-vertical-bar-chart__grid" aria-hidden="true">
            <line v-for="tick in yTicks" :key="`y-${tick.key}`" :x1="figureGeometry.margin.left" :x2="figureGeometry.width - figureGeometry.margin.right" :y1="tick.position" :y2="tick.position" />
          </g>
          <line class="cahier-grouped-vertical-bar-chart__baseline cahier-figure-baseline" aria-hidden="true" :x1="figureGeometry.margin.left" :x2="figureGeometry.width - figureGeometry.margin.right" :y1="plotBottom" :y2="plotBottom" />
          <defs v-if="hatchPatterns.length" aria-hidden="true">
            <pattern
              v-for="pattern in hatchPatterns"
              :id="pattern.id"
              width="5"
              height="5"
              patternUnits="userSpaceOnUse"
              patternTransform="rotate(45)"
            >
              <rect width="5" height="5" :fill="pattern.base" />
              <line x1="0" y1="0" x2="0" y2="5" :stroke="pattern.line" stroke-width="2" />
            </pattern>
          </defs>
          <g v-for="(series, seriesIndex) in visibleSeries" :key="series.key">
            <template v-for="(category, categoryIndex) in figure.categories" :key="`${series.key}-${category.key}`">
              <template v-if="positiveSegments(series, categoryIndex) !== null">
                <rect
                  v-for="(segment, segmentIndex) in positiveSegments(series, categoryIndex)!"
                  :key="segment.key"
                  class="cahier-grouped-vertical-bar-chart__segment"
                  :data-series-key="series.key"
                  :data-category-key="category.key"
                  :data-segment-key="segment.key"
                  :x="barX(categoryIndex, seriesIndex)"
                  :y="yFor(segmentBase(positiveSegments(series, categoryIndex)!, segmentIndex) + segment.value!)"
                  :width="barWidth()"
                  :height="Math.abs(yFor(segmentBase(positiveSegments(series, categoryIndex)!, segmentIndex)) - yFor(segmentBase(positiveSegments(series, categoryIndex)!, segmentIndex) + segment.value!))"
                  :fill="segment.pattern === 'hatch' ? hatchPatternId(series, segment) : segment.color"
                  aria-hidden="true"
                />
              </template>
              <template v-else-if="series.values[categoryIndex] !== null && series.values[categoryIndex] !== undefined && Number.isFinite(series.values[categoryIndex])">
                <rect
                  class="cahier-grouped-vertical-bar-chart__bar"
                  :x="barX(categoryIndex, seriesIndex)"
                  :y="Math.min(yFor(series.values[categoryIndex]!), yFor(0))"
                  :width="barWidth()"
                  :height="barHeight(series.values[categoryIndex]!)"
                  :fill="series.color"
                  aria-hidden="true"
                />
              </template>
            </template>
          </g>
        </svg>
        <CahierFigureAxisLabels :geometry="figureGeometry" :x-ticks="xTicks" :y-ticks="yTicks" :x-label-offset="8" />
        <div class="cahier-grouped-vertical-bar-chart__hitboxes" role="group" :aria-label="`Détails par ${(figure.xAxisTitle ?? 'catégorie').toLocaleLowerCase('fr-FR')}`">
          <button
            v-for="(category, index) in figure.categories"
            :key="category.key"
            class="cahier-grouped-vertical-bar-chart__category-hitbox"
            type="button"
            :style="categoryHitboxStyle(index)"
            :aria-label="categoryLabel(index)"
            @mouseenter="selectCategory(index)"
            @mouseleave="clearCategory(index)"
            @focus="selectCategory(index)"
            @blur="clearCategory(index)"
            @click="selectCategory(index)"
          />
        </div>
        <CahierFigureTooltip
          v-if="selectedCategoryIndex !== null"
          class="cahier-grouped-vertical-bar-chart__tooltip cahier-figure-tooltip--chart"
          :title="selectedCategoryTitle"
          :rows="activeTooltipRows"
          :anchor="tooltipAnchor"
          aria-live="polite"
        />
      </div>
    </template>
    <CahierFigureLegend
      v-if="segmentLegend"
      :entries="segmentLegend.entries"
      :mark-colors="segmentLegend.markColors"
      :label="segmentLegend.label"
    />
  </CahierFigureFrame>
</template>

<style scoped>
.cahier-grouped-vertical-bar-chart { width: 100%; min-width: 0; }
.cahier-grouped-vertical-bar-chart__plot { position: relative; width: 100%; }
.cahier-grouped-vertical-bar-chart__svg { display: block; width: 100%; height: auto; overflow: visible; }
.cahier-grouped-vertical-bar-chart__grid line { stroke: color-mix(in srgb, var(--cahier-theme) 17%, transparent); stroke-width: 1; }
.cahier-grouped-vertical-bar-chart__bar,
.cahier-grouped-vertical-bar-chart__segment { fill-opacity: 0.78; shape-rendering: crispEdges; }
.cahier-grouped-vertical-bar-chart__hitboxes { position: absolute; inset: 0; }
.cahier-grouped-vertical-bar-chart__category-hitbox { position: absolute; display: block; margin: 0; padding: 0; border: 0; background: transparent; cursor: help; }
.cahier-grouped-vertical-bar-chart__category-hitbox:hover, .cahier-grouped-vertical-bar-chart__category-hitbox:focus-visible { outline: 1px solid color-mix(in srgb, var(--cahier-theme-strong) 34%, transparent); outline-offset: -1px; }
.cahier-grouped-vertical-bar-chart__tooltip { width: min(320px, calc(100vw - 32px)); max-width: calc(100% - 16px); pointer-events: none; }
</style>
