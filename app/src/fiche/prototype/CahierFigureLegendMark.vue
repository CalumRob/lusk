<script setup lang="ts">
import { CircleSlash2 } from 'lucide-vue-next'
import type { Component } from 'vue'

import type { FigureLegendEntry } from '../cahierFigureGrammaire'

const props = defineProps<{
  entry: FigureLegendEntry
  icons?: Readonly<Record<string, Component>>
  markColor?: string
}>()

function iconFor(): Component | null {
  return props.entry.iconKey ? props.icons?.[props.entry.iconKey] ?? null : null
}

function markStyle(): Record<string, string> | undefined {
  if (!props.markColor && !props.entry.markBackground) return undefined
  return {
    ...(props.markColor ? { color: props.markColor } : {}),
    ...(props.entry.markBackground ? { backgroundImage: props.entry.markBackground } : {}),
  }
}
</script>

<template>
  <CircleSlash2
    v-if="entry.marker === 'slash'"
    class="cahier-figure-legend-icon cahier-figure-legend-mark--slash"
    :style="markStyle()"
    :size="16"
    :stroke-width="2.1"
    aria-hidden="true"
  />
  <component
    :is="iconFor()"
    v-else-if="entry.marker === 'icon' && iconFor()"
    class="cahier-figure-legend-icon"
    :class="`cahier-figure-legend-mark--${entry.tone ?? 'neutral'}`"
    :style="markStyle()"
    :size="16"
    :stroke-width="2.5"
    aria-hidden="true"
  />
  <!-- Patterned mark: a mini rect filled with the chart's own SVG pattern (one hatch definition). -->
  <svg
    v-else-if="entry.markPatternId"
    class="cahier-figure-legend-mark cahier-figure-legend-mark--pattern"
    width="8"
    height="8"
    aria-hidden="true"
  >
    <rect width="8" height="8" rx="4" :fill="`url(#${entry.markPatternId})`" />
  </svg>
  <i
    v-else
    class="cahier-figure-legend-mark"
    :class="[
      `cahier-figure-legend-mark--${entry.marker}`,
      `cahier-figure-legend-mark--${entry.tone ?? 'neutral'}`,
      { 'cahier-figure-legend-mark--composite': Boolean(entry.markBackground) },
    ]"
    :style="markStyle()"
    aria-hidden="true"
  />
</template>

<style>
@import "./cahierFigure.css";
</style>
