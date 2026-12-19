<script setup lang="ts">
/**
 * Un groupe de contrôles de l'en-tête d'une toile (#1581) : le libellé et ses
 * boutons dans un rôle `group` accessible — même structure pour l'orientation
 * et les tris des Barres, l'échelle et l'ordre des Anneaux.
 */
import './toile.css'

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
