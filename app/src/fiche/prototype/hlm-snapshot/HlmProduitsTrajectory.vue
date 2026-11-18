<script setup lang="ts">
/**
 * THROWAWAY #1039 — cohort survivors (stacked bars, one product ink per group)
 * with the verified total-stock line overlaid on the same scale. A missing
 * vintage breaks the line; it is never interpolated.
 */
import { computed } from 'vue'
import type { FigureLegendEntry } from '@/fiche/cahierFigureGrammaire'
import type {
  HabitatCohortBinEvidence,
  HabitatStockYearEvidence,
} from '@/fiche/content/habitatParcSocialProduits'
import CahierFigureFrame from '../CahierFigureFrame.vue'
import CahierFigureLegend from '../CahierFigureLegend.vue'
import { PRODUIT_COLORS, STOCK_LINE_COLOR } from './produitsColors'

const props = defineProps<{
  title: string
  focalName: string
  cohortBins: readonly HabitatCohortBinEvidence[]
  stockLine: readonly HabitatStockYearEvidence[]
  survivorCaveat: string
}>()

const geometry = { width: 640, height: 260, margin: { top: 12, right: 12, bottom: 32, left: 44 } }
const W = 640, H = 260, L = 44, R = 12, T = 12, B = 32
const plotW = W - L - R, plotH = H - T - B
const number = new Intl.NumberFormat('fr-FR')
const groupKeys = ['plai', 'tres_social', 'plus_pla_ordinaire', 'pls', 'pli', 'hlm_historiques', 'autres'] as const

const cohortTotals = computed(() => props.cohortBins.map((bin) => bin.counts.reduce((sum, n) => sum + n, 0)))
const maxValue = computed(() => Math.max(1, ...cohortTotals.value, ...props.stockLine.map((point) => point.total ?? 0)))
const step = computed(() => plotW / Math.max(1, props.cohortBins.length))
const barW = computed(() => Math.max(2, step.value * 0.62))
const yFor = (value: number): number => T + plotH * (1 - value / maxValue.value)

const bars = computed(() => props.cohortBins.map((bin, index) => {
  let cursor = 0
  const segments = bin.counts.map((count, j) => {
    const y0 = yFor(cursor + count)
    const y1 = yFor(cursor)
    cursor += count
    return { key: groupKeys[j] ?? `g${j}`, y: y0, height: Math.max(0, y1 - y0), color: PRODUIT_COLORS[groupKeys[j] ?? 'autres'] }
  }).filter((segment) => segment.height > 0)
  return { label: bin.label, x: L + index * step.value + (step.value - barW.value) / 2, segments, total: cursor }
}))

const stockPaths = computed(() => {
  const paths: string[] = []
  let current: string[] = []
  props.stockLine.forEach((point) => {
    if (point.total === null) {
      if (current.length > 1) paths.push(current.join(' '))
      current = []
      return
    }
    const binIndex = props.cohortBins.findIndex((bin) => bin.label === String(point.year))
    const slot = binIndex >= 0 ? binIndex : props.cohortBins.length - 1
    const x = L + slot * step.value + step.value / 2
    current.push(`${current.length ? 'L' : 'M'}${x.toFixed(1)},${yFor(point.total).toFixed(1)}`)
  })
  if (current.length > 1) paths.push(current.join(' '))
  return paths
})
const stockPoints = computed(() => props.stockLine.flatMap((point) => {
  if (point.total === null) return []
  const binIndex = props.cohortBins.findIndex((bin) => bin.label === String(point.year))
  const slot = binIndex >= 0 ? binIndex : props.cohortBins.length - 1
  return [{ x: L + slot * step.value + step.value / 2, y: yFor(point.total), year: point.year, total: point.total }]
}))
const ticks = computed(() => [0, maxValue.value / 2, maxValue.value])
const shownLabels = computed(() => new Set(['avant-1990', '2008-2011', '2016', '2025']))
const shortLabel = (label: string): string => label === 'avant-1990' ? '≤1989' : label
const lineLegend = computed<FigureLegendEntry[]>(() => [
  { key: 'stock', label: 'Stock total au 1er janvier', marker: 'line' },
])
const lineColor = { stock: STOCK_LINE_COLOR }
const ariaLabel = computed(() => `${props.title} : cohortes du stock survivant de ${props.focalName} par produit, et stock total constaté chaque 1er janvier. ${props.survivorCaveat}`)
</script>

<template>
  <figure class="produits-trajectory">
    <figcaption class="cahier-figure-title">{{ title }}</figcaption>
    <CahierFigureFrame :geometry="geometry" size="wide">
      <svg class="produits-trajectory-svg" :viewBox="`0 0 ${W} ${H}`" role="img" :aria-label="ariaLabel">
        <g class="produits-trajectory-grid" aria-hidden="true">
          <line v-for="tick in ticks" :key="tick" :x1="L" :x2="W - R" :y1="yFor(tick)" :y2="yFor(tick)" />
          <text v-for="tick in ticks" :key="`label-${tick}`" class="type-figure-label"
            :x="L - 6" :y="yFor(tick)" text-anchor="end" dominant-baseline="middle">{{ number.format(Math.round(tick)) }}</text>
        </g>
        <g class="produits-trajectory-bars" aria-hidden="true">
          <g v-for="bar in bars" :key="bar.label">
            <rect v-for="segment in bar.segments" :key="segment.key"
              :x="bar.x" :y="segment.y" :width="barW" :height="segment.height" :fill="segment.color" />
          </g>
        </g>
        <g class="produits-trajectory-line" aria-hidden="true">
          <path v-for="(path, index) in stockPaths" :key="index" :d="path" fill="none" :stroke="STOCK_LINE_COLOR" />
          <circle v-for="point in stockPoints" :key="point.year" :cx="point.x" :cy="point.y" r="2.5" :fill="STOCK_LINE_COLOR" />
        </g>
        <g class="produits-trajectory-x" aria-hidden="true">
          <text v-for="(bin, index) in cohortBins" :key="bin.label" v-show="shownLabels.has(bin.label)"
            class="type-figure-label" :x="L + index * step + step / 2" :y="H - 8" text-anchor="middle">{{ shortLabel(bin.label) }}</text>
        </g>
      </svg>
      <CahierFigureLegend :entries="lineLegend" :mark-colors="lineColor" label="Lecture de la courbe" />
      <p class="cahier-evidence-source produits-trajectory-note">{{ survivorCaveat }}</p>
    </CahierFigureFrame>
  </figure>
</template>

<style scoped>
@import '../cahierEvidenceSource.css';

.produits-trajectory { margin: 0; min-width: 0; }
.produits-trajectory-svg { display: block; width: 100%; height: auto; }
.produits-trajectory-grid line {
  stroke: color-mix(in srgb, var(--cahier-default, var(--editorial-muted)) 22%, transparent);
  stroke-width: 1;
}
.produits-trajectory-grid text,
.produits-trajectory-x text {
  fill: var(--cahier-default, var(--editorial-muted));
  font: var(--type-figure-label);
  letter-spacing: normal;
}
.produits-trajectory-line path { stroke-width: 2; }
.produits-trajectory-note { margin: var(--space-3) 0 0; text-align: center; }
</style>
