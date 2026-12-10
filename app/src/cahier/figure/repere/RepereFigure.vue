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
  /** Le libellé écrit par l'auteur ; absent ou blanc = la ligne seule. */
  label?: string
  /** Les bornes du tracé, en coordonnées du tracé. */
  plot: { left: number; top: number; right: number; bottom: number }
}>()

const horizontale = computed(() => props.axis === 'y')
/** Hors domaine : la ligne se plaque au bord du tracé, libellé toujours dedans. */
const atPlaque = computed(() => horizontale.value
  ? Math.min(props.plot.bottom, Math.max(props.plot.top, props.at))
  : Math.min(props.plot.right, Math.max(props.plot.left, props.at)))
const ligne = computed(() => (
  horizontale.value
    ? { x1: props.plot.left, x2: props.plot.right, y1: atPlaque.value, y2: atPlaque.value }
    : { x1: atPlaque.value, x2: atPlaque.value, y1: props.plot.top, y2: props.plot.bottom }
))
/** Le libellé reste dans le tracé : à droite de la ligne horizontale, à côté de la verticale. */
const texte = computed(() => {
  if (horizontale.value) {
    const presDuHaut = atPlaque.value - 4 < props.plot.top + 10
    return {
      x: props.plot.right - 2,
      y: presDuHaut ? atPlaque.value + 13 : atPlaque.value - 4,
      anchor: 'end' as const,
    }
  }
  const milieu = (props.plot.left + props.plot.right) / 2
  return {
    x: Math.min(atPlaque.value + 4, props.plot.right - 4),
    y: props.plot.top + 10,
    anchor: atPlaque.value > milieu ? ('end' as const) : ('start' as const),
  }
})
</script>

<template>
  <g class="cahier-repere" data-repere aria-hidden="true">
    <line v-bind="ligne" />
    <text v-if="label?.trim()" :x="texte.x" :y="texte.y" :text-anchor="texte.anchor">{{ label.trim() }}</text>
  </g>
</template>

<style scoped>
.cahier-repere line { stroke: var(--ink, var(--cahier-default)); stroke-width: 1.8; stroke-dasharray: 7 5; opacity: 0.85; }
.cahier-repere text { fill: var(--ink, var(--cahier-default)); stroke: var(--paper, #fff); stroke-width: 3px; paint-order: stroke; font: var(--type-figure-label); font-size: var(--type-figure-tick-size); }
</style>
