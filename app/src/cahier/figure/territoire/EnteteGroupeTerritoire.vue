<script setup lang="ts">
/**
 * L'en-tête d'un groupe (créneau de Barres ou groupe d'Anneaux) dans l'onglet
 * Territoire(s) (#1581) : son nom et la cible « Ajouter dans le groupe »,
 * partagés par les deux marques.
 */
import { FIGURE_TOILE_AJOUTER_DANS_GROUPE_LABEL } from '@/cahier/content'

defineProps<{
  nom: string
  groupeId: string
  actif?: boolean
}>()

const emit = defineEmits<{
  cibler: []
}>()
</script>

<template>
  <header class="territoire-groupe" :data-groupe-territoire="groupeId">
    <span class="territoire-groupe__nom" data-groupe-nom>{{ nom }}</span>
    <button
      type="button"
      class="territoire-groupe__cible"
      data-ajouter-dans-groupe-territoire
      :aria-pressed="actif === true"
      @click="emit('cibler')"
    >{{ FIGURE_TOILE_AJOUTER_DANS_GROUPE_LABEL }}</button>
  </header>
</template>

<style scoped>
.territoire-groupe { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 10px; padding: 4px 0 2px; border-bottom: 1px solid color-mix(in srgb, var(--cahier-default) 22%, transparent); }
.territoire-groupe__nom { font: 600 0.88rem/1.3 var(--font-body); min-width: 0; flex: 1 1 8rem; }
.territoire-groupe__cible { min-height: 1.8rem; padding: 0 0.5rem; border: 1px solid color-mix(in srgb, var(--cahier-default) 35%, transparent); background: transparent; color: var(--text-secondary); font: 500 0.78rem/1.2 var(--font-body); cursor: pointer; }
.territoire-groupe__cible[aria-pressed="true"] { background: var(--ink); color: var(--paper); border-color: var(--ink); }
</style>
