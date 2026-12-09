<script setup lang="ts">
/**
 * The ONE bar-plot drawing (#1369): the frame, the SVG with its grid and axis,
 * the HTML axis labels and an overlay slot, shared by the AEDAR grouped bars,
 * the Mobilité compared bars and the Atelier's Barres. The marks (rectangles)
 * and the category hitboxes stay with their owner, in the `marks` and `overlay`
 * slots: what a bar means (a decile, a stacked segment, a published reference)
 * is each figure's own reading, never this drawing's.
 *
 * `block` is the owner's class prefix: the owner's selectors (`__svg`,
 * `__plot`, `__grid`, `__axis`) keep matching the elements drawn here.
 */
import { computed, ref } from 'vue'

import type { CahierFigureAxisTick, CahierFigureGeometry } from '@/fiche/cahierFigureGrammaire'
import { CAHIER_FIGURE_STROKE, cahierFigureStrokeVars } from './cahierFigureNativeGeometry'
import CahierFigureAxisLabels from './CahierFigureAxisLabels.vue'
import CahierFigureFrame from './CahierFigureFrame.vue'

const props = withDefaults(defineProps<{
  block: string
  geometry: CahierFigureGeometry
  xTicks: readonly CahierFigureAxisTick[]
  yTicks: readonly CahierFigureAxisTick[]
  /** Where the horizontal axis line and the value gridlines are drawn. */
  xTitle?: string
  yTitle?: string
  /** The accessible name of the drawing. */
  plotLabel: string
  xLabelOffset?: number
  /** Gridlines run across (horizontal bars have vertical gridlines). */
  gridDirection?: 'horizontal' | 'vertical'
}>(), {
  xTitle: undefined,
  yTitle: undefined,
  xLabelOffset: undefined,
  gridDirection: 'horizontal',
})

const plotElement = ref<HTMLElement | null>(null)
/** Same stroke owner as the ramp/curve; the SVG binds it locally (#1024). */
const strokeStyle = cahierFigureStrokeVars(CAHIER_FIGURE_STROKE)
const plotBottom = computed(() => props.geometry.height - props.geometry.margin.bottom)
const plotLeft = computed(() => props.geometry.margin.left)
const plotTop = computed(() => props.geometry.margin.top)
const plotRight = computed(() => props.geometry.width - props.geometry.margin.right)

defineExpose({ plotElement })
</script>

<template>
  <CahierFigureFrame
    size="compact"
    :geometry="geometry"
    :x-title="xTitle"
    :y-title="yTitle"
  >
    <template #plot>
      <div ref="plotElement" class="cahier-bar-plot" :class="[`${block}__plot`, 'cahier-figure-plot']">
        <svg
          class="cahier-bar-plot__svg"
          :class="`${block}__svg`"
          :style="strokeStyle"
          :viewBox="`0 0 ${geometry.width} ${geometry.height}`"
          preserveAspectRatio="xMidYMid meet"
          role="img"
          :aria-label="plotLabel"
        >
          <g class="cahier-bar-plot__grid" :class="`${block}__grid`" aria-hidden="true">
            <template v-if="gridDirection === 'horizontal'">
              <line v-for="tick in yTicks" :key="`y-${tick.key}`" :x1="plotLeft" :x2="plotRight" :y1="tick.position" :y2="tick.position" />
              <line class="cahier-bar-plot__axis" :class="`${block}__axis`" :x1="plotLeft" :x2="plotRight" :y1="plotBottom" :y2="plotBottom" />
            </template>
            <template v-else>
              <line v-for="tick in xTicks" :key="`x-${tick.key}`" :x1="tick.position" :x2="tick.position" :y1="plotTop" :y2="plotBottom" />
              <line class="cahier-bar-plot__axis" :class="`${block}__axis`" :x1="plotLeft" :x2="plotLeft" :y1="plotTop" :y2="plotBottom" />
            </template>
          </g>
          <slot name="marks" />
        </svg>
        <CahierFigureAxisLabels :geometry="geometry" :x-ticks="xTicks" :y-ticks="yTicks" :x-label-offset="xLabelOffset" />
        <slot name="overlay" />
      </div>
    </template>
  </CahierFigureFrame>
</template>

<style scoped>
.cahier-bar-plot { position: relative; width: 100%; }
.cahier-bar-plot__svg { display: block; width: 100%; height: auto; overflow: visible; }
.cahier-bar-plot__grid line { stroke: color-mix(in srgb, var(--cahier-theme) 17%, transparent); stroke-width: var(--cahier-figure-stroke-grid-width); }
.cahier-bar-plot__grid .cahier-bar-plot__axis { stroke: var(--cahier-theme-strong); stroke-width: var(--cahier-figure-stroke-axis-width); }
</style>
