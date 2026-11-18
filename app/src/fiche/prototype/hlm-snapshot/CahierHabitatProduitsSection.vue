<script setup lang="ts">
/** THROWAWAY #1039 — second Habitat Cahier section: four-quadrant composition. */
import { computed } from 'vue'
import type { AedarEvidenceSource, ContentSource } from '@/fiche/content/themeContent'
import type {
  HabitatParcProduitsEvidence,
  HabitatPeriodEvidence,
} from '@/fiche/content/habitatParcSocialProduits'
import type {
  CahierGroupedBarSegment,
  CahierGroupedVerticalBarFigureData,
} from '@/fiche/cahierFigureGrammaire'
import { GROUPE_COMPARE_LABEL } from '@/fiche/content/comparisonWording'
import CahierEvidenceSource from '../CahierEvidenceSource.vue'
import CahierGroupedVerticalBarChart from '../CahierGroupedVerticalBarChart.vue'
import CahierProse from '../CahierProse.vue'
import CahierStackedShareBars from '../CahierStackedShareBars.vue'
import HlmStockTrajectory from './HlmStockTrajectory.vue'

const props = defineProps<{ evidence: HabitatParcProduitsEvidence }>()

const compositionRows = computed(() => [
  {
    key: 'focal',
    label: props.evidence.focalName,
    total: props.evidence.composition.total,
    segments: props.evidence.composition.segments.map((segment) => ({ ...segment, value: segment.count })),
  },
  ...(props.evidence.comparisonComposition ? [{
    key: 'comparison',
    label: GROUPE_COMPARE_LABEL,
    total: props.evidence.comparisonComposition.total,
    segments: props.evidence.comparisonComposition.segments.map((segment) => ({ ...segment, value: segment.count })),
  }] : []),
])

const AXIS_LABELS: Readonly<Record<string, string>> = {
  'avant-1977': 'av.77',
  '1977-1999': '77–99',
  '2000-2007': '00–07',
  '2008-2014': '08–14',
  '2015-2019': '15–19',
  '2020-2024': '20–24',
}

function seriesFor(label: string, periods: readonly HabitatPeriodEvidence[], key: string, color: string) {
  return {
    key,
    label,
    color,
    values: periods.map(() => 100),
    segments: periods.map((period) => period.counts.map((count, group): CahierGroupedBarSegment => ({
      key: `${key}-${period.label}-${group}`,
      label: props.evidence.composition.segments[group]?.label ?? `Groupe ${group}`,
      color: props.evidence.composition.segments[group]?.color ?? 'var(--editorial-muted)',
      value: period.shares[group] ?? 0,
      count,
    }))),
  }
}

const flowFigure = computed<CahierGroupedVerticalBarFigureData>(() => ({
  categories: props.evidence.periods.map((period) => ({
    key: period.label,
    label: `Période ${period.label}`,
    axisLabel: AXIS_LABELS[period.label] ?? period.label,
  })),
  series: [
    seriesFor(props.evidence.focalName, props.evidence.periods, 'focal', 'var(--ink, var(--editorial-ink))'),
    ...(props.evidence.comparisonPeriods
      ? [seriesFor(GROUPE_COMPARE_LABEL, props.evidence.comparisonPeriods, 'comparison', 'var(--cahier-comparison-mint)')]
      : []),
  ],
  xAxisTitle: 'Année de première mise en location',
  yAxisTitle: 'Part du parc survivant (%)',
  description: `Parts des produits par cohorte de première mise en location, à ${props.evidence.territory.name}. ${props.evidence.survivorCaveat}`,
  formatValue: (value) => new Intl.NumberFormat('fr-FR').format(value),
}))

function sourceFor(source: ContentSource): AedarEvidenceSource {
  return {
    label: source.source,
    version: source.version,
    url: source.url ?? '',
    credit: null,
    referenceDate: source.referenceDate,
    publicationDate: source.publicationDate,
  }
}
</script>

<template>
  <div class="habitat-produits">
    <div class="produits-opening">
      <CahierStackedShareBars
        class="produits-composition"
        :title="evidence.figureTitles.composition"
        :rows="compositionRows"
        value-unit="logements"
        legend-label="Produits du parc social"
      />
      <aside class="argument-side produits-copy">
        <CahierProse class="argument-copy" :blocks="evidence.prose" />
        <div class="produits-sources">
          <CahierEvidenceSource v-for="source in evidence.sources" :key="source.id" :source="sourceFor(source)" />
        </div>
      </aside>
      <HlmStockTrajectory
        class="produits-stock"
        :title="evidence.figureTitles.stock"
        :focal-name="evidence.focalName"
        :points="evidence.stockTrajectory"
        :index-note="evidence.indexBasis"
      />
      <div class="produits-flow">
        <p class="cahier-figure-title produits-flow-title">{{ evidence.figureTitles.flow }}</p>
        <CahierGroupedVerticalBarChart :figure="flowFigure" />
      </div>
    </div>
    <p class="cahier-evidence-source produits-scope">{{ evidence.scopeNote }}</p>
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
.produits-stock,
.produits-flow,
.produits-copy { min-width: 0; margin: 0; }
.produits-copy { display: grid; gap: var(--space-3); }
.produits-copy .argument-copy { margin: 0; text-align: left; }
.produits-sources { display: grid; gap: var(--space-1); }
.produits-flow-title { text-align: center; }
.produits-scope,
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
