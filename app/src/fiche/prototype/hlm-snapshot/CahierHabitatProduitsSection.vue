<script setup lang="ts">
/** THROWAWAY #1039 — second Habitat Cahier section: four-quadrant composition. */
import { computed } from 'vue'
import type { AedarEvidenceSource, ContentSource } from '@/fiche/content/themeContent'
import type {
  HabitatParcProduitsEvidence,
  HabitatRentEvidence,
  HabitatPricePresencePoint,
} from '@/fiche/content/habitatParcSocialProduits'
import type {
  CahierGroupedVerticalBarFigureData,
  CahierTooltipComparison,
  CahierTooltipRow,
} from '@/fiche/cahierFigureGrammaire'
import { cahierNiceDomain } from '@/fiche/cahierFigureGrammaire'
import type { CahierLineReading, CahierLineSelection, CahierLineSeries } from '../cahierLineChart'
import { GROUPE_COMPARE_LABEL } from '@/fiche/content/comparisonWording'
import { HABITAT_PRODUITS_COPY } from '@/fiche/content/habitatPresentationCopy'
import { formatServedRank, formatServedRankAria } from '@/fiche/figureGrammaire'
import CahierEvidenceSource from '../CahierEvidenceSource.vue'
import CahierGroupedVerticalBarChart from '../CahierGroupedVerticalBarChart.vue'
import CahierLineChart from '../CahierLineChart.vue'
import CahierPointPlot from '../CahierPointPlot.vue'
import type { CahierPointPlotProduct } from '../cahierPointPlot'
import CahierProse from '../CahierProse.vue'
import { AXIS_PRODUIT_LABELS, PRODUIT_LABELS } from './produitsSection'

