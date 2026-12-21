<script setup lang="ts">
import { computed } from 'vue'

import ProtoAxesFields from './ProtoAxesFields.vue'
import ProtoCouleursFields from './ProtoCouleursFields.vue'
import ProtoDessinFields from './ProtoDessinFields.vue'
import ProtoDimensionsFields from './ProtoDimensionsFields.vue'
import ProtoSpacingFields from './ProtoSpacingFields.vue'
import {
  estNue,
  passerNue,
  type ProtoElementKey,
  type ProtoMark,
  type ProtoState,
} from './presentationProtoState'

const props = defineProps<{
  state: ProtoState
  mark: ProtoMark
}>()

const BAR_HEIGHTS = [44, 68, 54, 86, 61]
const LINE_POINTS = '12,118 58,96 104,104 150,72 196,82 242,44 288,58'
const LINE_DOTS = [
  [12, 118], [58, 96], [104, 104], [150, 72], [196, 82], [242, 44], [288, 58],
] as const

const nue = computed(() => estNue(props.state, props.mark))
const hasAxes = computed(() => props.mark !== 'arc')

const ringGradient = computed(() => {
  const colors = props.state.categoryColors
  const stops = [0, 38, 67, 100]
  const first = colors[0] ?? '#57726f'
  const second = colors[1] ?? first
  const third = colors[2] ?? first
  return `conic-gradient(${first} 0 ${stops[1]}%, ${second} ${stops[1]}% ${stops[2]}%, ${third} ${stops[2]}% 100%)`
})

function toggle(key: ProtoElementKey): void {
  props.state[key] = !props.state[key]
}

function labelPour(key: ProtoElementKey): string {
  const labels: Partial<Record<ProtoElementKey, string>> = {
    title: 'Titre',
    subtitle: 'Sous-titre',
    axisX: 'Titre de l’axe X',
    axisY: 'Titre de l’axe Y',
    legend: 'Légende',
    sources: 'Sources',
    groupNames: 'Noms de groupe',
    points: 'Points',
    barNames: 'Noms des barres',
  }
  return labels[key] ?? key
}

function ariaPart(key: ProtoElementKey, active: boolean): string {
  return `${labelPour(key)} : ${active ? 'affiché, cliquer pour masquer' : 'masqué, cliquer pour afficher'}`
}

function couper(texte: string, max = 10): string {
  return texte.length > max ? `${texte.slice(0, max - 1)}…` : texte
}
</script>

