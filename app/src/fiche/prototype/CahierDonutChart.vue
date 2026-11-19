<script setup lang="ts">
/**
 * Shared Cahier donut with concentric rings (inner ring first). Domain-neutral: the caller
 * owns the rings, segment colours, legends and tooltip content.
 *
 * Hover is decided geometrically on one transparent overlay: the painted arcs take no
 * pointer events and never change size or stroke on hover, so the hit area cannot flicker.
 * The last hovered product stays shown while the pointer crosses a gap between rings, and
 * the tooltip follows the pointer (never pinned), with pointer-events none.
 */
import { computed, ref, useId } from 'vue'
import type { CahierFigureTooltipAnchor, FigureLegendEntry } from '@/fiche/cahierFigureGrammaire'
import { cahierChartTooltipXShare } from '@/fiche/cahierFigureGrammaire'
import CahierFigureLegend from './CahierFigureLegend.vue'
import CahierFigureTooltip from './CahierFigureTooltip.vue'
import { CAHIER_DONUT_DIM_OPACITY } from './cahierDonut'
import type { CahierDonutReading, CahierDonutRing } from './cahierDonut'

const props = defineProps<{
  title: string
  /** Inner ring first. A second ring is drawn outside the first. */
  rings: readonly CahierDonutRing[]
  /** The tooltip content of a product (both rings show the same product). */
  describe: (segmentKey: string) => CahierDonutReading | null
  legendLabel: string
  ringLegendLabel: string
  /**
   * Maximum rendered diameter, as a CSS length. Opt-in: the primitive's shared
   * default stays 19rem, so a caller can shrink its donut without a scoped override.
   */
  size?: string
}>()

/** Instance-unique id prefix: two donuts with the same title must not collide on one page. */
const instanceId = useId()

const VIEW = 260
const CENTER = 130
/**
 * Ring bands in viewBox units, inner first. Both bands are deliberately thin and the gap
 * between them wider than the old 40 / 34 bands with a 6-unit gap, so the two rings read as
 * distinct concentric tracks instead of one heavy disc. The outer edge stays at 124, so the
 * overlay hit circle, viewBox and hit geometry do not move.
 */
const BANDS: readonly (readonly [number, number])[] = [[58, 88], [98, 124]]
const TAU = 2 * Math.PI
const INK = 'var(--ink, var(--editorial-ink))'

interface Arc {
  ringKey: string
  ring: number
  dimmed: boolean
  key: string
  label: string
  color: string
  start: number
  end: number
  d: string
  mid: { x: number; y: number }
  share: number
}

/** Annular sector from angle a0 to a1 (radians, clockwise from 12 o'clock). */
function sectorPath(r0: number, r1: number, a0: number, a1: number): string {
  const sweep = Math.min(a1 - a0, TAU - 1e-4)
  const large = sweep > Math.PI ? 1 : 0
  const at = (r: number, a: number) => `${(CENTER + r * Math.sin(a)).toFixed(2)},${(CENTER - r * Math.cos(a)).toFixed(2)}`
  return `M${at(r1, a0)} A${r1},${r1} 0 ${large} 1 ${at(r1, a0 + sweep)} L${at(r0, a0 + sweep)} A${r0},${r0} 0 ${large} 0 ${at(r0, a0)} Z`
}

const percent = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 })

const arcs = computed<Arc[]>(() => props.rings.slice(0, BANDS.length).flatMap((ring, ringIndex) => {
  const total = ring.segments.reduce((sum, segment) => sum + Math.max(0, segment.value), 0)
  if (total <= 0) return []
  const [r0, r1] = BANDS[ringIndex]!
  let cursor = 0
  return ring.segments.filter((segment) => segment.value > 0).map((segment) => {
    const start = cursor / total
    cursor += segment.value
    const end = cursor / total
    const mid = (start + end) / 2 * TAU
    const rMid = (r0 + r1) / 2
    return {
      ringKey: ring.key,
      ring: ringIndex,
      dimmed: ring.dimmed === true,
      key: segment.key,
      label: segment.label,
      color: segment.color,
      start,
      end,
      d: sectorPath(r0, r1, start * TAU, end * TAU),
      mid: { x: CENTER + rMid * Math.sin(mid), y: CENTER - rMid * Math.cos(mid) },
      share: 100 * segment.value / total,
    }
  })
}))

