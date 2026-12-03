<script setup lang="ts">
import { computed, ref } from 'vue'

import { cahierFigureStyle, CAHIER_FIGURE_GEOMETRY } from '../cahierFigureGrammaire'
import type { CahierFigureGeometry } from '../cahierFigureGrammaire'

const props = defineProps<{
  xTitle?: string
  yTitle?: string
  /** Explicit wrapped lines for a rotated title; measured by the caller. */
  yTitleLines?: readonly string[]
  /** Longest wrapped line, in px. */
  yTitleWidth?: number
  /** Wrapped block thickness, in px. */
  yTitleThickness?: number
  size?: 'compact' | 'standard' | 'wide'
  geometry?: CahierFigureGeometry
}>()

const rootElement = ref<HTMLElement | null>(null)
const frameStyle = computed(() => ({
  ...cahierFigureStyle(props.geometry ?? CAHIER_FIGURE_GEOMETRY),
  ...(props.yTitleThickness ? {
    '--cahier-figure-axis-title-y-center': `${8 + props.yTitleThickness / 2}px`,
  } : {}),
}))

defineExpose({ rootElement })
</script>

<template>
  <div
    ref="rootElement"
    class="cahier-figure-frame"
    :class="props.size ? `cahier-figure-frame--${props.size}` : 'cahier-figure-frame--standard'"
    :style="frameStyle"
  >
    <div v-if="$slots.plot" class="cahier-figure-frame__plot">
      <slot name="plot" />
      <slot v-if="$slots['x-title']" name="x-title" />
      <span v-else-if="props.xTitle" class="cahier-figure-axis-title cahier-figure-axis-title--x type-figure-label">
        {{ props.xTitle }}
      </span>
      <slot
        v-if="$slots['y-title']"
        name="y-title"
        :lines="props.yTitleLines ?? []"
        :title-width="props.yTitleWidth"
        :thickness="props.yTitleThickness"
      />
      <span v-else-if="props.yTitle" class="cahier-figure-axis-title cahier-figure-axis-title--y type-figure-label"
        :data-line-count="props.yTitleLines?.length"
        :data-title-width="props.yTitleWidth">
        <template v-if="props.yTitleLines?.length">
          <span
            v-for="(line, index) in props.yTitleLines"
            :key="index"
            class="cahier-figure-axis-title__line"
          >{{ line }}</span>
        </template>
        <template v-else>{{ props.yTitle }}</template>
      </span>
    </div>
    <slot />
  </div>
</template>

<style>
@import "./cahierFigure.css";
</style>
