<script setup lang="ts">
/** THROWAWAY #1039 — second Habitat Cahier section: four quadrants. */
import { computed } from 'vue'
import type { AedarEvidenceSource, ContentSource } from '@/fiche/content/themeContent'
import type {
  HabitatParcProduitsEvidence,
  HabitatRentEvidence,
} from '@/fiche/content/habitatParcSocialProduits'
import type {
  CahierGroupedVerticalBarFigureData,
  CahierTooltipComparison,
  CahierTooltipRow,
} from '@/fiche/cahierFigureGrammaire'
import { cahierNiceDomain } from '@/fiche/cahierFigureGrammaire'
import type { CahierLineReading, CahierLineSelection, CahierLineSeries } from '../cahierLineChart'
import type { CahierDonutReading, CahierDonutRing } from '../cahierDonut'
import { GROUPE_COMPARE_LABEL } from '@/fiche/content/comparisonWording'
import { formatServedRank, formatServedRankAria } from '@/fiche/figureGrammaire'
import CahierDonutChart from '../CahierDonutChart.vue'
import CahierEvidenceSource from '../CahierEvidenceSource.vue'
import CahierGroupedVerticalBarChart from '../CahierGroupedVerticalBarChart.vue'
import CahierLineChart from '../CahierLineChart.vue'
import CahierProse from '../CahierProse.vue'
import { AXIS_PRODUIT_LABELS, PRODUIT_LABELS } from './produitsSection'
import { PRODUIT_COLORS } from './produitsColors'