/**
 * The shown product, shared by both rings: hovering or focusing a segment of either ring
 * emphasises that product's segment in both rings. It stays while the pointer is in a gap,
 * and clears only when it leaves.
 */
const active = ref<string | null>(null)
const anchor = ref<CahierFigureTooltipAnchor | undefined>(undefined)
const plotElement = ref<HTMLElement | null>(null)
const reading = computed(() => active.value === null ? null : props.describe(active.value))

function isEmphasised(arc: Arc): boolean {
  return active.value === arc.key
}

/**
 * The one opacity rule. Emphasised (the hovered product, in either ring) is full colour.
 * De-emphasised (any other segment while a product is shown) and the comparison ring at rest
 * both take CAHIER_DONUT_DIM_OPACITY, so the resting comparison ring matches a de-emphasised focal.
 */
function opacityOf(arc: Arc): number {
  if (isEmphasised(arc)) return 1
  return active.value !== null || arc.dimmed ? CAHIER_DONUT_DIM_OPACITY : 1
}

function arcAt(x: number, y: number): Arc | null {
  const dx = x - CENTER
  const dy = y - CENTER
  const r = Math.hypot(dx, dy)
  const band = BANDS.findIndex(([r0, r1]) => r >= r0 && r <= r1)
  if (band < 0) return null
  let angle = Math.atan2(dx, -dy)
  if (angle < 0) angle += TAU
  const fraction = angle / TAU
  return arcs.value.find((arc) => arc.ring === band && fraction >= arc.start && fraction < arc.end) ?? null
}

function svgPoint(event: PointerEvent): { x: number; y: number } {
  const box = (event.currentTarget as SVGElement).getBoundingClientRect()
  return { x: (event.clientX - box.left) * VIEW / box.width, y: (event.clientY - box.top) * VIEW / box.height }
}

/** The tooltip anchor in plot fractions: the pointer, clamped inside the plot. */
function anchorFromFractions(fx: number, fy: number): CahierFigureTooltipAnchor {
  const box = plotElement.value?.getBoundingClientRect()
  const rendered = box?.width ?? 0
  return {
    x: `${cahierChartTooltipXShare(fx, rendered, window.innerWidth) * 100}%`,
    y: `${Math.max(0.14, Math.min(0.84, fy)) * 100}%`,
  }
}

function onPointerMove(event: PointerEvent): void {
  const point = svgPoint(event)
  const arc = arcAt(point.x, point.y)
  if (arc) {
    if (active.value !== arc.key) active.value = arc.key
    const box = plotElement.value?.getBoundingClientRect()
    if (box && box.width > 0 && box.height > 0) {
      anchor.value = anchorFromFractions((event.clientX - box.left) / box.width, (event.clientY - box.top) / box.height)
    }
  }
}
function onPointerLeave(): void {
  active.value = null
  anchor.value = undefined
}

function focusArc(arc: Arc): void {
  active.value = arc.key
  anchor.value = anchorFromFractions(arc.mid.x / VIEW, arc.mid.y / VIEW)
}
function blurArc(): void {
  active.value = null
  anchor.value = undefined
}
function stepFocus(current: Arc, direction: 1 | -1): void {
  const list = arcs.value
  const index = list.indexOf(current)
  const next = list[(index + direction + list.length) % list.length]
  if (!next) return
  const element = document.getElementById(arcId(next))
  element?.focus()
}
function arcId(arc: Arc): string {
  return `cahier-donut-${instanceId}-${props.title.replace(/[^a-zA-Z0-9]/g, '').slice(0, 24)}-${arc.ringKey}-${arc.key}`
}

