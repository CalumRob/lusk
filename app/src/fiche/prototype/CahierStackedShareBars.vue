<script setup lang="ts">
/**
 * Shared Cahier 100 % stacked bars. Domain-neutral: rows, segment labels,
 * colours and units are owned by the caller. Hover/focus inspection is never
 * pinned — the tooltip follows the pointer and disappears with the row.
 */
import { computed, ref } from 'vue'
import type { FigureLegendEntry, CahierTooltipRow } from '@/fiche/cahierFigureGrammaire'
import CahierFigureFrame from './CahierFigureFrame.vue'
import CahierFigureLegend from './CahierFigureLegend.vue'
import CahierFigureTooltip from './CahierFigureTooltip.vue'

export interface CahierStackedShareSegment {
  key: string
  label: string
  value: number
  color: string
}
export interface CahierStackedShareRow {
  key: string
  label: string
  total: number
  segments: readonly CahierStackedShareSegment[]
}

const props = withDefaults(defineProps<{
  title?: string
  rows: readonly CahierStackedShareRow[]
  legendLabel?: string
  valueUnit?: string
  size?: 'compact' | 'standard'
}>(), { legendLabel: '', valueUnit: '', size: 'standard' })

const geometry = { width: 480, height: 230, margin: { top: 8, right: 8, bottom: 8, left: 8 } }
const integerFormat = new Intl.NumberFormat('fr-FR')
const shareFormat = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 })
const tipId = `cahier-stacked-tip-${Math.random().toString(36).slice(2)}`

type Active = { rowKey: string; segmentKey: string } | null
const active = ref<Active>(null)
const activeReading = computed(() => {
  const current = active.value
  if (!current) return null
  const row = props.rows.find((candidate) => candidate.key === current.rowKey)
  const segment = row?.segments.find((candidate) => candidate.key === current.segmentKey)
  if (!row || !segment) return null
  return { row, segment, share: row.total > 0 ? 100 * segment.value / row.total : 0 }
})
const tooltipRows = computed<readonly CahierTooltipRow[]>(() => activeReading.value ? [
  {
    label: activeReading.value.segment.label,
    value: `${integerFormat.format(activeReading.value.segment.value)}${props.valueUnit ? ` ${props.valueUnit}` : ''}`,
    tone: 'neutral',
    marker: 'dot',
    markerColor: activeReading.value.segment.color,
  },
  { label: 'Part du parc', value: `${shareFormat.format(activeReading.value.share)} %`, tone: 'neutral' },
] : [])

const allSegments = computed(() => {
  const seen = new Map<string, CahierStackedShareSegment>()
  for (const row of props.rows) for (const segment of row.segments) seen.set(segment.key, segment)
  return seen
})
const entries = computed<FigureLegendEntry[]>(() =>
  [...allSegments.value.values()].map((segment) => ({ key: segment.key, label: segment.label, marker: 'square' as const })))
const markColors = computed<Readonly<Record<string, string>>>(() =>
  Object.fromEntries([...allSegments.value].map(([key, segment]) => [key, segment.color])))

function select(rowKey: string, segmentKey: string): void { active.value = { rowKey, segmentKey } }
function clear(rowKey: string): void {
  if (active.value?.rowKey === rowKey) active.value = null
}
function ariaFor(row: CahierStackedShareRow, segment: CahierStackedShareSegment): string {
  const share = row.total > 0 ? 100 * segment.value / row.total : 0
  return `${row.label} · ${segment.label} : ${integerFormat.format(segment.value)}${props.valueUnit ? ` ${props.valueUnit}` : ''}, ${shareFormat.format(share)} pour cent`
}
</script>

<template>
  <figure class="cahier-stacked-share-bars">
    <figcaption v-if="title" class="cahier-figure-title">{{ title }}</figcaption>
    <CahierFigureFrame :geometry="geometry" :size="size">
      <div class="cahier-stacked-share-bars__rows">
        <div v-for="row in rows" :key="row.key" class="cahier-stacked-share-bars__row">
          <p class="type-figure-label cahier-stacked-share-bars__label">{{ row.label }}</p>
          <div class="cahier-stacked-share-bars__track"
            role="group" :aria-label="`Répartition du parc — ${row.label}`"
            @mouseleave="clear(row.key)" @focusout="clear(row.key)">
            <span
              v-for="segment in row.segments.filter((part) => part.value > 0)"
              :key="`${row.key}-${segment.key}`"
              class="cahier-stacked-share-bars__segment"
              :style="{ width: `${row.total > 0 ? 100 * segment.value / row.total : 0}%`, background: segment.color }"
              role="img" :aria-label="ariaFor(row, segment)" tabindex="0"
              :aria-describedby="active?.rowKey === row.key && active?.segmentKey === segment.key ? tipId : undefined"
              @mouseenter="select(row.key, segment.key)"
              @focus="select(row.key, segment.key)"
            />
          </div>
        </div>
      </div>
      <CahierFigureTooltip v-if="activeReading" :id="tipId" :title="`${activeReading.row.label} · ${activeReading.segment.label}`"
        class="cahier-figure-tooltip--chart cahier-stacked-share-bars__tooltip"
        :rows="tooltipRows" :anchor="{ x: '50%', y: '8px' }"
        :style="{ pointerEvents: 'none' }" />
      <CahierFigureLegend v-if="entries.length" :entries="entries" :mark-colors="markColors" :label="legendLabel || 'Produits'" />
    </CahierFigureFrame>
  </figure>
</template>

<style scoped>
.cahier-stacked-share-bars { margin: 0; min-width: 0; }
.cahier-stacked-share-bars__rows { display: grid; gap: var(--space-5); }
.cahier-stacked-share-bars__row { min-width: 0; }
.cahier-stacked-share-bars__label { margin: 0 0 var(--space-2); color: var(--cahier-default); text-transform: uppercase; }
.cahier-stacked-share-bars__track { display: flex; width: 100%; height: 1.75rem; overflow: hidden; }
.cahier-stacked-share-bars__segment { display: block; min-width: 0; height: 100%; border-right: 1px solid var(--paper, var(--editorial-paper)); cursor: help; }
.cahier-stacked-share-bars__segment:last-child { border-right: 0; }
.cahier-stacked-share-bars__segment:hover,
.cahier-stacked-share-bars__segment:focus-visible { outline: var(--focus-ring); outline-offset: -3px; }
.cahier-stacked-share-bars__tooltip { width: min(260px, calc(100% + 80px)); pointer-events: none; }
</style>
