<script setup lang="ts">
/**
 * Le bouton bascule des toiles (#1581) : même apparence et même état pressé
 * (`aria-pressed`) pour l'orientation, les tris, l'échelle et les options.
 */
defineProps<{
  presse?: boolean
}>()
</script>

<template>
  <button type="button" class="toile-bouton" :aria-pressed="presse === true">
    <slot />
  </button>
</template>

<style scoped>
.toile-bouton { min-height: 1.9rem; padding: 0.15rem 0.6rem; border: 1px solid color-mix(in srgb, var(--cahier-default) 30%, transparent); background: transparent; color: inherit; font: 500 0.85rem/1.3 var(--font-body); cursor: pointer; }
.toile-bouton[aria-pressed="true"] { background: var(--ink); color: var(--paper); border-color: var(--ink); }
.toile-bouton:disabled { opacity: 0.45; cursor: not-allowed; }
</style>
