<script setup lang="ts">
/**
 * THROWAWAY #1039 — bottom-right flow quadrant of section 2, three variants
 * selected by `?flux=a|b|c`. All three use the shared Cahier primitives.
 */
import { computed } from 'vue'
import type {
  CahierGroupedVerticalBarFigureData,
  CahierTooltipRow,
  FigureLegendEntry,
} from '@/fiche/cahierFigureGrammaire'
import type { CahierLineReading, CahierLineSelection, CahierLineSeries } from '../cahierLineChart'
import type { HabitatParcProduitsEvidence, HabitatProduitKey } from '@/fiche/content/habitatParcSocialProduits'
import { GROUPE_COMPARE_LABEL } from '@/fiche/content/comparisonWording'
import CahierFigureLegend from '../CahierFigureLegend.vue'
import CahierGroupedVerticalBarChart from '../CahierGroupedVerticalBarChart.vue'
import CahierLineChart from '../CahierLineChart.vue'
import { PERIOD_LABELS, PRODUIT_LABELS } from './produitsSection'

const props = defineProps<{ evidence: HabitatParcProduitsEvidence; variant: 'a' | 'b' | 'c' }>()

const FOCAL = 'var(--cahier-theme-strong)'
const COMPARISON = 'var(--cahier-comparison-mint)'
const PAPER = 'var(--paper, var(--editorial-paper))'
const ORDER: readonly HabitatProduitKey[] = [
  'tres_social', 'plai', 'hlm_historiques', 'plus_pla_ordinaire', 'pls', 'pli', 'autres',
]
/** Stack parts are tints of the focal theme colour, most targeted darkest. */
const TINT_PERCENT = [100, 78, 60, 45, 32, 22, 14]
const tintOf = (key: HabitatProduitKey): string => {
  const index = ORDER.indexOf(key)
  return `color-mix(in srgb, ${FOCAL} ${TINT_PERCENT[index] ?? 14}%, ${PAPER})`
}
const tints = Object.fromEntries(ORDER.map((key) => [key, tintOf(key)])) as Record<string, string>

const integer = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 })
const decimal = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 })
const signed = new Intl.NumberFormat('fr-FR', { signDisplay: 'exceptZero', maximumFractionDigits: 1 })
const signedInteger = new Intl.NumberFormat('fr-FR', { signDisplay: 'exceptZero', maximumFractionDigits: 0 })
const percent = (value: number | null) => value === null ? '—' : `${decimal.format(value)} %`
const points = (value: number | null) => value === null ? '—' : `${signed.format(value)} pt`

const comparisonOn = computed(() => !props.evidence.comparisonNone)
const focalName = computed(() => props.evidence.focalName)

// ---- Variant a: annual first lettings, stacked by product, focal only --------------------
const annualFigure = computed<CahierGroupedVerticalBarFigureData>(() => ({
  categories: props.evidence.flux.annual.map((flow) => ({
    key: String(flow.year),
    label: String(flow.year),
    axisLabel: flow.year % 4 === 0 ? String(flow.year) : '',
  })),
  series: [{
    key: 'focal', label: focalName.value, color: FOCAL,
    values: props.evidence.flux.annual.map((flow) => flow.focalTotal),
    segments: props.evidence.flux.annual.map((flow) => ORDER.flatMap((key, index) => {
      const count = flow.focalCounts[index] ?? 0
      return count > 0 ? [{ key, label: PRODUIT_LABELS[key], color: tints[key]!, value: count, count }] : []
    })),
  }],
  xAxisTitle: 'Année de première mise en location',
  yAxisTitle: 'Logements (par an)',
  description: `Mises en location annuelles de ${focalName.value}, de 2000 à 2024, par produit.`,
  formatValue: (value) => integer.format(value),
  formatAxisTick: (value) => integer.format(value),
}))
function describeAnnual(index: number): readonly CahierTooltipRow[] {
  if (!comparisonOn.value) return []
  const flow = props.evidence.flux.annual[index]
  if (!flow) return []
  return [{
    label: `${GROUPE_COMPARE_LABEL} · ${PRODUIT_LABELS.plai}`,
    value: `${percent(flow.comparisonPlaiShare)} des mises en location`,
    tone: 'neutral',
    marker: 'dot',
    markerColor: COMPARISON,
  }]
}
const annualLegend = computed<readonly FigureLegendEntry[]>(() => ORDER.map((key) => ({
  key, label: PRODUIT_LABELS[key], marker: 'square' as const,
})))
const annualLegendColors = computed<Record<string, string>>(() => ({ ...tints }))

