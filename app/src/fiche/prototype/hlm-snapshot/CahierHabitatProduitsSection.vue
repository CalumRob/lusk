<script setup lang="ts">
/** THROWAWAY #1039 — second Habitat Cahier section: four-quadrant composition. */
import { computed } from 'vue'
import type { AedarEvidenceSource, ContentSource } from '@/fiche/content/themeContent'
import type { CahierDonutSegment } from '../cahierDonut'
import type { HabitatParcProduitsEvidence } from '@/fiche/content/habitatParcSocialProduits'
import CahierEvidenceSource from '../CahierEvidenceSource.vue'
import CahierDonutChart from '../CahierDonutChart.vue'
import CahierProse from '../CahierProse.vue'
import HlmProduitsTrajectory from './HlmProduitsTrajectory.vue'

const props = defineProps<{ evidence: HabitatParcProduitsEvidence }>()
const donutSegments = (segments: readonly { key: string; label: string; count: number; color: string }[]): readonly CahierDonutSegment[] =>
  segments.map((segment) => ({ key: segment.key, label: segment.label, value: segment.count, color: segment.color }))
const focalSegments = computed(() => donutSegments(props.evidence.focalDonut.segments))
const comparisonSegments = computed(() => props.evidence.comparisonDonut ? donutSegments(props.evidence.comparisonDonut.segments) : [])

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
      <CahierDonutChart
        class="produits-figure-col"
        title="Répartition des logements sociaux par produit"
        :segments="focalSegments"
        :center-value="new Intl.NumberFormat('fr-FR').format(evidence.focalDonut.total)"
        center-label="logements"
        value-unit="logements"
        legend-label="Produits du parc social"
      />
      <aside class="argument-side produits-copy">
        <CahierProse class="argument-copy" :blocks="evidence.prose" />
        <div class="produits-sources">
          <CahierEvidenceSource v-for="source in evidence.sources" :key="source.id" :source="sourceFor(source)" />
        </div>
      </aside>
      <CahierDonutChart
        v-if="evidence.comparisonDonut"
        class="produits-figure-col"
        :title="evidence.figureTitles.comparison"
        :segments="comparisonSegments"
        :center-value="new Intl.NumberFormat('fr-FR').format(evidence.comparisonDonut.total)"
        center-label="logements"
        value-unit="logements"
        legend-label="Produits du groupe comparé"
        size="compact"
      />
      <div v-else class="produits-no-comparison">
        <p class="cahier-evidence-source">Aucune comparaison sélectionnée.</p>
      </div>
      <HlmProduitsTrajectory
        class="produits-trajectory-col"
        :title="evidence.figureTitles.trajectory"
        :focal-name="evidence.focalName"
        :cohort-bins="evidence.cohortBins"
        :stock-line="evidence.stockLine"
        :survivor-caveat="evidence.survivorCaveat"
      />
    </div>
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
.produits-figure-col,
.produits-trajectory-col,
.produits-copy,
.produits-no-comparison { min-width: 0; margin: 0; }
.produits-copy { display: grid; gap: var(--space-3); }
.produits-copy .argument-copy { margin: 0; text-align: left; }
.produits-sources { display: grid; gap: var(--space-1); }
.produits-no-comparison { text-align: center; }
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
