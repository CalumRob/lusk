<script setup lang="ts">
/** THROWAWAY #1039 — indexed stock trajectory, focal vs same-level peer mean. */
import { computed, ref } from 'vue'
import type { FigureLegendEntry, CahierTooltipRow } from '@/fiche/cahierFigureGrammaire'
import { GROUPE_COMPARE_LABEL } from '@/fiche/content/comparisonWording'
import type { HabitatStockPointEvidence } from '@/fiche/content/habitatParcSocialProduits'
import CahierFigureFrame from '../CahierFigureFrame.vue'
import CahierFigureLegend from '../CahierFigureLegend.vue'
import CahierFigureTooltip from '../CahierFigureTooltip.vue'
import { STOCK_LINE_COLOR } from './produitsColors'

const props = defineProps<{
  title: string
  focalName: string
  points: readonly HabitatStockPointEvidence[]
  indexNote: string
}>()

const geometry = { width: 640, height: 230, margin: { top: 12, right: 12, bottom: 28, left: 44 } }
const W = 640, H = 230, L = 44, R = 12, T = 12, B = 28
const int = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 })
const idx = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 })
const COMPARISON_COLOR = 'var(--cahier-comparison-mint)'
const tipId = `hlm-stock-tip-${Math.random().toString(36).slice(2)}`

const values = computed(() => props.points.flatMap((point) => [
  point.focalIndex, point.comparisonIndex,
].filter((value): value is number => value !== null)))
const min = computed(() => Math.min(100, ...values.value) - 2)
const max = computed(() => Math.max(100, ...values.value) + 2)
const xFor = (index: number): number => L + (props.points.length > 1 ? index * (W - L - R) / (props.points.length - 1) : 0)
const yFor = (value: number): number => T + (H - T - B) * (1 - (value - min.value) / Math.max(1, max.value - min.value))
const ticks = computed(() => [min.value, (min.value + max.value) / 2, max.value])

function pathFor(key: 'focalIndex' | 'comparisonIndex'): string[] {
  const paths: string[] = []
  let current: string[] = []
  props.points.forEach((point, index) => {
    const value = point[key]
    if (value === null) {
      if (current.length > 1) paths.push(current.join(' '))
      current = []
      return
    }
    current.push(`${current.length ? 'L' : 'M'}${xFor(index).toFixed(1)},${yFor(value).toFixed(1)}`)
  })
  if (current.length > 1) paths.push(current.join(' '))
  return paths
}
const focalPaths = computed(() => pathFor('focalIndex'))
const comparisonPaths = computed(() => pathFor('comparisonIndex'))

const selected = ref<number | null>(null)
const point = computed(() => selected.value === null ? null : props.points[selected.value] ?? null)
const tooltipRows = computed<readonly CahierTooltipRow[]>(() => {
  const p = point.value
  if (!p) return []
  return [
    {
      label: props.focalName,
      value: `${p.focalTotal === null ? 'Non disponible' : `${int.format(p.focalTotal)} logements`} · indice ${p.focalIndex === null ? 'non disponible' : idx.format(p.focalIndex)}`,
      tone: 'neutral', marker: 'dot', markerColor: STOCK_LINE_COLOR,
    },
    ...(p.comparisonIndex !== null ? [{
      label: GROUPE_COMPARE_LABEL,
      value: `${p.comparisonTotal === null ? 'Non disponible' : `${int.format(p.comparisonTotal)} logements (moyenne des pairs)`} · indice ${idx.format(p.comparisonIndex)}`,
      tone: 'neutral' as const, marker: 'dot' as const, markerColor: COMPARISON_COLOR,
    }] : []),
  ]
})
const legend = computed<FigureLegendEntry[]>(() => [
  { key: 'focal', label: props.focalName, marker: 'line' },
  ...(props.points.some((p) => p.comparisonIndex !== null)
    ? [{ key: 'comparison', label: GROUPE_COMPARE_LABEL, marker: 'line' as const }] : []),
])
const markColors = { focal: STOCK_LINE_COLOR, comparison: COMPARISON_COLOR }
const ariaLabel = computed(() => `${props.title}. ${props.indexNote}`)
function hitboxStyle(index: number) {
  const width = props.points.length > 1 ? (W - L - R) / (props.points.length - 1) : W - L - R
  return {
    left: `${Math.max(0, (xFor(index) - width / 2) / W) * 100}%`,
    width: `${Math.min(100, width / W * 100)}%`,
  }
}
</script>

