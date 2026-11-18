<script setup lang="ts">
/** THROWAWAY #1039 — second Habitat Cahier section: four-quadrant composition. */
import { computed } from 'vue'
import type { AedarEvidenceSource, ContentSource } from '@/fiche/content/themeContent'
import type { HabitatParcProduitsEvidence } from '@/fiche/content/habitatParcSocialProduits'
import type { CahierGroupedVerticalBarFigureData, FigureLegendEntry } from '@/fiche/cahierFigureGrammaire'
import type { CahierLineSeries, CahierLineSelection, CahierLineReading } from '../cahierLineChart'
import { GROUPE_COMPARE_LABEL } from '@/fiche/content/comparisonWording'
import CahierEvidenceSource from '../CahierEvidenceSource.vue'
import CahierGroupedVerticalBarChart from '../CahierGroupedVerticalBarChart.vue'
import CahierLineChart from '../CahierLineChart.vue'
import CahierProse from '../CahierProse.vue'

const props = defineProps<{ evidence: HabitatParcProduitsEvidence }>()
const percent = (value: number) => `${new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 }).format(value)} %`

const compositionFigure = computed<CahierGroupedVerticalBarFigureData>(() => ({
  categories: props.evidence.composition.segments.map((segment) => ({
    key: segment.key,
    label: segment.label,
    axisLabel: segment.key === 'tres_social' ? 'Très soc.'
      : segment.key === 'plus_pla_ordinaire' ? 'PLUS'
        : segment.key === 'hlm_historiques' ? 'HLM' : segment.label,
  })),
  series: [
    {
      key: 'focal', label: props.evidence.focalName, color: 'var(--ink, var(--editorial-ink))',
      values: props.evidence.composition.segments.map((segment) => segment.share),
    },
    ...(props.evidence.comparisonComposition ? [{
      key: 'comparison', label: GROUPE_COMPARE_LABEL, color: 'var(--cahier-comparison-mint)',
      values: props.evidence.comparisonComposition.segments.map((segment) => segment.share),
      comparisonFor: 'focal',
    }] : []),
  ],
  xAxisTitle: 'Produits, du plus ciblé au plus abordable',
  yAxisTitle: 'Part du parc (%)',
  description: `Répartition du parc social de ${props.evidence.focalName} par produit. « Autres » est un solde sans rang.`,
  formatValue: percent,
  formatAxisTick: percent,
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
    key: 'focal', label: props.evidence.focalName, color: 'var(--ink, var(--editorial-ink))',
    points: props.evidence.stockTrajectory.map((point) => point.focalIndex),
  },
  ...(!props.evidence.comparisonNone ? [{
    key: 'comparison', label: GROUPE_COMPARE_LABEL, color: 'var(--cahier-comparison-mint)', comparison: true,
    points: props.evidence.stockTrajectory.map((point) => point.comparisonIndex),
  }] : []),
])
function describeStock(selection: CahierLineSelection): CahierLineReading | null {
  if (selection.kind !== 'x') return null
  const point = props.evidence.stockTrajectory[selection.index]
  if (!point) return null
  return {
    title: String(point.year),
    rows: [
      {
        label: props.evidence.focalName, tone: 'neutral' as const,
        value: `${new Intl.NumberFormat('fr-FR').format(point.focalTotal ?? 0)} logements · indice ${new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 }).format(point.focalIndex ?? 0)}`,
        markerColor: 'var(--ink, var(--editorial-ink))',
      },
      ...(!props.evidence.comparisonNone ? [{
        label: GROUPE_COMPARE_LABEL, tone: 'neutral' as const,
        value: `${new Intl.NumberFormat('fr-FR').format(point.comparisonTotal ?? 0)} logements · indice ${new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 }).format(point.comparisonIndex ?? 0)}`,
        markerColor: 'var(--cahier-comparison-mint)',
      }] : []),
    ],
  }
}

const slopeMaximum = computed(() => Math.ceil(Math.max(40, ...props.evidence.slopes.flatMap((s) => [
  s.focalStockShare, s.focalRecentShare, s.comparisonStockShare, s.comparisonRecentShare,
])) / 10) * 10)
const slopeTicks = computed(() => [0, slopeMaximum.value / 2, slopeMaximum.value])
const slopeSeries = computed<readonly CahierLineSeries[]>(() => props.evidence.slopes.flatMap((slope) => [
  {
    key: `focal-${slope.key}`, label: slope.label, color: slope.color,
    points: [slope.focalStockShare, slope.focalRecentShare],
  },
  ...(!props.evidence.comparisonNone ? [{
    key: `comparison-${slope.key}`, label: slope.label, color: 'var(--cahier-comparison-mint)',
    points: [slope.comparisonStockShare, slope.comparisonRecentShare], comparison: true,
  }] : []),
]))
function describeSlope(selection: CahierLineSelection): CahierLineReading | null {
  if (selection.kind !== 'series') return null
  const key = selection.key.replace(/^(focal|comparison)-/, '')
  const slope = props.evidence.slopes.find((item) => item.key === key)
  if (!slope) return null
  const label = props.evidence.composition.segments.find((item) => item.key === key)?.label ?? slope.label
  return {
    title: label,
    rows: [
      { label: 'Stock → mises en location', value: `${percent(slope.focalStockShare)} → ${percent(slope.focalRecentShare)}`, tone: 'neutral', markerColor: slope.color },
      ...(!props.evidence.comparisonNone ? [{
        label: GROUPE_COMPARE_LABEL,
        value: `${percent(slope.comparisonStockShare)} → ${percent(slope.comparisonRecentShare)}`,
        tone: 'neutral' as const, markerColor: 'var(--cahier-comparison-mint)',
      }] : []),
    ],
  }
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
      <CahierLineChart
        class="produits-slope"
        :title="evidence.figureTitles.slope"
        :x-labels="['Stock 2025', 'Mises en location 2015–2024']"
        :series="slopeSeries"
        :y-minimum="0"
        :y-maximum="slopeMaximum"
        :y-ticks="slopeTicks"
        y-title="Part du parc ou des mises en location (%)"
        :format-tick="(value) => `${new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 }).format(value)} %`"
        inspect="series"
        end-labels
        :describe="describeSlope"
        legend-label="Produits"
      />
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
.produits-stock,
.produits-slope,
.produits-copy { min-width: 0; margin: 0; }
.produits-copy { display: grid; gap: var(--space-3); }
.produits-copy .argument-copy { margin: 0; text-align: left; }
.produits-sources { display: grid; gap: var(--space-1); }
.produits-title { text-align: center; }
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