const ringEntries = computed<FigureLegendEntry[]>(() => props.rings.map((ring) => ({
  key: ring.key, label: ring.label, marker: 'dot' as const,
})))
const ringMarkColors = computed<Readonly<Record<string, string>>>(() => Object.fromEntries(props.rings.map((ring) => [
  ring.key,
  ring.dimmed ? `color-mix(in srgb, ${INK} ${CAHIER_DONUT_DIM_OPACITY * 100}%, transparent)` : INK,
])))
const productEntries = computed<FigureLegendEntry[]>(() => (props.rings[0]?.segments ?? [])
  .filter((segment) => segment.value > 0)
  .map((segment) => ({ key: segment.key, label: segment.label, marker: 'square' as const })))
const productMarkColors = computed<Readonly<Record<string, string>>>(() => Object.fromEntries(
  (props.rings[0]?.segments ?? []).map((segment) => [segment.key, segment.color]),
))
</script>

<template>
  <figure
    class="cahier-donut"
    :style="props.size ? { '--cahier-donut-max-size': props.size } : undefined"
  >
    <div ref="plotElement" class="cahier-donut__plot">
      <svg
        class="cahier-donut__svg"
        :viewBox="`0 0 ${VIEW} ${VIEW}`"
        role="img"
        :aria-label="title"
      >
        <path
          v-for="arc in arcs"
          :id="arcId(arc)"
          :key="`${arc.ringKey}:${arc.key}`"
          class="cahier-donut__arc"
          :class="{ 'is-active': isEmphasised(arc) }"
          :d="arc.d"
          :style="{ fill: arc.color, opacity: opacityOf(arc) }"
          tabindex="0"
          role="img"
          :aria-label="`${props.rings.find((ring) => ring.key === arc.ringKey)?.label ?? ''} · ${arc.label} : ${percent.format(arc.share)} %`"
          @focus="focusArc(arc)"
          @blur="blurArc"
          @keydown.right.prevent="stepFocus(arc, 1)"
          @keydown.left.prevent="stepFocus(arc, -1)"
        />
        <circle
          class="cahier-donut__hit"
          :cx="CENTER"
          :cy="CENTER"
          :r="BANDS[BANDS.length - 1]![1] + 2"
          aria-hidden="true"
          @pointermove="onPointerMove"
          @pointerleave="onPointerLeave"
        />
      </svg>
      <CahierFigureTooltip
        v-if="active !== null && reading"
        class="cahier-donut__tooltip cahier-figure-tooltip--chart"
        :title="reading.title"
        :rows="reading.rows"
        :anchor="anchor"
        aria-live="polite"
      />
    </div>
    <CahierFigureLegend
      v-if="ringEntries.length > 1"
      :entries="ringEntries"
      :mark-colors="ringMarkColors"
      :label="ringLegendLabel"
    />
    <CahierFigureLegend
      v-if="productEntries.length"
      :entries="productEntries"
      :mark-colors="productMarkColors"
      :label="legendLabel"
    />
  </figure>
</template>

<style scoped>
.cahier-donut { display: grid; gap: var(--space-3); margin: 0; min-width: 0; }
.cahier-donut__plot { position: relative; width: 100%; }
.cahier-donut__svg { display: block; width: min(var(--cahier-donut-max-size, 19rem), 100%); height: auto; margin-inline: auto; overflow: visible; }
.cahier-donut__arc { stroke: none; pointer-events: none; }
.cahier-donut__arc:focus { outline: none; }
.cahier-donut__arc:focus-visible { stroke: var(--focus-ring-color, var(--ink, var(--editorial-ink))); stroke-width: 2; }
.cahier-donut__hit { fill: transparent; pointer-events: all; cursor: help; }
.cahier-donut__tooltip { width: min(320px, calc(100vw - 32px)); max-width: calc(100% - 16px); pointer-events: none; }
</style>
