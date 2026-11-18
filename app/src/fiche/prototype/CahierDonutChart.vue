<script setup lang="ts">
/**
 * Shared Cahier donut (ring with a hole). Domain-neutral: the caller owns the
 * segment labels, colours and centre copy. Plot mechanics, legend, tooltip and
 * keyboard inspection follow the other Cahier figure primitives.
 */
import { computed, ref } from 'vue'
import type { FigureLegendEntry, CahierTooltipRow } from '@/fiche/cahierFigureGrammaire'
import CahierFigureFrame from './CahierFigureFrame.vue'
import CahierFigureLegend from './CahierFigureLegend.vue'
import CahierFigureTooltip from './CahierFigureTooltip.vue'
import type { CahierDonutSegment } from './cahierDonut'

const props = withDefaults(defineProps<{
  title: string
  segments: readonly CahierDonutSegment[]
  centerLabel?: string
  centerValue?: string
  valueUnit?: string
  legendLabel?: string
  size?: 'compact' | 'standard'
}>(), { centerLabel: '', centerValue: '', valueUnit: '', legendLabel: '', size: 'standard' })

const geometry = { width: 480, height: 300, margin: { top: 8, right: 8, bottom: 8, left: 8 } }
const RADIUS = 72
const STROKE = 44
const CIRCUMFERENCE = 2 * Math.PI * RADIUS
const number = new Intl.NumberFormat('fr-FR')
const percent = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 })

const total = computed(() => props.segments.reduce((sum, segment) => sum + Math.max(0, segment.value), 0))
const arcs = computed(() => {
  let offset = 0
  return props.segments
    .filter((segment) => segment.value > 0 && total.value > 0)
    .map((segment) => {
      const length = CIRCUMFERENCE * segment.value / total.value
      const arc = {
        ...segment,
        share: 100 * segment.value / total.value,
        dash: `${length} ${CIRCUMFERENCE - length}`,
        offset: -offset,
      }
      offset += length
      return arc
    })
})
const activeKey = ref<string | null>(null)
const active = computed(() => arcs.value.find((arc) => arc.key === activeKey.value) ?? null)
const tooltipId = `cahier-donut-tip-${Math.random().toString(36).slice(2)}`

const legendEntries = computed<FigureLegendEntry[]>(() =>
  arcs.value.map((arc) => ({ key: arc.key, label: arc.label, marker: 'square' as const })))
const markColors = computed<Readonly<Record<string, string>>>(() =>
  Object.fromEntries(arcs.value.map((arc) => [arc.key, arc.color])))
const tooltipRows = computed<readonly CahierTooltipRow[]>(() => active.value ? [{
  label: active.value.label,
  value: `${number.format(active.value.value)}${props.valueUnit ? ` ${props.valueUnit}` : ''}`,
  tone: 'neutral' as const,
  markerColor: active.value.color,
}, {
  label: 'Part du parc',
  value: `${percent.format(active.value.share)} %`,
  tone: 'neutral' as const,
}] : [])

function select(key: string | null): void { activeKey.value = key }

function moveFocus(event: KeyboardEvent, direction: 1 | -1): void {
  const circles = Array.from((event.currentTarget as HTMLElement).parentElement?.querySelectorAll<SVGCircleElement>('.cahier-donut-segment') ?? [])
  if (circles.length < 2) return
  const index = circles.indexOf(event.currentTarget as SVGCircleElement)
  circles[(index + direction + circles.length) % circles.length]?.focus()
  event.preventDefault()
}
</script>

<template>
  <figure class="cahier-donut">
    <figcaption class="cahier-figure-title">{{ title }}</figcaption>
    <CahierFigureFrame :geometry="geometry" :size="size">
      <div class="cahier-donut-plot">
        <svg class="cahier-donut-svg" viewBox="0 0 200 200"
          role="img" :aria-label="`${title} : ${number.format(total)} ${valueUnit}`.trim()">
          <circle class="cahier-donut-hole-rule" cx="100" cy="100" :r="RADIUS - STROKE / 2" aria-hidden="true" />
          <circle
            v-for="arc in arcs" :key="arc.key"
            class="cahier-donut-segment"
            :class="{ 'is-active': activeKey === arc.key }"
            cx="100" cy="100" :r="RADIUS" fill="none"
            :stroke="arc.color" :stroke-width="STROKE"
            :stroke-dasharray="arc.dash" :stroke-dashoffset="arc.offset"
            transform="rotate(-90 100 100)"
            tabindex="0" role="img"
            :aria-label="`${arc.label} : ${number.format(arc.value)}${valueUnit ? ` ${valueUnit}` : ''}, ${percent.format(arc.share)} pour cent`"
            :aria-describedby="activeKey === arc.key ? tooltipId : undefined"
            @mouseenter="select(arc.key)" @mouseleave="select(null)"
            @focus="select(arc.key)" @blur="select(null)"
            @keydown.right="moveFocus($event, 1)" @keydown.left="moveFocus($event, -1)"
          />
          <text v-if="centerValue" class="cahier-donut-center-value type-figure-value"
            x="100" y="98" text-anchor="middle" aria-hidden="true">{{ centerValue }}</text>
          <text v-if="centerLabel" class="cahier-donut-center-label type-figure-label"
            x="100" y="116" text-anchor="middle" aria-hidden="true">{{ centerLabel }}</text>
        </svg>
        <CahierFigureTooltip v-if="active" :id="tooltipId" :title="active.label"
          class="cahier-figure-tooltip--chart" :rows="tooltipRows"
          :anchor="{ x: '50%', y: '8px' }" :style="{ pointerEvents: 'none' }" />
      </div>
      <CahierFigureLegend v-if="legendEntries.length" :entries="legendEntries"
        :mark-colors="markColors" :label="legendLabel || title" />
    </CahierFigureFrame>
  </figure>
</template>

<style scoped>
.cahier-donut { margin: 0; min-width: 0; }
.cahier-donut-plot { position: relative; }
.cahier-donut-svg { display: block; width: min(15rem, 100%); margin-inline: auto; overflow: visible; }
.cahier-donut-hole-rule {
  fill: none;
  stroke: color-mix(in srgb, var(--cahier-default, var(--editorial-muted)) 22%, transparent);
}
.cahier-donut-segment { cursor: pointer; transition: opacity 120ms ease; }
.cahier-donut-segment:focus { outline: none; }
.cahier-donut-segment:focus-visible,
.cahier-donut-segment:hover { stroke-width: calc(var(--donut-stroke, 44) + 4px); }
.cahier-donut-segment.is-active { opacity: 0.82; }
.cahier-donut-center-value {
  fill: var(--ink, var(--editorial-ink));
  font: var(--type-figure-value);
  letter-spacing: normal;
}
.cahier-donut-center-label {
  fill: var(--cahier-default, var(--editorial-muted));
  font: var(--type-figure-label);
  letter-spacing: normal;
}
@media (prefers-reduced-motion: reduce) { .cahier-donut-segment { transition: none; } }
</style>
