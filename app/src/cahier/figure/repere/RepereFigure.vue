<script setup lang="ts">
/**
 * Le dessin partagé d'un repère de Figure (#1369) : une ligne en pointillés
 * sur l'axe des valeurs et son libellé, toujours DANS le tracé. L'hôte donne
 * les coordonnées du tracé ; cette pièce ne connaît ni les barres ni le nuage.
 *
 * `axis` est l'axe des VALEURS : `y` dessine une ligne horizontale (Colonnes),
 * `x` une ligne verticale (Lignes) — de quoi brancher un repère x ou y (#1088).
 */
import { computed } from 'vue'

import type { FigureRepereAxis } from './types'

const props = defineProps<{
  axis: FigureRepereAxis
  /** La position du repère le long de son axe, en coordonnées du tracé. */
  at: number
  label: string
  /** Les bornes du tracé, en coordonnées du tracé. */
  plot: { left: number; top: number; right: number; bottom: number }
}>()

const horizontale = computed(() => props.axis === 'y')
const ligne = computed(() => (
  horizontale.value
    ? { x1: props.plot.left, x2: props.plot.right, y1: props.at, y2: props.at }
    : { x1: props.at, x2: props.at, y1: props.plot.top, y2: props.plot.bottom }
))
/** Le libellé reste dans le tracé : à droite de la ligne horizontale, à côté de la verticale. */
const texte = computed(() => {
  if (horizontale.value) {
    const presDuHaut = props.at - 4 < props.plot.top + 10
    return {
      x: props.plot.right - 2,
      y: presDuHaut ? props.at + 13 : props.at - 4,
      anchor: 'end' as const,
    }
  }
  const milieu = (props.plot.left + props.plot.right) / 2
  return {
    x: Math.min(props.at + 4, props.plot.right - 4),
    y: props.plot.top + 10,
    anchor: props.at > milieu ? ('end' as const) : ('start' as const),
  }
})
</script>

<template>
  <g class="cahier-repere" data-repere aria-hidden="true">
    <line v-bind="ligne" />
    <text :x="texte.x" :y="texte.y" :text-anchor="texte.anchor">{{ label }}</text>
  </g>
</template>

<style scoped>
.cahier-repere line { stroke: var(--ink, var(--cahier-default)); stroke-width: 1.8; stroke-dasharray: 7 5; opacity: 0.85; }
.cahier-repere text { fill: var(--ink, var(--cahier-default)); stroke: var(--paper, #fff); stroke-width: 3px; paint-order: stroke; font: var(--type-figure-label); font-size: var(--type-figure-tick-size); }
</style>
