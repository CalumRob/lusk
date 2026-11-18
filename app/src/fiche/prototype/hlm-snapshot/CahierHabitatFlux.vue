<script setup lang="ts">
/**
 * THROWAWAY #1039 — bottom-right flow quadrant of section 2, two variants
 * selected by `?flux=c|ramp` (default c). Built on the shared Cahier primitives;
 * the ramp follows the AEDAR time-ramp legend-toggle and comparison grammar.
 */
import { computed, ref } from 'vue'
import type {
  CahierFigureAxisTick,
  CahierFigureGeometry,
  CahierFigureTooltipAnchor,
  CahierGroupedVerticalBarFigureData,
  CahierTooltipComparison,
  CahierTooltipRow,
  FigureLegendEntry,
} from '@/fiche/cahierFigureGrammaire'
import type { HabitatParcProduitsEvidence, HabitatProduitKey } from '@/fiche/content/habitatParcSocialProduits'
import { GROUPE_COMPARE_LABEL } from '@/fiche/content/comparisonWording'
import CahierFigureAxisLabels from '../CahierFigureAxisLabels.vue'
import CahierFigureFrame from '../CahierFigureFrame.vue'
import CahierFigureLegend from '../CahierFigureLegend.vue'
import CahierFigureTooltip from '../CahierFigureTooltip.vue'
import CahierGroupedVerticalBarChart from '../CahierGroupedVerticalBarChart.vue'
import { useMeasuredCahierFigureGeometry } from '../useMeasuredCahierFigureGeometry'
import { PRODUIT_COLORS } from './produitsColors'
import { AXIS_PRODUIT_LABELS, PRODUIT_LABELS } from './produitsSection'

const props = defineProps<{ evidence: HabitatParcProduitsEvidence; variant: 'c' | 'ramp' }>()

const FOCAL = 'var(--cahier-theme-strong)'
const COMPARISON = 'var(--cahier-comparison-mint)'
const ORDER: readonly HabitatProduitKey[] = ['plai', 'hlm_historiques', 'plus_pla_ordinaire', 'pls', 'pli', 'autres']

const decimal = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 })
const signed = new Intl.NumberFormat('fr-FR', { signDisplay: 'exceptZero', maximumFractionDigits: 1 })
const signedInteger = new Intl.NumberFormat('fr-FR', { signDisplay: 'exceptZero', maximumFractionDigits: 0 })
const percent = (value: number | null) => value === null ? '—' : `${decimal.format(value)} %`
const points = (value: number | null) => value === null ? '—' : `${signed.format(value)} pt`
const focalName = computed(() => props.evidence.focalName)
const comparisonPresent = computed(() => !props.evidence.comparisonNone)

// ---- Variant c: percentage-point gap per product, AEDAR-style tooltip ------------------
const gainFigure = computed<CahierGroupedVerticalBarFigureData>(() => ({
  categories: props.evidence.flux.gainLoss.map((gap) => ({
    key: gap.key, label: PRODUIT_LABELS[gap.key], axisLabel: AXIS_PRODUIT_LABELS[gap.key],
  })),
  series: [
    {
      key: 'focal', label: focalName.value, color: FOCAL,
      values: props.evidence.flux.gainLoss.map((gap) => gap.focalGain),
    },
    ...(comparisonPresent.value ? [{
      key: 'comparison', label: GROUPE_COMPARE_LABEL, color: COMPARISON, comparisonFor: 'focal',
      values: props.evidence.flux.gainLoss.map((gap) => gap.comparisonGain),
    }] : []),
  ],
  xAxisTitle: 'Par plafond de loyer, du plus bas au plus haut',
  yAxisTitle: 'Écart (points)',
  description: 'Part des mises en location 2015–2024 moins part du stock 2025, par produit.',
  formatValue: points,
  formatAxisTick: (value) => signedInteger.format(value),
}))

