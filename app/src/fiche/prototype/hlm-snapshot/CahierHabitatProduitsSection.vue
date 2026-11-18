<script setup lang="ts">
/** THROWAWAY #1039 — second Habitat Cahier section: four-quadrant composition. */
import { computed } from 'vue'
import type { AedarEvidenceSource, ContentSource } from '@/fiche/content/themeContent'
import type { HabitatParcProduitsEvidence, HabitatRentEvidence } from '@/fiche/content/habitatParcSocialProduits'
import type {
  CahierGroupedVerticalBarFigureData,
  CahierTooltipComparison,
  CahierTooltipRow,
} from '@/fiche/cahierFigureGrammaire'
import type { CahierLineReading, CahierLineSelection, CahierLineSeries } from '../cahierLineChart'
import { GROUPE_COMPARE_LABEL } from '@/fiche/content/comparisonWording'
import { formatServedRank, formatServedRankAria } from '@/fiche/figureGrammaire'
import CahierEvidenceSource from '../CahierEvidenceSource.vue'
import CahierGroupedVerticalBarChart from '../CahierGroupedVerticalBarChart.vue'
import CahierLineChart from '../CahierLineChart.vue'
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
const dwellings = (value: number | null) => value === null ? null : `${integer.format(value)} logements`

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
const points = (value: number | null) => value === null ? '—' : `${new Intl.NumberFormat('fr-FR', { signDisplay: 'exceptZero', maximumFractionDigits: 1 }).format(value)} pt`
const hasComparison = computed(() => !props.evidence.comparisonNone)

/** The shared comparison reading: the group's value, with the focal's served rank. */
function comparisonReading(
  value: string,
  rank: { position: number; size: number; ties?: number | null } | null,
  detail: string | null = null,
): CahierTooltipComparison {
  return {
    value,
    detail,
    rank: formatServedRank(rank),
    rankEvidence: rank,
    rankAria: formatServedRankAria(rank),
  }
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
      ranks: props.evidence.gainLoss.map((gap) => gap.rank),
    }] : []),
  ],
  xAxisTitle: 'Par loyer moyen au m², du plus bas au plus haut',
  yAxisTitle: 'Écart (points)',
  description: 'Part des mises en location 2015–2024 moins part du stock 2025, par produit.',
  formatValue: points,
  formatAxisTick: (value) => new Intl.NumberFormat('fr-FR', { signDisplay: 'exceptZero', maximumFractionDigits: 0 }).format(value),
}))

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
function describeStock(selection: CahierLineSelection): CahierLineReading | null {
  if (selection.kind !== 'x') return null
  const point = props.evidence.stockTrajectory[selection.index]
  if (!point) return null
  const row: CahierTooltipRow = {
    label: props.evidence.focalName,
    value: point.focalIndex === null ? '—' : decimal.format(point.focalIndex),
    detail: dwellings(point.focalTotal),
    tone: 'neutral',
    markerColor: FOCAL,
    comparison: hasComparison.value
      ? comparisonReading(
        point.comparisonIndex === null ? '—' : decimal.format(point.comparisonIndex),
        point.comparisonRank,
        dwellings(point.comparisonTotal),
      )
      : null,
  }
  return { title: String(point.year), rows: [row] }
}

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
