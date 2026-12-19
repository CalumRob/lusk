<script setup lang="ts">
/**
 * Le bouton bascule des toiles (#1581) : même apparence et même état pressé
 * (`aria-pressed`) pour l'orientation, les tris, l'échelle et les options.
 */
import './toile.css'

defineProps<{
  presse?: boolean
}>()
</script>

<template>
  <button type="button" class="toile-bouton toile-bouton--entete" :aria-pressed="presse === true">
    <slot />
  </button>
</template>
