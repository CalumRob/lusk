<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { GROUPE_COMPARE_LABEL, groupeCompareAria } from '@/fiche/content/comparisonWording'
import { estRangExtreme } from '@/fiche/figureGrammaire'
import type {
  CahierFigureTooltipAnchor,
  CahierTooltipComparison,
  CahierTooltipRow,
} from '../cahierFigureGrammaire'

const props = withDefaults(
  defineProps<{
    title: string
    rows: readonly CahierTooltipRow[]
    subtitle?: string
    anchor?: CahierFigureTooltipAnchor
    popover?: boolean
    compact?: boolean
  }>(),
  {
    popover: false,
    compact: false,
  },
)

/**
 * Bornes garanties (#1369 r20) : en mode ancré, la boîte se mesure et se
 * recale dans son conteneur (marge 12 px) — jamais de débordement sur le
 * titre de la page ni d'écrasement contre un bord, quel que soit le point.
 */
const racine = ref<HTMLElement | null>(null)
const ajustement = ref({ x: 0, y: 0 })
let observateur: ResizeObserver | undefined

function recaler(): void {
  const el = racine.value
  const parent = el?.offsetParent as HTMLElement | null
  if (!el || !parent || !props.anchor) return
  const r = el.getBoundingClientRect()
  const p = parent.getBoundingClientRect()
  if (!r.width || !p.width) return
  const marge = 12
  let dx = ajustement.value.x
  let dy = ajustement.value.y
  if (r.width >= p.width - marge * 2) dx += (p.left + p.width / 2) - (r.left + r.width / 2)
  else if (r.left < p.left + marge) dx += p.left + marge - r.left
  else if (r.right > p.right - marge) dx -= r.right - (p.right - marge)
  if (r.height >= p.height - marge * 2) dy += p.top + marge - r.top
  else if (r.top < p.top + marge) dy += p.top + marge - r.top
  else if (r.bottom > p.bottom - marge) dy -= r.bottom - (p.bottom - marge)
  if (Math.abs(dx - ajustement.value.x) >= 1 || Math.abs(dy - ajustement.value.y) >= 1) {
    ajustement.value = { x: dx, y: dy }
  }
}

function planifierRecalage(): void {
  nextTick(() => requestAnimationFrame(recaler))
}

watch(() => [props.anchor?.x, props.anchor?.y, props.anchor?.above, props.title, props.subtitle, props.rows] as const, () => {
  ajustement.value = { x: 0, y: 0 }
  planifierRecalage()
})
onMounted(() => {
  if (typeof ResizeObserver !== 'undefined' && racine.value) {
    observateur = new ResizeObserver(() => recaler())
    observateur.observe(racine.value)
  }
  planifierRecalage()
})
onBeforeUnmount(() => observateur?.disconnect())

const styleAncre = computed(() => {
  if (!props.anchor) return undefined
  return {
    '--cahier-figure-tooltip-anchor-x': props.anchor.x,
    '--cahier-figure-tooltip-anchor-y': props.anchor.y ?? '8px',
    transform: `translate(calc(-50% + ${ajustement.value.x}px), calc(${props.anchor.above ? '-100%' : '0%'} + ${ajustement.value.y}px))`,
  } as Record<string, string>
})

function comparisonAria(comparison: CahierTooltipComparison): string {
  return comparison.ariaLabel ?? groupeCompareAria(comparison.value, comparison.rankAria ?? comparison.rank)
}

/** Le glyphe d'une rangée : fond de la marque, anneau optionally (point focal). */
function markerStyle(row: CahierTooltipRow): Record<string, string> | undefined {
  if (!row.markerColor && !row.markerRing) return undefined
  return {
    ...(row.markerColor ? { background: row.markerColor } : {}),
    ...(row.markerRing ? { border: `2px solid ${row.markerRing}`, boxSizing: 'border-box' } : {}),
  }
}

function rowAriaLabel(row: CahierTooltipRow): string {
  const focal = row.ariaLabel ?? `${row.label} : ${row.value}`
  return row.comparison ? `${focal}. ${comparisonAria(row.comparison)}` : focal
}

/** The same extreme rule as the page rank, fed by the producer's structured ordinal. */
function rankExtreme(comparison: CahierTooltipComparison): boolean {
  return estRangExtreme(comparison.rankEvidence)
}
</script>

<template>
  <div
    ref="racine"
    class="cahier-figure-tooltip"
    :class="{
      'cahier-figure-tooltip--popover': popover,
      'cahier-figure-tooltip--compact': compact,
    }"
    :style="styleAncre"
    role="tooltip"
  >
    <strong>{{ title }}</strong>
    <small v-if="subtitle" class="cahier-figure-tooltip-subtitle">{{ subtitle }}</small>
    <dl v-if="rows.length">
      <div
        v-for="row in rows"
        :key="`${row.label}-${row.value}`"
        class="cahier-figure-tooltip-row"
        :class="`cahier-figure-tooltip-row--${row.tone ?? 'neutral'}`"
        role="group"
        :aria-label="rowAriaLabel(row)"
      >
        <dt>
          <component
            :is="row.icon"
            v-if="row.icon"
            class="cahier-figure-tooltip-icon"
            :class="`cahier-figure-tooltip-icon--${row.tone ?? 'neutral'}`"
            :style="row.markerColor ? { color: row.markerColor } : undefined"
            :size="16"
            :stroke-width="1.8"
            aria-hidden="true"
          />
          <i
            v-else
            class="cahier-figure-tooltip-marker"
            :class="row.marker ? `cahier-figure-tooltip-marker--${row.marker}` : undefined"
            :style="markerStyle(row)"
            aria-hidden="true"
          />
          <span class="cahier-figure-tooltip-label">{{ row.label }}</span>
        </dt>
        <dd>{{ row.value }}</dd>
        <dd v-if="row.comparison" class="cahier-figure-tooltip-row-comparison">
          <span class="cahier-figure-tooltip-comparison-label">{{ GROUPE_COMPARE_LABEL }}</span>
          <span class="cahier-figure-tooltip-comparison-value">{{ row.comparison.value }}</span>
          <small v-if="row.comparison.rank" class="cahier-figure-tooltip-comparison-rank cahier-rank-ink" :class="{ 'is-extreme': rankExtreme(row.comparison) }">{{ row.comparison.rank }}</small>
        </dd>
      </div>
    </dl>
    <div v-if="$slots.actions" class="cahier-figure-tooltip-actions">
      <slot name="actions" />
    </div>
  </div>
</template>

<style>
@import "./cahierFigure.css";
</style>
