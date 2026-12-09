<script setup lang="ts">
import { computed, ref } from 'vue'

import type {
  CahierFigureTooltipAnchor,
  CahierGroupedVerticalBarFigureData,
  CahierTooltipRow,
} from '@/fiche/cahierFigureGrammaire'
import { CAHIER_FIGURE_AXIS } from '@/fiche/cahierFigureGrammaire'
import {
  CAHIER_AEDAR_FIGURE_GEOMETRY,
  groupedBarGeometry,
  groupedBarScale,
  groupedBarTickLabel,
  groupedBarTicks,
} from './cahierFigureNativeGeometry'
import {
  groupedBarAccessibleLabel,
  groupedBarCategoryAria,
  groupedBarTooltipRows,
  visibleGroupedBarSeries,
} from './cahierFigureReadings'
import CahierBarPlot from './CahierBarPlot.vue'
import CahierFigureTooltip from './CahierFigureTooltip.vue'
import { useMeasuredCahierFigureGeometry } from './useMeasuredCahierFigureGeometry'

const props = withDefaults(defineProps<{ figure: CahierGroupedVerticalBarFigureData; hiddenSeriesKeys?: readonly string[] }>(), {
  hiddenSeriesKeys: () => [],
})

/** The shared drawing owns the plot element; the rail is measured from it. */
const barPlot = ref<InstanceType<typeof CahierBarPlot> | null>(null)
const plotElement = computed(() => barPlot.value?.plotElement ?? null)

function formatAxisTick(value: number): string {
  return groupedBarTickLabel(props.figure, value)
}

const categoryCount = computed(() => props.figure.categories.length)
const visibleSeries = computed(() => visibleGroupedBarSeries(props.figure, props.hiddenSeriesKeys))
const seriesCount = computed(() => visibleSeries.value.length)
const yDomain = computed(() => groupedBarScale(visibleSeries.value))
const yTickLabels = computed(() => yDomain.value.ticks.map(formatAxisTick))
const figureGeometry = useMeasuredCahierFigureGeometry(
  plotElement,
  yTickLabels,
  CAHIER_AEDAR_FIGURE_GEOMETRY,
)
const barGeometry = computed(() => groupedBarGeometry(
  figureGeometry.value,
  categoryCount.value,
  seriesCount.value,
  yDomain.value,
))
const ticks = computed(() => groupedBarTicks(
  props.figure,
  figureGeometry.value,
  barGeometry.value,
  yDomain.value,
  formatAxisTick,
))
const plotWidth = computed(() => figureGeometry.value.width -
  figureGeometry.value.margin.left - figureGeometry.value.margin.right)
const plotHeight = computed(() => figureGeometry.value.height -
  figureGeometry.value.margin.top - figureGeometry.value.margin.bottom)

function yFor(value: number): number {
  const span = yDomain.value.maximum - yDomain.value.minimum
  return figureGeometry.value.margin.top + (1 - (value - yDomain.value.minimum) / span) * plotHeight.value
}

const groupWidth = computed(() => plotWidth.value / Math.max(1, categoryCount.value))

function barWidth(): number {
  return barGeometry.value.barWidth
}

function barX(categoryIndex: number, seriesIndex: number): number {
  return barGeometry.value.x(categoryIndex, seriesIndex)
}

function barHeight(value: number): number {
  return barGeometry.value.height(value)
}

const xTicks = computed(() => ticks.value.x)
const yTicks = computed(() => ticks.value.y)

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

const tooltipAnchor = computed<CahierFigureTooltipAnchor | undefined>(() => {
  if (selectedCategoryIndex.value === null) return undefined
  const values = props.figure.series.flatMap((series) => {
    const value = series.values[selectedCategoryIndex.value!]
    return value === null || value === undefined || !Number.isFinite(value) ? [] : [value]
  })
  const highest = Math.max(0, ...values)
  return {
    x: `${((figureGeometry.value.margin.left + (selectedCategoryIndex.value + 0.5) * groupWidth.value) / figureGeometry.value.width) * 100}%`,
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
  <CahierBarPlot
    ref="barPlot"
    class="cahier-grouped-vertical-bar-chart"
    block="cahier-grouped-vertical-bar-chart"
    :geometry="figureGeometry"
    :x-ticks="xTicks"
    :y-ticks="yTicks"
    :x-title="figure.xAxisTitle"
    :y-title="figure.yAxisTitle"
    :plot-label="accessibleLabel"
    :x-label-offset="CAHIER_FIGURE_AXIS.xLabelOffsetGrouped"
  >
    <template #marks>
      <g v-for="(series, seriesIndex) in visibleSeries" :key="series.key">
        <template v-for="(category, categoryIndex) in figure.categories" :key="`${series.key}-${category.key}`">
          <template v-if="series.values[categoryIndex] !== null && series.values[categoryIndex] !== undefined && Number.isFinite(series.values[categoryIndex])">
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
    </template>
    <template #overlay>
      <div class="cahier-grouped-vertical-bar-chart__hitboxes" role="group" :aria-label="`Détails par ${figure.xAxisTitle.toLocaleLowerCase('fr-FR')}`">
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
        :rows="tooltipRows"
        :anchor="tooltipAnchor"
        aria-live="polite"
      />
    </template>
  </CahierBarPlot>
</template>

<style scoped>
.cahier-grouped-vertical-bar-chart { width: 100%; min-width: 0; }
.cahier-grouped-vertical-bar-chart__bar { fill-opacity: 0.78; shape-rendering: crispEdges; }
.cahier-grouped-vertical-bar-chart__hitboxes { position: absolute; inset: 0; }
.cahier-grouped-vertical-bar-chart__category-hitbox { position: absolute; display: block; margin: 0; padding: 0; border: 0; background: transparent; cursor: help; }
.cahier-grouped-vertical-bar-chart__category-hitbox:hover, .cahier-grouped-vertical-bar-chart__category-hitbox:focus-visible { outline: 1px solid color-mix(in srgb, var(--cahier-theme-strong) 34%, transparent); outline-offset: -1px; }
.cahier-grouped-vertical-bar-chart__tooltip { width: min(300px, calc(100vw - 32px)); pointer-events: none; }
</style>
