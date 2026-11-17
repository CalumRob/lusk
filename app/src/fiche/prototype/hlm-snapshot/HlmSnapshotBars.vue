<script setup lang="ts">
import { computed, ref } from 'vue'
import type { FigureLegendEntry, CahierTooltipRow } from '@/fiche/cahierFigureGrammaire'
import { GROUPE_COMPARE_LABEL } from '@/fiche/content/comparisonWording'
import { formatServedRank, formatServedRankAria } from '@/fiche/figureGrammaire'
import CahierFigureFrame from '../CahierFigureFrame.vue'
import CahierFigureLegend from '../CahierFigureLegend.vue'
import CahierFigureTooltip from '../CahierFigureTooltip.vue'
import CahierRank from '../CahierRank.vue'
import type { HabitatSruEvidence, HabitatSruMetricEvidence } from '@/fiche/content/habitatSruSnapshot'
import { percent } from './model'

const props = defineProps<{ evidence: HabitatSruEvidence }>()
const selected = ref<HabitatSruMetricEvidence['key'] | null>(null)
const geometry = { width: 480, height: 42, margin: { top: 8, right: 1, bottom: 8, left: 1 } }
const extent = (value: number | null) => Math.max(0, Math.min(100, value ?? 0))

const objectiveEntries = computed<FigureLegendEntry[]>(() => {
  const target = props.evidence.target
  if (target === null || !props.evidence.metrics.some((metric) => metric.objectiveVisible)) return []
  return [{ key: 'objective', label: `Objectif ${percent(target)}`, marker: 'dash' }]
})
const markColors = { objective: 'var(--ink)' }

function tooltipRows(metric: HabitatSruMetricEvidence): readonly CahierTooltipRow[] {
  const comparison = !props.evidence.comparisonNone && metric.comparisonMean !== null
    ? {
        value: percent(metric.comparisonMean),
        rank: formatServedRank(metric.comparisonRank),
        rankAria: formatServedRankAria(metric.comparisonRank),
        rankEvidence: metric.comparisonRank,
        ariaLabel: `${GROUPE_COMPARE_LABEL} : ${percent(metric.comparisonMean)}${formatServedRankAria(metric.comparisonRank) ? `, rang ${formatServedRankAria(metric.comparisonRank)}` : ''}`,
      }
    : null
  return [{
    label: props.evidence.focalName,
    value: percent(metric.focalValue),
    tone: 'neutral',
    comparison,
  }]
}
</script>

<template>
  <figure class="snapshot-bars">
    <figcaption class="cahier-figure-title">{{ evidence.figureTitles.bars }}</figcaption>
    <div v-for="metric in evidence.metrics" :key="metric.key" class="snapshot-bar-pair" :data-metric="metric.key">
      <p class="snapshot-bar-pair-title type-figure-label">{{ metric.title }}</p>
      <CahierFigureFrame :geometry="geometry" size="compact">
        <div class="snapshot-bar-head">
          <span class="type-figure-label">{{ evidence.focalName }}</span>
          <span class="type-figure-value">{{ percent(metric.focalValue) }}</span>
        </div>
        <div
          class="snapshot-track"
          tabindex="0"
          role="img"
          :aria-label="`${metric.title} : ${percent(metric.focalValue)}`"
          :aria-describedby="selected === metric.key ? `hlm-bar-${metric.key}-tooltip` : undefined"
          @mouseenter="selected = metric.key"
          @mouseleave="selected = null"
          @focus="selected = metric.key"
          @blur="selected = null"
        >
          <span class="snapshot-track-fill" :style="{ width: `${extent(metric.focalValue)}%` }" />
          <span
            v-if="metric.objectiveVisible && evidence.target !== null"
            class="snapshot-objective"
            :style="{ left: `${evidence.target}%` }"
            aria-hidden="true"
          />
        </div>
        <template v-if="!evidence.comparisonNone">
          <div class="snapshot-bar-head snapshot-bar-head--reference">
            <span class="type-figure-label">
              {{ GROUPE_COMPARE_LABEL }}<sup v-if="evidence.partialEpci" aria-hidden="true">*</sup>
              <small v-if="evidence.mixedReference">Mixte SRU / RPLS</small>
            </span>
            <span class="type-figure-comparison">{{ percent(metric.comparisonMean) }}</span>
          </div>
          <div
            class="snapshot-track snapshot-track--reference"
            role="img"
            :aria-label="`Moyenne du ${GROUPE_COMPARE_LABEL.toLowerCase()}${evidence.comparisonLabel ? ` (${evidence.comparisonLabel})` : ''} : ${percent(metric.comparisonMean)}`"
          >
            <span
              v-if="metric.comparisonMean !== null"
              class="snapshot-track-fill"
              :style="{ width: `${extent(metric.comparisonMean)}%` }"
            />
            <span
              v-if="metric.objectiveVisible && evidence.target !== null"
              class="snapshot-objective"
              :style="{ left: `${evidence.target}%` }"
              aria-hidden="true"
            />
          </div>
          <CahierRank :served-rank="metric.comparisonRank" placement="comparison" />
          <p v-if="metric.unavailableNote" class="snapshot-bar-state">{{ metric.unavailableNote }}</p>
        </template>
        <CahierFigureTooltip
          v-if="selected === metric.key"
          :id="`hlm-bar-${metric.key}-tooltip`"
          :title="metric.title"
          compact
          class="cahier-figure-tooltip--chart"
          :anchor="{ x: '50%', y: '8px' }"
          :style="{ pointerEvents: 'none' }"
          :rows="tooltipRows(metric)"
        />
      </CahierFigureFrame>
    </div>
    <CahierFigureLegend
      v-if="objectiveEntries.length"
      :entries="objectiveEntries"
      :mark-colors="markColors"
      label="Repère d’objectif"
    />
  </figure>
</template>

<style scoped>
.snapshot-bars { min-width: 0; margin: 0; }
.snapshot-bar-pair + .snapshot-bar-pair { margin-top: var(--space-8); }
.snapshot-bar-pair-title { margin: 0 0 var(--space-4); color: var(--ink); }
.snapshot-bar-head { display: flex; justify-content: space-between; align-items: baseline; gap: var(--space-3); margin-bottom: var(--space-1); }
.snapshot-bar-head .type-figure-label { color: var(--cahier-default); text-transform: uppercase; overflow-wrap: anywhere; }
.snapshot-bar-head .type-figure-label small { display: block; font: var(--type-figure-legend); letter-spacing: normal; text-transform: none; }
.snapshot-bar-head .type-figure-label sup { font: inherit; vertical-align: super; }
.snapshot-bar-head--reference { margin-top: var(--space-3); }
.snapshot-bar-head--reference .type-figure-comparison { color: var(--brand-200); }
.snapshot-track { position: relative; height: .875rem; background: color-mix(in srgb, var(--cahier-default) 18%, var(--paper)); border: 1px solid color-mix(in srgb, var(--cahier-default) 22%, transparent); }
.snapshot-track-fill { display: block; height: 100%; background: var(--cahier-theme-strong); }
.snapshot-track--reference .snapshot-track-fill { background: var(--brand-200); }
.snapshot-track:focus-visible { outline: var(--focus-ring); outline-offset: 4px; }
.snapshot-objective { position: absolute; top: -8px; bottom: -8px; border-left: 2px dashed var(--ink); }
.snapshot-bars :deep(.cahier-rank) { margin-top: var(--space-2); }
.snapshot-bar-state { margin: var(--space-3) 0 0; color: var(--cahier-default); font: var(--text-body-sm); }
</style>