/** One AEDAR-style row per territory: the stock share, the recent share and the gap. */
function gapValue(stock: number | null, recent: number | null, gap: number | null): string {
  return `stock ${percent(stock)} · 2015–2024 ${percent(recent)} · ${points(gap)}`
}
function describeGain(index: number): readonly CahierTooltipRow[] {
  const gap = props.evidence.flux.gainLoss[index]
  if (!gap) return []
  const comparison: CahierTooltipComparison | null = comparisonPresent.value && gap.comparisonGain !== null
    ? {
        value: gapValue(gap.comparisonStockShare, gap.comparisonRecentShare, gap.comparisonGain),
        ariaLabel: `${GROUPE_COMPARE_LABEL} : ${gapValue(gap.comparisonStockShare, gap.comparisonRecentShare, gap.comparisonGain)}`,
      }
    : null
  return [{
    label: focalName.value,
    value: gapValue(gap.focalStockShare, gap.focalRecentShare, gap.focalGain),
    tone: 'neutral',
    marker: 'dot',
    markerColor: FOCAL,
    comparison,
  }]
}

// ---- Variant ramp: survivor-based share of each product in the stock present by year ----
const RAMP_BASE = { width: 640, height: 300, margin: { top: 22, right: 68, bottom: 62, left: 64 } } as const satisfies CahierFigureGeometry
const RAMP_Y_TICKS = [0, 50, 100] as const
const plotElement = ref<HTMLElement | null>(null)
const yTickLabels = computed(() => RAMP_Y_TICKS.map((value) => percent(value)))
const geometry = useMeasuredCahierFigureGeometry(plotElement, yTickLabels, RAMP_BASE)
const DEFAULT_RAMP_SELECTION: readonly HabitatProduitKey[] = ['plai', 'hlm_historiques', 'plus_pla_ordinaire']
const selectedProducts = ref(new Set<HabitatProduitKey>(DEFAULT_RAMP_SELECTION))
const localComparisonVisible = ref(true)
const rampComparisonSupported = computed(() => comparisonPresent.value
  && props.evidence.flux.ramp.some((series) => series.points.some((point) => point.comparisonShare !== null)))
const comparisonVisible = computed(() => rampComparisonSupported.value && localComparisonVisible.value)
const rampYears = computed(() => props.evidence.flux.rampYears)
const visibleSeries = computed(() => ORDER
  .filter((key) => selectedProducts.value.has(key))
  .map((key) => props.evidence.flux.ramp.find((series) => series.key === key)!))

function toggleRampKey(key: string): void {
  if (key === 'reference') {
    localComparisonVisible.value = !localComparisonVisible.value
    return
  }
  const next = new Set(selectedProducts.value)
  if (next.has(key as HabitatProduitKey)) next.delete(key as HabitatProduitKey)
  else next.add(key as HabitatProduitKey)
  selectedProducts.value = next
}

const plotWidth = computed(() => geometry.value.width - geometry.value.margin.left - geometry.value.margin.right)
const plotHeight = computed(() => geometry.value.height - geometry.value.margin.top - geometry.value.margin.bottom)
const xFor = (index: number): number => geometry.value.margin.left
  + (rampYears.value.length > 1 ? index * plotWidth.value / (rampYears.value.length - 1) : plotWidth.value / 2)
const yFor = (value: number): number => geometry.value.margin.top + (1 - value / 100) * plotHeight.value

const xTicks = computed<readonly CahierFigureAxisTick[]>(() => rampYears.value.map((year, index) => ({
  key: year, label: year % 4 === 0 ? String(year) : null, position: xFor(index),
})))
const yTicks = computed<readonly CahierFigureAxisTick[]>(() => RAMP_Y_TICKS.map((value) => ({
  key: value, label: percent(value), position: yFor(value),
})))

function pathFor(points: readonly { focalShare?: number | null; comparisonShare?: number | null }[], key: 'focalShare' | 'comparisonShare'): string {
  let started = false
  return points.map((point, index) => {
    const value = point[key] ?? null
    if (value === null || !Number.isFinite(value)) { started = false; return '' }
    const command = `${started ? 'L' : 'M'}${xFor(index).toFixed(2)},${yFor(value).toFixed(2)}`
    started = true
    return command
  }).filter(Boolean).join(' ')
}

