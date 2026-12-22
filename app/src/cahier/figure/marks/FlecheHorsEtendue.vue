<script setup lang="ts">
/**
 * La flèche d'Étendue (#1612) : le repère dessiné au bord de l'axe quand des
 * valeurs tombent hors de l'étendue choisie par l'auteur. La pointe touche le
 * bord du tracé et regarde vers l'extérieur ; la pièce ne connaît ni les
 * valeurs ni le domaine — l'hôte place la pointe.
 */
import { computed } from 'vue'

const props = defineProps<{
  /** L'axe dont l'étendue est dépassée. */
  axe: 'x' | 'y'
  /** Le côté dépassé : au-delà du minimum ou du maximum de l'étendue. */
  cote: 'min' | 'max'
  /** La pointe de la flèche, au bord du tracé. */
  x: number
  y: number
  /** La direction regardée : vers l'extérieur du tracé. */
  direction: 'haut' | 'bas' | 'gauche' | 'droite'
}>()

const points = computed<string>(() => {
  const { x, y, direction } = props
  switch (direction) {
    case 'haut': return `${x},${y} ${x - 5},${y + 9} ${x + 5},${y + 9}`
    case 'bas': return `${x},${y} ${x - 5},${y - 9} ${x + 5},${y - 9}`
    case 'gauche': return `${x},${y} ${x + 9},${y - 5} ${x + 9},${y + 5}`
    case 'droite': return `${x},${y} ${x - 9},${y - 5} ${x - 9},${y + 5}`
  }
})
</script>

<template>
  <polygon
    class="cahier-etendue-fleche"
    :data-etendue-fleche="cote"
    :data-etendue-axe="axe"
    :points="points"
    aria-hidden="true"
  />
</template>

<style scoped>
.cahier-etendue-fleche { fill: var(--ink, var(--cahier-default)); pointer-events: none; }
</style>
