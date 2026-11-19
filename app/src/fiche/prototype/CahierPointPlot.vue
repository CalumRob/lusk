<script setup lang="ts">
/**
 * Shared Cahier point plot: one product per point pair, a focal point and an optional
 * Groupe comparé point on independent nice axes that need not start at zero. Built on the
 * shared frame, axis labels, tooltip, clamp and measured geometry; the caller owns the
 * products, the bounds, the labels and every tooltip row (shared CahierTooltipRow model).
 * It has no zoom or pan: a band of values is read at its own scale.
 */
import { computed, ref } from 'vue'
import type {
  CahierFigureAxisTick,
  CahierFigureGeometry,
  CahierFigureTooltipAnchor,
  CahierIntegerYAxisScale,
} from '@/fiche/cahierFigureGrammaire'
import { cahierChartTooltipXShare } from '@/fiche/cahierFigureGrammaire'
import type { CahierPointPlotPoint, CahierPointPlotProduct } from './cahierPointPlot'
import CahierFigureAxisLabels from './CahierFigureAxisLabels.vue'
import CahierFigureFrame from './CahierFigureFrame.vue'
import CahierFigureTooltip from './CahierFigureTooltip.vue'
import { useMeasuredCahierFigureGeometry } from './useMeasuredCahierFigureGeometry'

const props = withDefaults(defineProps<{
  products: readonly CahierPointPlotProduct[]
  xDomain: CahierIntegerYAxisScale
  yDomain: CahierIntegerYAxisScale
  xTitle: string
  yTitle: string
  focalColor: string
  comparisonColor: string
  formatXTick: (value: number) => string
  formatYTick: (value: number) => string
  /** Accessible summary composed by the caller. */
  plotLabel: string
  /** A dashed line joins each product's focal and comparison points. */
  connectors?: boolean
}>(), { connectors: false })

const BASE: CahierFigureGeometry = {
  width: 640, height: 300, margin: { top: 22, right: 68, bottom: 62, left: 64 },
}
const plotElement = ref<HTMLElement | null>(null)
const yTickLabels = computed(() => props.yDomain.ticks.map((value) => props.formatYTick(value)))
const geometry = useMeasuredCahierFigureGeometry(plotElement, yTickLabels, BASE)
const plotWidth = computed(() => geometry.value.width - geometry.value.margin.left - geometry.value.margin.right)
const plotHeight = computed(() => geometry.value.height - geometry.value.margin.top - geometry.value.margin.bottom)
const plotBottom = computed(() => geometry.value.margin.top + plotHeight.value)

const xFor = (value: number): number => geometry.value.margin.left
  + (value - props.xDomain.minimum) / (props.xDomain.maximum - props.xDomain.minimum) * plotWidth.value
const yFor = (value: number): number => geometry.value.margin.top
  + (1 - (value - props.yDomain.minimum) / (props.yDomain.maximum - props.yDomain.minimum)) * plotHeight.value

const xTicks = computed<readonly CahierFigureAxisTick[]>(() => props.xDomain.ticks.map((value) => ({
  key: value, position: xFor(value), label: props.formatXTick(value),
})))
const yTicks = computed<readonly CahierFigureAxisTick[]>(() => props.yDomain.ticks.map((value) => ({
  key: value, position: yFor(value), label: props.formatYTick(value),
})))

interface Box { x0: number; x1: number; y0: number; y1: number }
const CHAR_WIDTH = 6.4
const LABEL_ASCENT = 9
const LABEL_DESCENT = 3
const POINT_RADIUS = 7

/** Every drawn point, as a box: a label may not cover one. */
const pointBoxes = computed<Box[]>(() => props.products.flatMap((product) => [product.focal, product.comparison]
  .filter((point): point is CahierPointPlotPoint => point !== null)
  .map((point) => {
    const cx = xFor(point.x)
    const cy = yFor(point.y)
    return { x0: cx - POINT_RADIUS, x1: cx + POINT_RADIUS, y0: cy - POINT_RADIUS, y1: cy + POINT_RADIUS }
  })))

/**
 * Product labels: the first of four positions (right, left, above, below the focal point)
 * that stays inside the plot and covers neither a point nor an earlier label. Labels are
 * placed from the highest focal point down, so the order is deterministic.
 */