<template>
  <figure class="hlm-stock-trajectory">
    <figcaption class="cahier-figure-title">{{ title }}</figcaption>
    <CahierFigureFrame :geometry="geometry" size="wide">
      <div class="hlm-stock-trajectory__plot">
        <svg class="hlm-stock-trajectory__svg" :viewBox="`0 0 ${W} ${H}`" role="img" :aria-label="ariaLabel">
          <g class="hlm-stock-trajectory__grid" aria-hidden="true">
            <line v-for="tick in ticks" :key="tick" :x1="L" :x2="W - R" :y1="yFor(tick)" :y2="yFor(tick)" />
            <text v-for="tick in ticks" :key="`l-${tick}`" class="type-figure-label"
              :x="L - 6" :y="yFor(tick)" text-anchor="end" dominant-baseline="middle">{{ idx.format(tick) }}</text>
          </g>
          <g aria-hidden="true">
            <path v-for="(path, i) in comparisonPaths" :key="`c-${i}`" :d="path" :stroke="COMPARISON_COLOR" fill="none" />
            <path v-for="(path, i) in focalPaths" :key="`f-${i}`" :d="path" :stroke="STOCK_LINE_COLOR" fill="none" />
            <circle v-for="(p, i) in points" :key="`cf-${p.year}`" v-show="p.focalIndex !== null"
              :cx="xFor(i)" :cy="yFor(p.focalIndex ?? 100)" r="2.5" :fill="STOCK_LINE_COLOR" />
            <circle v-for="(p, i) in points" :key="`cc-${p.year}`" v-show="p.comparisonIndex !== null"
              :cx="xFor(i)" :cy="yFor(p.comparisonIndex ?? 100)" r="2.5" :fill="COMPARISON_COLOR" />
          </g>
          <g class="hlm-stock-trajectory__x" aria-hidden="true">
            <text v-for="(p, i) in points" :key="p.year" v-show="p.year % 2 === 0 || p.year === 2025"
              class="type-figure-label" :x="xFor(i)" :y="H - 6" text-anchor="middle">{{ p.year }}</text>
          </g>
        </svg>
        <div class="hlm-stock-trajectory__hitboxes" role="group" aria-label="Années du stock" @mouseleave="selected = null">
          <button v-for="(p, i) in points" :key="p.year" type="button"
            class="hlm-stock-trajectory__hitbox" :style="hitboxStyle(i)"
            :aria-label="String(p.year)" @mouseenter="selected = i" @focus="selected = i" @blur="selected = null" />
        </div>
        <CahierFigureTooltip v-if="point" :id="tipId" :title="`${point.year}`"
          class="cahier-figure-tooltip--chart hlm-stock-trajectory__tooltip"
          :rows="tooltipRows" :anchor="{ x: '50%', y: '8px' }" :style="{ pointerEvents: 'none' }" />
      </div>
      <CahierFigureLegend :entries="legend" :mark-colors="markColors" label="Lecture de la courbe" />
      <p class="cahier-evidence-source hlm-stock-trajectory__note">{{ indexNote }}</p>
    </CahierFigureFrame>
  </figure>
</template>

<style scoped>
@import '../cahierEvidenceSource.css';

.hlm-stock-trajectory { margin: 0; min-width: 0; }
.hlm-stock-trajectory__plot { position: relative; }
.hlm-stock-trajectory__svg { display: block; width: 100%; height: auto; }
.hlm-stock-trajectory__grid line {
  stroke: color-mix(in srgb, var(--cahier-default, var(--editorial-muted)) 22%, transparent);
  stroke-width: 1;
}
.hlm-stock-trajectory__grid text,
.hlm-stock-trajectory__x text {
  fill: var(--cahier-default, var(--editorial-muted));
  font: var(--type-figure-label);
  letter-spacing: normal;
}
.hlm-stock-trajectory__hitboxes { position: absolute; inset: 0; }
.hlm-stock-trajectory__hitbox {
  position: absolute; top: 0; bottom: 0; margin: 0; padding: 0;
  border: 0; background: transparent; cursor: help;
}
.hlm-stock-trajectory__hitbox:focus-visible { outline: 1px solid color-mix(in srgb, var(--cahier-theme-strong) 34%, transparent); }
.hlm-stock-trajectory__tooltip { width: min(300px, calc(100vw - 32px)); pointer-events: none; }
.hlm-stock-trajectory__note { margin: var(--space-3) 0 0; text-align: center; }
</style>