const props = defineProps<{ evidence: HabitatParcProduitsEvidence }>()
/** Owner-facing focal colour: the Habitat theme strong tone, as section 1 bars use. */
const FOCAL = 'var(--cahier-theme-strong)'
const COMPARISON = 'var(--cahier-comparison-mint)'
const decimal = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 })
const rentDecimal = new Intl.NumberFormat('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const integer = new Intl.NumberFormat('fr-FR')
const signedPoints = new Intl.NumberFormat('fr-FR', { signDisplay: 'exceptZero', maximumFractionDigits: 1 })
const percent = (value: number) => `${decimal.format(value)} %`
const euroPerM2 = (value: number | null) => value === null ? '—' : `${rentDecimal.format(value)} €/m²`
const points = (value: number | null) => value === null ? '—' : `${signedPoints.format(value)} pt`
const hasComparison = computed(() => !props.evidence.comparisonNone)

/** The shared comparison reading: the group's value, with the focal's served rank (none when unranked). */
function comparisonReading(
  value: string,
  rank: { position: number; size: number; ties?: number | null } | null,
): CahierTooltipComparison {
  return {
    value,
    rank: formatServedRank(rank),
    rankEvidence: rank,
    rankAria: formatServedRankAria(rank),
  }
}

// ---- Top-left: the stock index, nice bounds that always carry the 100 tick ---------------
const stockDomain = computed(() => cahierNiceDomain([
  100,
  ...props.evidence.stockTrajectory.flatMap((point) => [point.focalIndex, point.comparisonIndex]),
]))
const stockTicks = computed(() => {
  const ticks = stockDomain.value.ticks
  return ticks.includes(100) ? [...ticks] : [...ticks, 100].sort((a, b) => a - b)
})
const stockSeries = computed<readonly CahierLineSeries[]>(() => [
  {
    key: 'focal', label: props.evidence.focalName, color: FOCAL,
    points: props.evidence.stockTrajectory.map((point) => point.focalIndex),
  },
  ...(hasComparison.value ? [{
    key: 'comparison', label: GROUPE_COMPARE_LABEL, color: COMPARISON, comparison: true,
    points: props.evidence.stockTrajectory.map((point) => point.comparisonIndex),
  }] : []),
])
/** One ordinary row per measure: the index (no rank at the origin year), then the dwelling count with its rank. */
function describeStock(selection: CahierLineSelection): CahierLineReading | null {
  if (selection.kind !== 'x') return null
  const point = props.evidence.stockTrajectory[selection.index]
  if (!point) return null
  const indexRow: CahierTooltipRow = {
    label: props.evidence.focalName,
    value: point.focalIndex === null ? '—' : decimal.format(point.focalIndex),
    tone: 'neutral',
    markerColor: FOCAL,
    comparison: hasComparison.value
      ? comparisonReading(point.comparisonIndex === null ? '—' : decimal.format(point.comparisonIndex), point.comparisonRank)
      : null,
  }
  const dwellingRow: CahierTooltipRow = {
    label: 'Logements',
    value: point.focalTotal === null ? '—' : integer.format(point.focalTotal),
    tone: 'neutral',
    marker: 'slash',
    comparison: hasComparison.value
      ? comparisonReading(point.comparisonTotal === null ? '—' : integer.format(point.comparisonTotal), point.totalRank)
      : null,
  }
  return { title: String(point.year), rows: [indexRow, dwellingRow] }
}

// ---- Bottom-left: the donut of the stock by product, the comparison ring dimmed ---------
const donutRings = computed<CahierDonutRing[]>(() => {
  const focal: CahierDonutRing = {
    key: 'focal',
    label: props.evidence.focalName,
    segments: props.evidence.composition.segments.map((segment) => ({
      key: segment.key, label: segment.label, value: segment.share, color: PRODUIT_COLORS[segment.key],
    })),
  }
  if (!props.evidence.comparisonComposition) return [focal]
  return [focal, {
    key: 'comparison',
    label: GROUPE_COMPARE_LABEL,
    dimmed: true,
    segments: props.evidence.comparisonComposition.segments.map((segment) => ({
      key: segment.key, label: segment.label, value: segment.share, color: PRODUIT_COLORS[segment.key],
    })),
  }]
})
/** The product's tooltip, shared rows: its share of the stock, then its published rent (when one is published). */
function describeProduct(key: string): CahierDonutReading | null {
  const segment = props.evidence.composition.segments.find((item) => item.key === key)
  if (!segment) return null
  const peer = props.evidence.comparisonComposition?.segments.find((item) => item.key === key) ?? null
  const rows: CahierTooltipRow[] = [{
    label: 'Part du parc',
    value: percent(segment.share),
    tone: 'neutral',
    markerColor: PRODUIT_COLORS[segment.key],
    comparison: hasComparison.value && peer ? comparisonReading(percent(peer.share), segment.rank) : null,
  }]
  const rent: HabitatRentEvidence | null = segment.rent
  if (rent && rent.focal !== null) {
    rows.push({
      label: 'Loyer moyen',
      value: euroPerM2(rent.focal),
      tone: 'neutral',
      marker: 'slash',
      comparison: hasComparison.value && rent.comparison !== null ? comparisonReading(euroPerM2(rent.comparison), rent.rank) : null,
    })
  }
  return { title: segment.label, rows }
}

// ---- Bottom-right: the first-letting gap in points, both dates named on the axis and rows --
const gainFigure = computed<CahierGroupedVerticalBarFigureData>(() => ({
  categories: props.evidence.gainLoss.map((gap) => ({
    key: gap.key, label: PRODUIT_LABELS[gap.key], axisLabel: AXIS_PRODUIT_LABELS[gap.key],
  })),
  series: [
    {
      key: 'focal', label: props.evidence.focalName, color: FOCAL,
      values: props.evidence.gainLoss.map((gap) => gap.focalGain),
    },
    ...(hasComparison.value ? [{
      key: 'comparison', label: GROUPE_COMPARE_LABEL, color: COMPARISON, comparisonFor: 'focal',
      values: props.evidence.gainLoss.map((gap) => gap.comparisonGain),
      ranks: props.evidence.gainLoss.map((gap) => gap.gainRank),
    }] : []),
  ],
  xAxisTitle: 'Par loyer moyen au m², du plus bas au plus haut',
  yAxisTitle: 'Écart en points : mises 2015–2024 moins parc au 1er janvier 2025',
  description: 'Part des mises en location 2015–2024 moins part du parc au 1er janvier 2025, par produit.',
  formatValue: points,
  formatAxisTick: (value) => new Intl.NumberFormat('fr-FR', { signDisplay: 'exceptZero', maximumFractionDigits: 0 }).format(value),
  replaceRows: true,
  categoryRows: props.evidence.gainLoss.map((gap) => [
    {
      label: 'Mises en location 2015–2024',
      value: percent(gap.focalRecentShare),
      tone: 'neutral' as const,
      markerColor: FOCAL,
      comparison: hasComparison.value && gap.comparisonRecentShare !== null
        ? comparisonReading(percent(gap.comparisonRecentShare), gap.recentRank)
        : null,
    },
    {
      label: 'Parc au 1er janvier 2025',
      value: percent(gap.focalStockShare),
      tone: 'neutral' as const,
      markerColor: FOCAL,
      comparison: hasComparison.value && gap.comparisonStockShare !== null
        ? comparisonReading(percent(gap.comparisonStockShare), gap.stockRank)
        : null,
    },
    {
      label: 'Écart en points',
      value: points(gap.focalGain),
      tone: 'neutral' as const,
      markerColor: FOCAL,
      comparison: hasComparison.value && gap.comparisonGain !== null
        ? comparisonReading(points(gap.comparisonGain), gap.gainRank)
        : null,
    },
  ]),
}))

function sourceFor(source: ContentSource): AedarEvidenceSource {
  return {
    label: source.source,
    version: source.version,
    url: source.url ?? '',
    credit: null,
    datedLinks: source.datedLinks,
    referenceDate: source.referenceDate,
    publicationDate: source.publicationDate,
  }
}
</script>

<template>
  <div class="habitat-produits">
    <div class="produits-opening">
      <div class="produits-stock-cell">
        <CahierLineChart
          class="produits-stock"
          :title="evidence.figureTitles.stock"
          :x-labels="evidence.stockTrajectory.map((point) => String(point.year))"
          :series="stockSeries"
          :y-minimum="stockDomain.minimum"
          :y-maximum="stockDomain.maximum"
          :y-ticks="stockTicks"
          x-title="Année"
          y-title="Indice (2012 = 100)"
          :format-tick="(value) => new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 }).format(value)"
          :describe="describeStock"
          legend-label="Séries de l’indice"
        />
        <p v-if="evidence.stockAxisMinimum < 100" class="cahier-evidence-source produits-axis-note">
          L’indice passe sous 100 : l’axe est prolongé au-dessous.
        </p>
      </div>
      <aside class="argument-side produits-copy">
        <CahierProse class="argument-copy" :blocks="evidence.prose" />
        <div class="produits-sources">
          <CahierEvidenceSource :source="sourceFor(evidence.sources[0]!)" />
        </div>
      </aside>
      <div class="produits-donut-cell">
        <p class="cahier-figure-title produits-title">{{ evidence.figureTitles.composition }}</p>
        <CahierDonutChart
          class="produits-donut"
          :title="`${evidence.figureTitles.composition} : ${evidence.focalName}`"
          :rings="donutRings"
          :describe="describeProduct"
          :legend-label="'Produits'"
          :ring-legend-label="'Anneaux'"
        />
        <p class="cahier-evidence-source produits-composition-note">{{ evidence.compositionNote }}</p>
      </div>
      <div class="produits-flux-cell">
        <p class="cahier-figure-title produits-title">{{ evidence.figureTitles.gainLoss }}</p>
        <CahierGroupedVerticalBarChart :figure="gainFigure" signed-nice-scale />
      </div>
    </div>
    <p class="cahier-evidence-source produits-note">{{ evidence.survivorCaveat }}</p>
    <p class="cahier-evidence-source produits-footer">{{ evidence.footerNote }}</p>
  </div>
</template>

<style scoped>
.habitat-produits { min-width: 0; }
.produits-opening {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  gap: var(--space-10);
  align-items: center;
}
.produits-stock-cell,
.produits-donut-cell,
.produits-flux-cell,
.produits-stock,
.produits-copy { min-width: 0; margin: 0; }
.produits-stock-cell,
.produits-donut-cell,
.produits-flux-cell { display: grid; gap: var(--space-3); }
.produits-copy { display: grid; gap: var(--space-3); }
.produits-copy .argument-copy { margin: 0; text-align: left; }
.produits-sources { display: grid; gap: var(--space-1); }
.produits-title { text-align: center; }
.produits-composition-note,
.produits-axis-note,
.produits-price-note { margin: 0; }
.produits-note,
.produits-footer {
  margin: var(--space-6) 0 0;
  padding-top: var(--space-3);
  border-top: 1px solid var(--fine-rule);
}
@media (max-width: 760px) {
  .produits-opening { grid-template-columns: minmax(0, 1fr); gap: var(--space-8); }
}
</style>
<style>
@import "../cahierEvidenceSource.css";
</style>
