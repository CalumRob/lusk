<script setup lang="ts">
/**
 * La note de cible d'une toile (#1581) : dit où entrera le prochain indicateur
 * choisi (nouveau groupe, anneau empilé, groupe). Partagée par Barres et Anneaux.
 */
defineProps<{
  texte: string
}>()
</script>

<template>
  <p class="toile-note-cible" aria-live="polite">{{ texte }}</p>
</template>

<style scoped>
.toile-note-cible { margin: 0; color: var(--text-secondary); font: var(--type-figure-legend); }
</style>