// ---- Variant b: small multiples, share of first lettings by period --------------------
const PANEL_KEYS = ORDER.filter((key) => key !== 'autres')
/** Only the endpoints are labelled on the narrow panels; each tooltip names its period. */
const SHORT_PERIODS = ['< 1977', '', '', '', '', '2020–24']
/** Composition's own axis labels, so the product rail reads the same in both figures. */
const AXIS_LABELS: Readonly<Record<HabitatProduitKey, string>> = {
  tres_social: 'Très soc.', plai: 'PLAI', hlm_historiques: 'HLM', plus_pla_ordinaire: 'PLUS',
  pls: 'PLS', pli: 'PLI', autres: 'Autres',
}
const panels = computed(() => PANEL_KEYS.map((key) => {
  const row = props.evidence.flux.periodShares.find((item) => item.key === key)!
  return row
}))
const panelMaximum = computed(() => {
  const values = panels.value.flatMap((row) => [...row.focalShares, ...row.comparisonShares])
    .filter((value): value is number => value !== null)
  return Math.max(10, Math.ceil(Math.max(0, ...values) / 10) * 10)
})
const panelTicks = computed(() => [0, panelMaximum.value / 2, panelMaximum.value])
function panelSeries(row: (typeof panels.value)[number]): readonly CahierLineSeries[] {
  return [
    { key: 'focal', label: focalName.value, color: FOCAL, points: row.focalShares },
    ...(comparisonOn.value ? [{
      key: 'comparison', label: GROUPE_COMPARE_LABEL, color: COMPARISON, comparison: true,
      points: row.comparisonShares,
    }] : []),
  ]
}
function describePanel(row: (typeof panels.value)[number]) {
  return (selection: CahierLineSelection): CahierLineReading | null => {
    if (selection.kind !== 'x') return null
    const period = PERIOD_LABELS[selection.index]
    if (!period) return null
    const focalShare = row.focalShares[selection.index] ?? null
    const count = row.focalCounts[selection.index] ?? 0
    const total = row.focalTotals[selection.index] ?? 0
    return {
      title: `${PRODUIT_LABELS[row.key]} · ${period}`,
      rows: [
        {
          label: focalName.value, tone: 'neutral' as const, markerColor: FOCAL,
          value: `${percent(focalShare)} · ${integer.format(count)} sur ${integer.format(total)}`,
        },
        ...(comparisonOn.value ? [{
          label: GROUPE_COMPARE_LABEL, tone: 'neutral' as const, markerColor: COMPARISON,
          value: percent(row.comparisonShares[selection.index] ?? null),
        }] : []),
      ],
    }
  }
}

// ---- Variant c: percentage-point gap per product, zero baseline ------------------------
const gainFigure = computed<CahierGroupedVerticalBarFigureData>(() => ({
  categories: props.evidence.flux.gainLoss.map((gap) => ({
    key: gap.key, label: PRODUIT_LABELS[gap.key], axisLabel: AXIS_LABELS[gap.key],
  })),
  series: [
    {
      key: 'focal', label: focalName.value, color: FOCAL,
      values: props.evidence.flux.gainLoss.map((gap) => gap.focalGain),
    },
    ...(comparisonOn.value ? [{
      key: 'comparison', label: GROUPE_COMPARE_LABEL, color: COMPARISON, comparisonFor: 'focal',
      values: props.evidence.flux.gainLoss.map((gap) => gap.comparisonGain),
    }] : []),
  ],
  xAxisTitle: 'Produits, du plus ciblé au plus abordable',
  yAxisTitle: 'Écart (points)',
  description: 'Part des mises en location 2015–2024 moins part du stock 2025, par produit.',
  formatValue: points,
  formatAxisTick: (value) => signedInteger.format(value),
}))
function describeGain(index: number): readonly CahierTooltipRow[] {
  const gap = props.evidence.flux.gainLoss[index]
  if (!gap) return []
  return [{
    label: `${focalName.value} · mises en location 2015–2024 / stock 2025`,
    value: `${percent(gap.focalRecentShare)} / ${percent(gap.focalStockShare)}`,
    tone: 'neutral',
    marker: 'dot',
    markerColor: FOCAL,
  }]
}

const variantTitle = computed(() => ({
  a: 'Les mises en location par an, 2000–2024',
  b: 'Part de chaque produit dans les mises en location',
  c: 'Mises en location 2015–2024 moins stock 2025',
})[props.variant])
</script>

<template>
  <div class="habitat-flux" :data-flux="variant">
    <p class="cahier-figure-title flux-title">{{ variantTitle }}</p>

    <template v-if="variant === 'a'">
      <CahierGroupedVerticalBarChart :figure="annualFigure" :describe-category="describeAnnual" />
      <CahierFigureLegend :entries="annualLegend" :mark-colors="annualLegendColors" label="Produits" />
    </template>

    <div v-else-if="variant === 'b'" class="flux-panels">
      <CahierLineChart
        v-for="row in panels"
        :key="row.key"
        class="flux-panel"
        :title="PRODUIT_LABELS[row.key]"
        :x-labels="SHORT_PERIODS"
        :series="panelSeries(row)"
        :y-minimum="0"
        :y-maximum="panelMaximum"
        :y-ticks="panelTicks"
        :format-tick="(value) => `${integer.format(value)} %`"
        :describe="describePanel(row)"
        :legend-label="PRODUIT_LABELS[row.key]"
      />
    </div>

    <template v-else>
      <CahierGroupedVerticalBarChart :figure="gainFigure" :describe-category="describeGain" />
    </template>
  </div>
</template>

<style scoped>
.habitat-flux { min-width: 0; display: grid; gap: var(--space-3); }
.flux-title { margin: 0; text-align: center; }
.flux-panels { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--space-5) var(--space-4); }
.flux-panel { min-width: 0; }
@media (max-width: 760px) {
  .flux-panels { grid-template-columns: minmax(0, 1fr); }
}
</style>
