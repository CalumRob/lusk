<script setup lang="ts">
/**
 * L'en-tête d'un groupe (créneau de Barres ou groupe d'Anneaux) dans l'onglet
 * Territoire(s) (#1581, #1592) : son nom seul, partagé par les deux marques.
 * Les actions de cible (« Ajouter dans le groupe », « Ajouter dans un nouveau
 * groupe ») appartiennent à la toile de l'onglet Toile, jamais ici.
 */
import '../toile/toile.css'

defineProps<{
  nom: string
  groupeId: string
}>()
</script>

<template>
  <header class="territoire-groupe toile-entete" :data-groupe-territoire="groupeId">
    <span class="territoire-groupe__nom" data-groupe-nom>{{ nom }}</span>
  </header>
</template>

<style scoped>
.territoire-groupe { gap: 6px 10px; padding: 4px 0 2px; border-bottom: 1px solid color-mix(in srgb, var(--cahier-default) 22%, transparent); }
.territoire-groupe__nom { font: 600 0.88rem/1.3 var(--font-body); min-width: 0; flex: 1 1 8rem; }
</style>