const labels = computed(() => {
  const { margin, width } = geometry.value
  const placed: Box[] = []
  return props.products
    .filter((product) => product.focal)
    .map((product) => ({ key: product.key, label: product.label, x: xFor(product.focal!.x), y: yFor(product.focal!.y) }))
    .sort((a, b) => a.y - b.y)
    .map((item) => {
      const textWidth = item.label.length * CHAR_WIDTH
      const candidates = [
        { textX: item.x + 9, textY: item.y + 4, anchor: 'start' as const },
        { textX: item.x - 9, textY: item.y + 4, anchor: 'end' as const },
        { textX: item.x, textY: item.y - 10, anchor: 'middle' as const },
        { textX: item.x, textY: item.y + 18, anchor: 'middle' as const },
      ].map((candidate) => {
        const x0 = candidate.anchor === 'start' ? candidate.textX
          : candidate.anchor === 'end' ? candidate.textX - textWidth : candidate.textX - textWidth / 2
        const box: Box = { x0, x1: x0 + textWidth, y0: candidate.textY - LABEL_ASCENT, y1: candidate.textY + LABEL_DESCENT }
        return { ...candidate, box }
      })
      const inside = (box: Box) => box.x0 >= margin.left && box.x1 <= width - margin.right
        && box.y0 >= margin.top && box.y1 <= margin.top + plotHeight.value
      const clear = (box: Box) => !pointBoxes.value.some((other) => overlaps(box, other))
        && !placed.some((other) => overlaps(box, other))
      const chosen = candidates.find((candidate) => inside(candidate.box) && clear(candidate.box)) ?? candidates[0]!
      placed.push(chosen.box)
      return { ...item, textX: chosen.textX, textY: chosen.textY, anchor: chosen.anchor }
    })
})
function overlaps(a: Box, b: Box): boolean {
  return a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1
}

const connectorLines = computed(() => props.connectors
  ? props.products.filter((product) => product.focal && product.comparison).map((product) => ({
    key: product.key,
    x1: xFor(product.focal!.x), y1: yFor(product.focal!.y),
    x2: xFor(product.comparison!.x), y2: yFor(product.comparison!.y),
  }))
  : [])

const selectedKey = ref<string | null>(null)
const selected = computed(() => props.products.find((product) => product.key === selectedKey.value) ?? null)

/** One hit target per product, on its focal point or else its comparison point. */
function hitAnchor(product: CahierPointPlotProduct): CahierPointPlotPoint | null {
  return product.focal ?? product.comparison
}
function hitStyle(product: CahierPointPlotProduct): Record<string, string> {
  const anchor = hitAnchor(product)
  if (!anchor) return { display: 'none' }
  const size = 24
  return {
    left: `${(xFor(anchor.x) - size / 2) / geometry.value.width * 100}%`,
    top: `${(yFor(anchor.y) - size / 2) / geometry.value.height * 100}%`,
    width: `${size / geometry.value.width * 100}%`,
    height: `${size / geometry.value.height * 100}%`,
  }
}

const tooltipAnchor = computed<CahierFigureTooltipAnchor | undefined>(() => {
  const product = selected.value
  const anchor = product ? hitAnchor(product) : null
  if (!anchor) return undefined
  const rendered = plotElement.value?.getBoundingClientRect().width ?? 0
  const share = xFor(anchor.x) / geometry.value.width
  const y = Math.max(0.14, Math.min(0.84, yFor(anchor.y) / geometry.value.height))
  return { x: `${cahierChartTooltipXShare(share, rendered, window.innerWidth) * 100}%`, y: `${y * 100}%` }
})
</script>

