<script setup lang="ts">
import './cahierEvidenceSource.css'
import { computed } from 'vue'
import { formatTimeRampNumber } from './cahierFigureReadings'

const props = defineProps<{
  title: string
  minimum?: number
  maximum?: number
  colors: readonly string[]
  ticks?: readonly number[]
  tickLabels?: readonly string[]
  /** Optional 0–1 position of each tick along the ramp; evenly spread when absent. */
  tickPositions?: readonly number[]
  note: string
  ariaLabel?: string
}>()

// The shared formatter emits the normal space that survives DOM-to-PDF glyph
// painting; no local Intl reimplementation.
const labels = computed(() => props.tickLabels ?? props.ticks?.map(formatTimeRampNumber) ?? [])
const accessibleLabel = computed(() => props.ariaLabel ?? [
  props.title.replace(/\*$/, ''),
  props.minimum === undefined || props.maximum === undefined
    ? null
    : `Échelle de ${props.minimum} à ${props.maximum} types d’équipements accessibles`,
  props.note.replace(/^\*\s*/, ''),
].filter(Boolean).join('. '))
</script>

<template>
  <div
    class="cahier-figure-legend cahier-map-legend"
    role="group"
    :aria-label="accessibleLabel"
  >
    <p class="cahier-map-legend__title type-figure-label">{{ props.title }}</p>
    <div class="cahier-map-legend__ramp" aria-hidden="true">
      <span
        v-for="(color, index) in props.colors"
        :key="color"
        class="cahier-map-legend__swatch"
        :class="{ 'cahier-map-legend__swatch--first': index === 0, 'cahier-map-legend__swatch--last': index === props.colors.length - 1 }"
        :style="{ backgroundColor: color }"
      />
    </div>
    <div class="cahier-map-legend__ticks" :class="{ 'cahier-map-legend__ticks--placed': Boolean(props.tickPositions) }" aria-hidden="true">
      <span
        v-for="(label, index) in labels"
        :key="`${index}-${label}`"
        class="cahier-map-legend__tick"
        :class="props.tickPositions ? { 'cahier-map-legend__tick--first': index === 0, 'cahier-map-legend__tick--last': index === labels.length - 1 } : undefined"
        :style="props.tickPositions ? { left: `${(props.tickPositions[index] ?? 0) * 100}%` } : undefined"
      >{{ label }}</span>
    </div>
    <p class="cahier-map-legend__note cahier-evidence-source">{{ props.note }}</p>
  </div>
</template>

<style scoped>
/* One measured band: the wrap, ramp, ticks and note keep their own line boxes
   instead of being pressed against the plate edge when the figure is narrow. */
.cahier-map-legend { display: grid; gap: 6px; width: 100%; margin: 0; }
.cahier-map-legend__title { margin: 0; text-align: center; line-height: 1.35; }
.cahier-map-legend__ramp { display: flex; height: 8px; overflow: hidden; border-radius: 4px; }
.cahier-map-legend__swatch { flex: 1 1 0; }
.cahier-map-legend__swatch--first { border-radius: 4px 0 0 4px; }
.cahier-map-legend__swatch--last { border-radius: 0 4px 4px 0; }
.cahier-map-legend__ticks { display: flex; justify-content: space-between; font-variant-numeric: tabular-nums; }
.cahier-map-legend__ticks--placed { position: relative; display: block; height: 1.4em; }
.cahier-map-legend__ticks--placed .cahier-map-legend__tick { position: absolute; top: 0; transform: translateX(-50%); white-space: nowrap; }
.cahier-map-legend__ticks--placed .cahier-map-legend__tick--first { transform: none; }
.cahier-map-legend__ticks--placed .cahier-map-legend__tick--last { transform: translateX(-100%); }
.cahier-map-legend__note { text-align: center; }
</style>