<template>
  <div class="pp-c">
    <div class="pc-schema-col">
      <div class="pc-head">
        <div>
          <p class="pp-label">Anatomie de la figure</p>
          <p class="pp-hint">Cliquez un élément du schéma pour l’ajouter ou le retirer.</p>
        </div>
        <button
          type="button"
          class="pp-chip"
          :aria-pressed="nue"
          title="Masquer tous les textes de la figure"
          @click="passerNue(props.state, props.mark)"
        >Nue</button>
      </div>

      <div class="pc-schema" :data-mark="props.mark">
        <button
          type="button"
          class="pps-part pps-title"
          :aria-pressed="props.state.title"
          :aria-label="ariaPart('title', props.state.title)"
          @click="toggle('title')"
        >
          <span class="pps-part__label">Titre</span>
          <span class="pps-part__state">{{ props.state.title ? 'Affiché' : 'Masqué' }}</span>
        </button>

        <button
          type="button"
          class="pps-part pps-subtitle"
          :aria-pressed="props.state.subtitle"
          :aria-label="ariaPart('subtitle', props.state.subtitle)"
          @click="toggle('subtitle')"
        >
          <span class="pps-part__label">Sous-titre</span>
          <span class="pps-part__state">{{ props.state.subtitle ? 'Affiché' : 'Masqué' }}</span>
        </button>

        <div class="pps-plot">
          <button
            v-if="hasAxes"
            type="button"
            class="pps-part pps-ytitle"
            :aria-pressed="props.state.axisY"
            :aria-label="ariaPart('axisY', props.state.axisY)"
            @click="toggle('axisY')"
          ><span class="pps-rot">Titre de l’axe Y</span></button>

          <div class="pps-chart" :class="`pps-chart--${props.mark}`">
            <template v-if="props.mark === 'bar'">
              <div class="pps-bars" :class="[`pps-bars--${props.state.barWidth}`, { 'pps-bars--inclined': props.state.inclineLabels }]">
                <div v-for="(height, index) in BAR_HEIGHTS" :key="index" class="pps-bar-slot">
                  <span
                    v-if="props.state.barNames"
                    class="pps-bar-name"
                  >{{ couper(props.state.categories[index]?.label ?? '') }}</span>
                  <span
                    class="pps-bar"
                    :style="{ height: `${height}%`, background: props.state.markColor }"
                  ></span>
                  <span v-if="props.state.catLabels" class="pps-cat">{{ couper(props.state.categories[index]?.label ?? '', 9) }}</span>
                </div>
              </div>
              <button
                type="button"
                class="pps-overlay"
                :aria-pressed="props.state.barNames"
                :aria-label="ariaPart('barNames', props.state.barNames)"
                @click="toggle('barNames')"
              >Noms des barres</button>
            </template>

            <template v-else-if="props.mark === 'line'">
              <svg class="pps-line" viewBox="0 0 300 150" preserveAspectRatio="none" aria-hidden="true">
                <line v-if="props.state.yTicks" x1="0" y1="120" x2="300" y2="120" class="pps-axisline" />
                <line v-if="props.state.yTicks" x1="0" y1="75" x2="300" y2="75" class="pps-gridline" />
                <line v-if="props.state.yTicks" x1="0" y1="30" x2="300" y2="30" class="pps-gridline" />
                <polyline :points="LINE_POINTS" fill="none" :stroke="props.state.markColor" stroke-width="3" vector-effect="non-scaling-stroke" />
                <template v-if="props.state.points">
                  <circle
                    v-for="([cx, cy], index) in LINE_DOTS"
                    :key="index"
                    :cx="cx"
                    :cy="cy"
                    r="4"
                    :fill="props.state.markColor"
                    stroke="var(--paper, #f1f2ec)"
                    stroke-width="1.5"
                  />
                </template>
              </svg>
              <button
                type="button"
                class="pps-overlay"
                :aria-pressed="props.state.points"
                :aria-label="ariaPart('points', props.state.points)"
                @click="toggle('points')"
              >Points</button>
            </template>

            <template v-else>
              <div class="pps-ring-wrap">
                <div class="pps-ring" :style="{ background: ringGradient }"></div>
              </div>
            </template>
          </div>
        </div>

        <button
          v-if="hasAxes"
          type="button"
          class="pps-part pps-xtitle"
          :aria-pressed="props.state.axisX"
          :aria-label="ariaPart('axisX', props.state.axisX)"
          @click="toggle('axisX')"
        >
          <span class="pps-part__label">Titre de l’axe X</span>
          <span class="pps-part__state">{{ props.state.axisX ? 'Affiché' : 'Masqué' }}</span>
        </button>

        <button
          v-if="props.mark === 'arc'"
          type="button"
          class="pps-part pps-groupnames"
          :aria-pressed="props.state.groupNames"
          :aria-label="ariaPart('groupNames', props.state.groupNames)"
          @click="toggle('groupNames')"
        >
          <span class="pps-part__label">Noms de groupe</span>
          <span class="pps-part__state">{{ props.state.groupNames ? 'Affiché' : 'Masqué' }}</span>
        </button>

        <button
          type="button"
          class="pps-part pps-legend"
          :aria-pressed="props.state.legend"
          :aria-label="ariaPart('legend', props.state.legend)"
          @click="toggle('legend')"
        >
          <span class="pps-part__label">
            Légende
            <span v-if="props.state.legend" class="pps-legend-dots" aria-hidden="true">
              <i v-for="(color, index) in props.state.categoryColors.slice(0, 4)" :key="index" :style="{ background: color }"></i>
            </span>
          </span>
          <span class="pps-part__state">{{ props.state.legend ? 'Affiché' : 'Masqué' }}</span>
        </button>

        <button
          type="button"
          class="pps-part pps-sources"
          :aria-pressed="props.state.sources"
          :aria-label="ariaPart('sources', props.state.sources)"
          @click="toggle('sources')"
        >
          <span class="pps-part__label">Sources</span>
          <span class="pps-part__state">{{ props.state.sources ? 'Affiché' : 'Masqué' }}</span>
        </button>
      </div>
    </div>

    <div class="pc-panel">
      <section class="pc-group">
        <h3 class="pp-group-title">Axes</h3>
        <ProtoAxesFields :state="props.state" :mark="props.mark" compact />
      </section>
      <section class="pc-group">
        <h3 class="pp-group-title">Dimensions et espacement</h3>
        <ProtoDimensionsFields :state="props.state" />
        <ProtoSpacingFields :state="props.state" />
      </section>
      <section class="pc-group">
        <h3 class="pp-group-title">Couleurs</h3>
        <ProtoCouleursFields :state="props.state" compact />
      </section>
      <section class="pc-group">
        <h3 class="pp-group-title">Dessin</h3>
        <ProtoDessinFields :state="props.state" :mark="props.mark" />
      </section>
    </div>
  </div>
</template>