<template>
  <CahierFigureFrame
    class="cahier-point-plot"
    size="compact"
    :geometry="geometry"
    :x-title="xTitle"
    :y-title="yTitle"
  >
    <template #plot>
      <div ref="plotElement" class="cahier-point-plot__plot cahier-figure-plot">
        <svg
          class="cahier-point-plot__svg"
          :viewBox="`0 0 ${geometry.width} ${geometry.height}`"
          preserveAspectRatio="xMidYMid meet"
          role="img"
          :aria-label="plotLabel"
        >
          <g class="cahier-point-plot__grid" aria-hidden="true">
            <line
              v-for="tick in yTicks"
              :key="`y-${tick.key}`"
              :x1="geometry.margin.left"
              :x2="geometry.width - geometry.margin.right"
              :y1="tick.position"
              :y2="tick.position"
            />
          </g>
          <line
            class="cahier-point-plot__baseline cahier-figure-baseline"
            aria-hidden="true"
            :x1="geometry.margin.left"
            :x2="geometry.width - geometry.margin.right"
            :y1="plotBottom"
            :y2="plotBottom"
          />
          <g class="cahier-point-plot__connectors" aria-hidden="true">
            <line
              v-for="line in connectorLines"
              :key="`c-${line.key}`"
              :x1="line.x1"
              :y1="line.y1"
              :x2="line.x2"
              :y2="line.y2"
            />
          </g>
          <g class="cahier-point-plot__points" aria-hidden="true">
            <template v-for="product in products" :key="product.key">
              <circle
                v-if="product.comparison"
                class="cahier-point-plot__point cahier-point-plot__point--comparison"
                :cx="xFor(product.comparison.x)"
                :cy="yFor(product.comparison.y)"
                r="4.5"
                :stroke="comparisonColor"
              />
              <circle
                v-if="product.focal"
                class="cahier-point-plot__point cahier-point-plot__point--focal"
                :cx="xFor(product.focal.x)"
                :cy="yFor(product.focal.y)"
                r="5"
                :fill="focalColor"
              />
            </template>
          </g>
          <g class="cahier-point-plot__labels" aria-hidden="true">
            <text
              v-for="item in labels"
              :key="`l-${item.key}`"
              :x="item.textX"
              :y="item.textY"
              :text-anchor="item.anchor"
              :fill="focalColor"
            >{{ item.label }}</text>
          </g>
        </svg>
        <CahierFigureAxisLabels :geometry="geometry" :x-ticks="xTicks" :y-ticks="yTicks" :x-label-offset="8" />
        <div class="cahier-point-plot__hitboxes">
          <button
            v-for="product in products"
            :key="`hit-${product.key}`"
            class="cahier-point-plot__hit"
            type="button"
            :style="hitStyle(product)"
            :aria-label="`${product.label} : ${product.rows.map((row) => `${row.label} ${row.value}`).join(', ')}`"
            @mouseenter="selectedKey = product.key"
            @mouseleave="selectedKey = null"
            @focus="selectedKey = product.key"
            @blur="selectedKey = null"
          />
        </div>
        <CahierFigureTooltip
          v-if="selected"
          class="cahier-point-plot__tooltip cahier-figure-tooltip--chart"
          :title="selected.label"
          :rows="selected.rows"
          :anchor="tooltipAnchor"
          aria-live="polite"
        />
      </div>
    </template>
  </CahierFigureFrame>
</template>

<style scoped>
.cahier-point-plot { width: 100%; min-width: 0; }
.cahier-point-plot__plot { position: relative; width: 100%; }
.cahier-point-plot__svg { display: block; width: 100%; height: auto; overflow: visible; }
.cahier-point-plot__grid line { stroke: color-mix(in srgb, var(--cahier-theme) 17%, transparent); stroke-width: 1; }
.cahier-point-plot__connectors line {
  stroke: var(--cahier-comparison-mint);
  stroke-width: 1;
  stroke-dasharray: 3 3;
  opacity: 0.6;
}
.cahier-point-plot__point--comparison { fill: var(--paper, var(--editorial-paper)); stroke-width: 2; }
.cahier-point-plot__labels text { font: var(--type-figure-label); letter-spacing: normal; }
.cahier-point-plot__hit {
  position: absolute; margin: 0; padding: 0; border: 0; background: transparent;
  cursor: help; touch-action: manipulation;
}
.cahier-point-plot__hit:focus-visible { outline: var(--focus-ring); outline-offset: 2px; }
.cahier-point-plot__hitboxes { position: absolute; inset: 0; pointer-events: none; }
.cahier-point-plot__hit { pointer-events: auto; }
.cahier-point-plot__tooltip { width: min(320px, calc(100vw - 32px)); max-width: calc(100% - 16px); pointer-events: none; }
</style>