const props = defineProps<{ evidence: HabitatParcProduitsEvidence }>()
/** Owner-facing focal colour: the Habitat theme strong tone, as section 1 bars use. */
const FOCAL = 'var(--cahier-theme-strong)'
const COMPARISON = 'var(--cahier-comparison-mint)'
const decimal = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 })
const rentDecimal = new Intl.NumberFormat('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const integer = new Intl.NumberFormat('fr-FR')
const percent = (value: number) => `${decimal.format(value)} %`
const euroPerM2 = (value: number | null) => value === null ? '—' : `${rentDecimal.format(value)} €/m²`
const hasComparison = computed(() => !props.evidence.comparisonNone)

/** The shared comparison reading: the group's value, with the focal's served rank. */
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

/** The composition's rent as one shared row beneath the category: the territory's value and the group's. */
function rentRow(rent: HabitatRentEvidence | null, comparisonOn: boolean): readonly CahierTooltipRow[] | null {
  if (!rent) return null
  return [{
    label: 'Loyer moyen',
    value: euroPerM2(rent.focal),
    tone: 'neutral',
    marker: 'slash',
    comparison: comparisonOn && rent.comparison !== null ? comparisonReading(euroPerM2(rent.comparison), rent.rank) : null,
  }]
}

const compositionFigure = computed<CahierGroupedVerticalBarFigureData>(() => {
  const focalSegments = props.evidence.composition.segments
  const comparisonSegments = props.evidence.comparisonComposition?.segments ?? null
  return {
    categories: focalSegments.map((segment) => ({
      key: segment.key,
      label: segment.label,
      axisLabel: AXIS_PRODUIT_LABELS[segment.key],
    })),
    series: [
      {
        key: 'focal', label: props.evidence.focalName, color: FOCAL,
        values: focalSegments.map((segment) => segment.share),
      },
      ...(comparisonSegments ? [{
        key: 'comparison', label: GROUPE_COMPARE_LABEL, color: COMPARISON,
        values: comparisonSegments.map((segment) => segment.share),
        comparisonFor: 'focal',
        ranks: focalSegments.map((segment) => segment.rank),
      }] : []),
    ],
    xAxisTitle: 'Par loyer moyen au m², du plus bas au plus haut',
    yAxisTitle: 'Part du parc (%)',
    description: `Répartition du parc social de ${props.evidence.focalName} par produit. « Autres » est un solde sans rang.`,
    formatValue: percent,
    formatAxisTick: percent,
    categoryRows: focalSegments.map((segment) => rentRow(segment.rent, hasComparison.value)),
  }
})

const stockMaximum = computed(() => Math.max(100, ...props.evidence.stockTrajectory.flatMap((point) => [
  point.focalIndex ?? 0, point.comparisonIndex ?? 0,
])))
const stockTicks = computed(() => {
  const low = props.evidence.stockAxisMinimum
  const high = stockMaximum.value
  return [low, (low + high) / 2, high]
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
/** One ordinary row per measure: the index, then the dwelling count, each with its own comparison and rank. */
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

/** The price-vs-presence rows: the product's share of the stock, then its published rent. */
function priceRows(point: HabitatPricePresencePoint): readonly CahierTooltipRow[] {
  return [
    {
      label: 'Part du parc',
      value: percent(point.focalShare),
      tone: 'neutral',
      markerColor: FOCAL,
      comparison: hasComparison.value && point.comparisonShare !== null
        ? comparisonReading(percent(point.comparisonShare), point.shareRank)
        : null,
    },
    {
      label: 'Loyer moyen',
      value: euroPerM2(point.focalRent),
      tone: 'neutral',
      marker: 'slash',
      comparison: hasComparison.value && point.comparisonRent !== null
        ? comparisonReading(euroPerM2(point.comparisonRent), point.rentRank)
        : null,
    },
  ]
}
const pricePlotProducts = computed<CahierPointPlotProduct[]>(() => props.evidence.pricePresence.points.map((point) => ({
  key: point.key,
  label: point.label,
  focal: { x: point.focalShare, y: point.focalRent },
  comparison: hasComparison.value && point.comparisonShare !== null && point.comparisonRent !== null
    ? { x: point.comparisonShare, y: point.comparisonRent }
    : null,
  rows: priceRows(point),
})))
/** Nice bounds: presence from zero; rent need not start at zero (rents sit in a narrow band). */
const priceXDomain = computed(() => cahierNiceDomain(
  props.evidence.pricePresence.points.flatMap((point) => [point.focalShare, point.comparisonShare]),
  { includeZero: true },
))
const priceYDomain = computed(() => cahierNiceDomain(
  props.evidence.pricePresence.points.flatMap((point) => [point.focalRent, point.comparisonRent]),
))
const unpublishedRentNote = computed(() => props.evidence.pricePresence.unpublishedRent
  .map((key) => PRODUIT_LABELS[key]).join(', '))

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
      <div class="produits-composition">
        <p class="cahier-figure-title produits-title">{{ evidence.figureTitles.composition }}</p>
        <CahierGroupedVerticalBarChart :figure="compositionFigure" />
        <p class="cahier-evidence-source produits-composition-note">{{ evidence.compositionNote }}</p>
      </div>
      <aside class="argument-side produits-copy">
        <CahierProse class="argument-copy" :blocks="evidence.prose" />
        <div class="produits-sources">
          <CahierEvidenceSource :source="sourceFor(evidence.sources[0]!)" />
        </div>
      </aside>
      <div class="produits-stock-cell">
        <CahierLineChart
          class="produits-stock"
          :title="evidence.figureTitles.stock"
          :x-labels="evidence.stockTrajectory.map((point) => String(point.year))"
          :series="stockSeries"
          :y-minimum="evidence.stockAxisMinimum"
          :y-maximum="stockMaximum"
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
      <div class="produits-flux-cell">
        <p class="cahier-figure-title produits-title">{{ evidence.figureTitles.pricePresence }}</p>
        <CahierPointPlot
          class="produits-price-plot"
          :products="pricePlotProducts"
          :x-domain="priceXDomain"
          :y-domain="priceYDomain"
          x-title="Part du parc social (%)"
          y-title="Loyer moyen (€/m²)"
          :focal-color="FOCAL"
          :comparison-color="COMPARISON"
          connectors
          :format-x-tick="(value) => new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 }).format(value)"
          :format-y-tick="(value) => new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 }).format(value)"
          :plot-label="`${HABITAT_PRODUITS_COPY.figures.pricePresence} : ${evidence.focalName}`"
        />
        <p v-if="unpublishedRentNote" class="cahier-evidence-source produits-price-note">
          Loyer non publié pour {{ unpublishedRentNote }} : pas de point.
        </p>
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
.produits-composition,
.produits-stock-cell,
.produits-flux-cell,
.produits-stock,
.produits-copy { min-width: 0; margin: 0; }
.produits-stock-cell { display: grid; gap: var(--space-3); }
.produits-flux-cell { display: grid; gap: var(--space-3); }
.produits-copy { display: grid; gap: var(--space-3); }
.produits-copy .argument-copy { margin: 0; text-align: left; }
.produits-sources { display: grid; gap: var(--space-1); }
.produits-title { text-align: center; }
.produits-composition-note { margin: var(--space-2) 0 0; }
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
