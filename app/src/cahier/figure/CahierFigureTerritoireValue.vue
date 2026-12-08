<script setup lang="ts">
import { computed } from 'vue'

import CahierRank from '@/fiche/prototype/CahierRank.vue'
import CahierFigureScalar from '@/fiche/prototype/CahierFigureScalar.vue'
import CahierComparisonValue from '@/fiche/prototype/CahierComparisonValue.vue'
import CahierMobiliteComparisonBars from '@/fiche/prototype/CahierMobiliteComparisonBars.vue'
import type { MobiliteBarsFigureEvidence } from '@/fiche/content/themeContent'
import type { FigureComparison, FigureComparisonStatus } from './grammar'
import {
  CAHIER_FIGURE_VALEUR_INDISPONIBLE_TEXT,
  FIGURE_RETENTER_LABEL,
  FIGURE_TERRITOIRE_LABEL,
} from '@/cahier/content'

const props = withDefaults(defineProps<{
  mode: 'number' | 'bar'
  title: string
  value: number | null
  unit: string | null
  reason?: string | null
  comparison?: FigureComparison | null
  comparisonState?: FigureComparisonStatus
  comparisonError?: string | null
  retry?: (() => void) | null
  territoryLabel?: string
}>(), {
  reason: null,
  comparison: null,
  comparisonState: 'idle',
  comparisonError: null,
  retry: null,
  territoryLabel: '',
})

const nombre = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 })
const valueText = computed(() => props.value === null ? null : nombre.format(props.value))
const unit = computed(() => props.unit || null)

const servedRank = computed(() => {
  const comparison = props.comparison
  if (!comparison?.rank || !comparison.direction) return null
  return {
    position: comparison.rank.position,
    size: comparison.rank.size,
    ties: comparison.rank.ties ?? null,
    direction: comparison.direction,
    key: props.title,
  }
})

const comparisonStateForValue = computed<'idle' | 'loading' | 'ready' | 'unavailable' | 'error'>(() => {
  if (props.comparisonState === 'none') return 'idle'
  if (props.comparisonState === 'idle') return props.comparison ? 'ready' : 'idle'
  return props.comparisonState
})

const namedReference = computed(() => {
  const reference = props.comparison?.reference
  if (!reference) return null
  return {
    label: props.comparison?.scopeLabel ?? '',
    value: reference.value,
    unit: props.unit ?? '',
  }
})

const barsFigure = computed<MobiliteBarsFigureEvidence>(() => {
  const comparison = props.comparison
  const reference = comparison?.reference ?? null
  const unitName = props.unit ?? ''
  return {
    figureTitle: props.title,
    unit: unitName,
    xAxisTitle: '',
    yAxisTitle: '',
    comparisonLabel: comparison?.scopeLabel ?? null,
    categories: [{
      key: 'territoire',
      label: props.territoryLabel || FIGURE_TERRITOIRE_LABEL,
      axisLabel: props.territoryLabel || FIGURE_TERRITOIRE_LABEL,
      tone: 'brand',
      value: {
        label: props.territoryLabel || props.title,
        fact: {
          key: props.title,
          detail: null,
          value: props.value,
          unit: unitName,
          availability: props.value === null ? 'absent' : 'complete',
          provenance: null,
          comparison: comparison?.direction ? {
            direction: comparison.direction,
            scope: { kind: 'selection', label: comparison.scopeLabel ?? undefined },
            rank: comparison.rank ?? null,
            reference,
          } : null,
          comparisonBasis: reference?.kind === 'mean' ? 'territory-mean' : 'territory-median',
          reason: props.reason ?? null,
        },
      },
      rawValue: null,
      segments: [],
      splitNote: null,
    }],
  }
})

const retryShown = computed(() => comparisonStateForValue.value === 'error' || comparisonStateForValue.value === 'unavailable')

const productionComparison = computed(() => ({
  status: retryShown.value ? 'error' : comparisonStateForValue.value,
  error: props.comparisonError ?? undefined,
  retry: props.retry ?? undefined,
}))
</script>

<template>
  <section class="cahier-figure-primary" :data-figure-primary="mode">
    <CahierFigureScalar
      v-if="mode === 'number' && valueText !== null"
      :value="valueText"
      :label="unit ?? ''"
      :show-label="Boolean(unit)"
      label-role="metric"
      :aria-label="[valueText, unit].filter(Boolean).join(' ')"
    />
    <p v-else-if="mode === 'number'" class="cahier-figure-primary__absente">
      {{ CAHIER_FIGURE_VALEUR_INDISPONIBLE_TEXT }}
    </p>

    <CahierRank
      v-if="mode === 'number' && servedRank && !namedReference"
      :served-rank="servedRank"
      placement="comparison"
    />

    <CahierComparisonValue
      v-if="mode === 'number' && namedReference"
      :named-reference="namedReference"
      :served-rank="servedRank"
      :comparison-status="comparisonStateForValue"
      :comparison-error="comparisonError ?? undefined"
    />

    <div v-if="retryShown && mode !== 'bar'" class="cahier-figure-primary__error">
      <button v-if="retry" type="button" class="cahier-figure-primary__retry" @click="retry()">{{ FIGURE_RETENTER_LABEL }}</button>
    </div>

    <CahierMobiliteComparisonBars
      v-if="mode === 'bar'"
      :figure="barsFigure"
      :comparison="productionComparison"
    />

    <p v-if="value === null && reason" class="cahier-figure-primary__reason">{{ reason }}</p>
  </section>
</template>

<style scoped>
.cahier-figure-primary { display: grid; gap: var(--space-2); min-width: 0; }
.cahier-figure-primary__value { margin: 0; color: var(--cahier-default); font: var(--type-figure-title); text-align: center; }
.cahier-figure-primary__unit { color: var(--cahier-default); font: var(--type-figure-label); }
.cahier-figure-primary__absente,
.cahier-figure-primary__reason { color: var(--text-secondary); font: var(--type-figure-legend); }
.cahier-figure-primary__absente { display: inline-block; }
.cahier-figure-primary__reason { margin: 0; text-align: center; }
.cahier-figure-primary__error { display: flex; justify-content: center; }
.cahier-figure-primary__retry { min-height: 2.75rem; padding: 0 var(--space-3); border: 0; border-radius: var(--radius-md); background: transparent; color: var(--text-secondary); font: var(--text-body-sm); text-decoration: underline; cursor: pointer; }
.cahier-figure-primary__retry:hover { background: var(--surface-tertiary); color: var(--text-primary); }
.cahier-figure-primary__retry:focus-visible { outline: 2px solid var(--brand-500); outline-offset: 2px; }
</style>
