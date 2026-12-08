<script setup lang="ts">
/**
 * La légende d'une échelle de couleur numérique (#1336) — l'unique rendu pour
 * Modifier, Aperçu et le Cahier : la barre des classes avec les bornes en
 * graduations dessous (ou la rampe en Continu). Le titre de la légende est le
 * texte de légende éditable de la Figure, jamais une seconde copie ici.
 */
import EchelleCouleurBar from './EchelleCouleurBar.vue'
import type { FigureColourLegend } from './grammar'

const props = defineProps<{ legend: FigureColourLegend; afficherTitre?: boolean }>()
</script>

<template>
  <div class="cahier-figure__colour-scale" data-colour-scale-legend>
    <p v-if="props.afficherTitre" class="cahier-colour-scale__title type-figure-label">{{ props.legend.title }}</p>
    <EchelleCouleurBar
      :colors="props.legend.colors"
      :tick-labels="props.legend.tickLabels"
      :tick-positions="props.legend.tickPositions"
      :mode="props.legend.mode"
      :aria-label="props.legend.title"
    />
    <p v-if="props.legend.note" class="cahier-colour-scale__note cahier-evidence-source">{{ props.legend.note }}</p>
  </div>
</template>

<style scoped>
.cahier-figure__colour-scale { display: grid; gap: var(--space-2); min-width: 0; margin-top: var(--space-2); }
.cahier-colour-scale__title { margin: 0; text-align: center; }
.cahier-colour-scale__note { margin: 0; text-align: center; }
</style>