const cursor = ref<number | null>(null)
const anchor = ref<{ x: number; y: number } | null>(null)
function setCursor(index: number, event?: PointerEvent): void {
  cursor.value = index
  const rect = event?.currentTarget instanceof HTMLElement ? event.currentTarget.getBoundingClientRect() : null
  if (event && rect && rect.width > 0 && rect.height > 0) {
    anchor.value = {
      x: Math.max(0.18, Math.min(0.82, (event.clientX - rect.left) / rect.width)),
      y: Math.max(0.14, Math.min(0.84, (event.clientY - rect.top) / rect.height)),
    }
  } else {
    anchor.value = { x: xFor(index) / geometry.value.width, y: 0.2 }
  }
}
function nearestIndex(clientX: number, element: HTMLElement): number | null {
  const rect = element.getBoundingClientRect()
  if (!rect.width || !rampYears.value.length) return null
  const x = ((clientX - rect.left) / rect.width) * geometry.value.width
  let best = 0
  rampYears.value.forEach((_, index) => {
    if (Math.abs(xFor(index) - x) < Math.abs(xFor(best) - x)) best = index
  })
  return best
}
function onPointerMove(event: PointerEvent): void {
  const index = nearestIndex(event.clientX, event.currentTarget as HTMLElement)
  if (index !== null) setCursor(index, event)
}
function onPointerLeave(): void { cursor.value = null; anchor.value = null }
function onKeydown(event: KeyboardEvent): void {
  if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
    event.preventDefault()
    const delta = event.key === 'ArrowRight' ? 1 : -1
    setCursor(Math.max(0, Math.min(rampYears.value.length - 1, (cursor.value ?? 0) + delta)))
  }
  if (event.key === 'Escape') { event.preventDefault(); onPointerLeave() }
}

const rampTooltipAnchor = computed<CahierFigureTooltipAnchor | undefined>(() => anchor.value
  ? { x: `${anchor.value.x * 100}%`, y: `${anchor.value.y * 100}%` }
  : undefined)
const rampTooltipRows = computed<readonly CahierTooltipRow[]>(() => {
  if (cursor.value === null) return []
  return visibleSeries.value.map((series) => {
    const point = series.points[cursor.value!]
    const comparison: CahierTooltipComparison | null = comparisonVisible.value && point?.comparisonShare !== null && point
      ? { value: percent(point.comparisonShare), ariaLabel: `${GROUPE_COMPARE_LABEL} · ${series.label} : ${percent(point.comparisonShare)}` }
      : null
    return {
      label: series.label,
      value: percent(point?.focalShare ?? null),
      tone: 'neutral' as const,
      marker: 'dot' as const,
      markerColor: PRODUIT_COLORS[series.key],
      comparison,
    }
  })
})
const rampTooltipTitle = computed(() => cursor.value === null ? '' : `Stock présent en ${rampYears.value[cursor.value]}`)
const rampLegend = computed<readonly FigureLegendEntry[]>(() => [
  ...ORDER.map((key) => ({ key, label: PRODUIT_LABELS[key], marker: 'line' as const })),
  ...(rampComparisonSupported.value ? [{
    key: 'reference',
    label: GROUPE_COMPARE_LABEL,
    ariaLabel: `${GROUPE_COMPARE_LABEL} : ${props.evidence.comparisonLabel ?? 'Indisponible'}`,
    marker: 'dash' as const,
    tone: 'peer' as const,
    persistentToggle: true,
  }] : []),
])
const rampLegendColors = computed<Record<string, string>>(() => ({
  ...PRODUIT_COLORS, reference: COMPARISON,
}))
const rampSelectedKeys = computed(() => [
  ...ORDER.filter((key) => selectedProducts.value.has(key)),
  ...(comparisonVisible.value ? ['reference'] : []),
])
const rampAccessibleLabel = computed(() => `${variantTitle.value}. ${rampYears.value[0]}–${rampYears.value.at(-1)}.`)

const variantTitle = computed(() => ({
  c: 'Mises en location 2015–2024 moins stock 2025',
  ramp: 'Part de chaque produit dans le stock présent, par année',
})[props.variant])
</script>

