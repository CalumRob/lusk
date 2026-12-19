<script setup lang="ts">
/**
 * Un groupe de contrôles de l'en-tête d'une toile (#1581) : le libellé et ses
 * boutons dans un rôle `group` accessible — même structure pour l'orientation
 * et les tris des Barres, l'échelle et l'ordre des Anneaux.
 */
defineProps<{
  label: string
  /** Masquer le libellé visible (boutons-icônes) tout en gardant l'aria-label. */
  sansLibelle?: boolean
}>()
</script>

<template>
  <div class="toile-controles__groupe" role="group" :aria-label="label">
    <span v-if="!sansLibelle" class="toile-controles__niveau">{{ label }}</span>
    <div class="toile-controles__options"><slot /></div>
  </div>
</template>

<style scoped>
.toile-controles__groupe { display: inline-flex; flex-wrap: wrap; align-items: center; gap: 4px; min-width: 0; }
.toile-controles__niveau { font: var(--type-figure-label); color: var(--text-secondary); white-space: nowrap; }
.toile-controles__options { display: inline-flex; flex-wrap: wrap; gap: 4px; min-width: 0; }
</style>
