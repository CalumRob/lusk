<script setup lang="ts">
/**
 * La note de cible d'une toile (#1581) : dit où entrera le prochain indicateur
 * choisi (nouveau groupe, anneau empilé, groupe). Partagée par Barres et Anneaux.
 */
import './toile.css'

defineProps<{
  texte: string
}>()
</script>

<template>
  <p class="toile-aide" data-note-cible aria-live="polite">{{ texte }}</p>
</template>