<template>
  <div class="habitat-flux" :data-flux="variant">
    <p class="cahier-figure-title flux-title">{{ variantTitle }}</p>

    <CahierGroupedVerticalBarChart
      v-if="variant === 'c'"
      :figure="gainFigure"
      signed-nice-scale
      :describe-category="describeGain"
    />

    <CahierFigureFrame
      v-else
      class="habitat-ramp-frame"
      size="compact"
      :geometry="geometry"
      x-title="Année de première mise en location"
      y-title="Part du stock présent (%)"
    >
      <template #plot>
        <div ref="plotElement" class="habitat-ramp-plot cahier-figure-plot">
          <svg
            class="habitat-ramp-svg"
            :viewBox="`0 0 ${geometry.width} ${geometry.height}`"
            preserveAspectRatio="xMidYMid meet"
            role="img"
            :aria-label="rampAccessibleLabel"
          >
            <g class="habitat-ramp-grid" aria-hidden="true">
              <line
                v-for="tick in yTicks"
                :key="`y-${tick.key}`"
                :x1="geometry.margin.left"
                :x2="geometry.width - geometry.margin.right"
                :y1="tick.position"
                :y2="tick.position"
              />
            </g>
            <g v-for="series in visibleSeries" :key="series.key" aria-hidden="true">
              <path
                v-if="comparisonVisible"
                class="habitat-ramp-line habitat-ramp-line--comparison"
                :d="pathFor(series.points, 'comparisonShare')"
                fill="none"
              />
              <path
                class="habitat-ramp-line habitat-ramp-line--territory"
                :d="pathFor(series.points, 'focalShare')"
                :style="{ stroke: PRODUIT_COLORS[series.key] }"
                fill="none"
              />
            </g>
            <line
              class="cahier-figure-baseline"
              aria-hidden="true"
              :x1="geometry.margin.left"
              :x2="geometry.width - geometry.margin.right"
              :y1="geometry.height - geometry.margin.bottom"
              :y2="geometry.height - geometry.margin.bottom"
            />
            <g v-if="cursor !== null" class="habitat-ramp-cursor" aria-hidden="true">
              <line :x1="xFor(cursor)" :x2="xFor(cursor)" :y1="geometry.margin.top" :y2="geometry.height - geometry.margin.bottom" />
            </g>
          </svg>
          <CahierFigureAxisLabels :geometry="geometry" :x-ticks="xTicks" :y-ticks="yTicks" :x-label-offset="8" />
          <button
            type="button"
            class="habitat-ramp-hit"
            :style="{
              left: `${geometry.margin.left / geometry.width * 100}%`,
              top: `${geometry.margin.top / geometry.height * 100}%`,
              width: `${plotWidth / geometry.width * 100}%`,
              height: `${plotHeight / geometry.height * 100}%`,
            }"
            aria-label="Explorer les années. Flèches gauche et droite pour changer d’année."
            @pointermove="onPointerMove"
            @pointerleave="onPointerLeave"
            @focus="setCursor(cursor ?? 0)"
            @blur="onPointerLeave"
            @keydown="onKeydown"
          />
          <CahierFigureTooltip
            v-if="cursor !== null && rampTooltipRows.length"
            class="habitat-ramp-tooltip cahier-figure-tooltip--chart"
            :title="rampTooltipTitle"
            :rows="rampTooltipRows"
            :anchor="rampTooltipAnchor"
            aria-live="polite"
          />
        </div>
      </template>
      <CahierFigureLegend
        :entries="rampLegend"
        :mark-colors="rampLegendColors"
        :selected-keys="rampSelectedKeys"
        :toggle-keys="[...ORDER, ...(rampComparisonSupported ? ['reference'] : [])]"
        label="Produits et Groupe comparé"
        @toggle="toggleRampKey"
      />
    </CahierFigureFrame>
  </div>
</template>

<style scoped>
.habitat-flux { min-width: 0; display: grid; gap: var(--space-3); }
.flux-title { margin: 0; text-align: center; }
.habitat-ramp-frame { width: 100%; }
.habitat-ramp-plot { position: relative; width: 100%; }
.habitat-ramp-svg { display: block; width: 100%; height: auto; overflow: visible; }
.habitat-ramp-grid line { stroke: color-mix(in srgb, var(--cahier-theme) 17%, transparent); stroke-width: 1; }
.habitat-ramp-line { stroke-linecap: round; stroke-linejoin: round; stroke-width: 2.5; }
.habitat-ramp-line--territory { stroke-width: 2.5; }
.habitat-ramp-line--comparison { stroke: var(--cahier-comparison-mint); stroke-dasharray: 10 6; opacity: 0.68; }
.habitat-ramp-cursor line { stroke: color-mix(in srgb, var(--cahier-theme) 38%, transparent); stroke-width: 1; }
.habitat-ramp-hit {
  position: absolute; margin: 0; padding: 0; border: 0; background: transparent;
  cursor: crosshair; touch-action: manipulation;
}
.habitat-ramp-hit:focus-visible { outline: var(--focus-ring); outline-offset: -2px; }
.habitat-ramp-tooltip { width: min(290px, calc(100% - 24px)); max-width: calc(100% - 16px); pointer-events: none; }
</style>
