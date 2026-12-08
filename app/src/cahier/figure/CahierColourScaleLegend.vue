<script setup lang="ts">
/**
 * La légende d'une échelle de couleur numérique (#1336) — l'unique rendu pour
 * Modifier, Aperçu et le Cahier. Aucune mise en page propre : le continu est la
 * rampe du Cahier (`CahierContinuousMapLegend`), les classes sont la légende de
 * figure du Cahier (`CahierFigureLegend`, une pastille de couleur par classe).
 * Le titre n'est écrit qu'une fois.
 */
import { computed } from 'vue'
import CahierContinuousMapLegend from '@/fiche/prototype/CahierContinuousMapLegend.vue'
import CahierFigureLegend from '@/fiche/prototype/CahierFigureLegend.vue'
import { FIGURE_ECHELLE_CLASSES_LABEL } from '../content'
import type { FigureColourLegend } from './grammar'

const props = defineProps<{ legend: FigureColourLegend }>()

const entries = computed(() => props.legend.bands.map((band) => ({
  key: band.key, label: band.label, marker: 'dot' as const, color: band.color,
})))
const markColors = computed(() => Object.fromEntries(props.legend.bands.map((band) => [band.key, band.color])))
</script>

<template>
  <div class="cahier-figure__colour-scale" data-colour-scale-legend>
    <CahierContinuousMapLegend
      v-if="props.legend.mode === 'continu'"
      :title="props.legend.title"
      :colors="props.legend.colors"
      :tick-labels="props.legend.tickLabels"
      :tick-positions="props.legend.tickPositions"
      :note="props.legend.note ?? ''"
    />
    <template v-else>
      <p class="cahier-colour-scale__title type-figure-label">{{ props.legend.title }}</p>
      <CahierFigureLegend :entries="entries" :label="FIGURE_ECHELLE_CLASSES_LABEL" :mark-colors="markColors" />
      <p v-if="props.legend.note" class="cahier-colour-scale__note cahier-evidence-source">{{ props.legend.note }}</p>
    </template>
  </div>
</template>

<style scoped>
.cahier-figure__colour-scale { display: grid; gap: var(--space-2); min-width: 0; margin-top: var(--space-2); }
.cahier-colour-scale__title { margin: 0; text-align: center; }
.cahier-colour-scale__note { margin: 0; text-align: center; }
</style>
