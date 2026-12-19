<script setup lang="ts">
/**
 * L'en-tête d'un groupe (créneau de Barres ou groupe d'Anneaux) dans l'onglet
 * Territoire(s) (#1581) : son nom et la cible « Ajouter dans le groupe »,
 * partagés par les deux marques. Un groupe d'Anneaux plein (3 anneaux) n'offre
 * plus la cible du groupe mais celle d'un nouveau groupe, comme la toile.
 */
import {
  FIGURE_ANNEAU_AJOUTER_NOUVEAU_GROUPE_LABEL, FIGURE_ANNEAU_GROUPE_PLEIN_TEXT,
  FIGURE_TOILE_AJOUTER_DANS_GROUPE_LABEL,
} from '@/cahier/content'
import '../toile/toile.css'

withDefaults(defineProps<{
  nom: string
  groupeId: string
  actif?: boolean
  plein?: boolean
  actifNouveau?: boolean
}>(), {
  actif: false,
  plein: false,
  actifNouveau: false,
})

const emit = defineEmits<{
  cibler: []
  ciblerNouvelle: []
}>()
</script>

<template>
  <header class="territoire-groupe toile-entete" :data-groupe-territoire="groupeId">
    <span class="territoire-groupe__nom" data-groupe-nom>{{ nom }}</span>
    <template v-if="plein">
      <button
        type="button"
        class="toile-bouton"
        data-ajouter-nouveau-groupe-territoire
        :aria-pressed="actifNouveau === true"
        @click="emit('ciblerNouvelle')"
      >{{ FIGURE_ANNEAU_AJOUTER_NOUVEAU_GROUPE_LABEL }}</button>
      <span class="toile-aide" data-groupe-plein>{{ FIGURE_ANNEAU_GROUPE_PLEIN_TEXT }}</span>
    </template>
    <button
      v-else
      type="button"
      class="toile-bouton"
      data-ajouter-dans-groupe-territoire
      :aria-pressed="actif === true"
      @click="emit('cibler')"
    >{{ FIGURE_TOILE_AJOUTER_DANS_GROUPE_LABEL }}</button>
  </header>
</template>

<style scoped>
.territoire-groupe { gap: 6px 10px; padding: 4px 0 2px; border-bottom: 1px solid color-mix(in srgb, var(--cahier-default) 22%, transparent); }
.territoire-groupe__nom { font: 600 0.88rem/1.3 var(--font-body); min-width: 0; flex: 1 1 8rem; }
</style>
