<script setup lang="ts">
/**
 * PROTOTYPE — aperçu vivant de la figure factice (extrait du schéma de la
 * variante C de la manche 1). Reflète l'état partagé : textes présents/absents,
 * graduations/étiquettes/étendue/format, libellés inclinés, largeur des barres,
 * densité, couleurs, largeur/hauteur/alignement.
 */
import { computed } from 'vue'

import {
  PROTO_CATEGORY_LABELS,
  PROTO_Y_DOMAIN,
  formatNaturel,
  parseRange,
  teintesActuelles,
  valeursHorsEtendue,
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

const aAxes = computed(() => props.mark !== 'arc')
const aAxeValeurs = computed(() => aAxes.value)
const aAxeCategories = computed(() => aAxes.value && props.mark !== 'arc')
const montreYAxis = computed(
  () => aAxeValeurs.value && (props.state.yTicks || props.state.yLabels),
)

const lo = computed(() => parseRange(props.state.yMin) ?? PROTO_Y_DOMAIN.min)
const hi = computed(() => parseRange(props.state.yMax) ?? PROTO_Y_DOMAIN.max)
const ticks = computed(() => {
  const min = lo.value
  const max = hi.value
  return [max, min + (max - min) / 2, min]
})
const horsEtendue = computed(() => valeursHorsEtendue(props.state))

function formatTick(value: number): string {
  switch (props.state.yFormat) {
    case 'milliers':
      return `${formatNaturel(value / 1000)} k`
    case 'decimales1':
      return value.toFixed(1).replace('.', ',')
    case 'pourcentage':
      return `${formatNaturel(Math.round((value / PROTO_Y_DOMAIN.max) * 100))} %`
    default:
      return formatNaturel(value)
  }
}

const widthClass = computed(() => `pp-fig--w-${props.state.width}`)
const alignClass = computed(() => `pp-apercu--${props.state.align}`)
const heightClass = computed(() => `pp-fig__dessin--${props.state.height}`)
const densityClass = computed(() => `pp-fig--${props.state.density}`)

const teintes = computed(() => teintesActuelles(props.state))
const teintesGradient = computed(() => {
  const colors = teintes.value
  if (!colors.length) return 'var(--red-soft)'
  if (colors.length === 1) return colors[0]!
  const stops = colors.map((color, index) => `${color} ${(index / (colors.length - 1)) * 100}%`)
  return `linear-gradient(to right, ${stops.join(', ')})`
})

const ringGradient = computed(() => {
  const colors = props.state.categoryColors
  const first = colors[0] ?? '#57726f'
  const second = colors[1] ?? first
  const third = colors[2] ?? first
  return `conic-gradient(${first} 0 38%, ${second} 38% 67%, ${third} 67% 100%)`
})

const GROUPES_ANNEAU = ['Groupe 1', 'Groupe 2', 'Groupe 3']

function nomBarre(index: number): string {
  if (props.state.barNameSource === 'territoire') return couper(PROTO_CATEGORY_LABELS[index] ?? '', 10)
  return 'Indicateur'
}

function couper(texte: string, max = 9): string {
  return texte.length > max ? `${texte.slice(0, max - 1)}…` : texte
}
</script>

<template>
  <div class="pp-apercu" :class="alignClass">
    <div class="pp-fig" :class="[widthClass, densityClass]">
      <p v-if="props.state.title" class="pp-fig__titre">Titre de la figure</p>
      <p v-if="props.state.subtitle" class="pp-fig__sous-titre">Sous-titre de la figure</p>

      <div class="pp-fig__plot">
        <span
          v-if="aAxeValeurs && props.state.axisY"
          class="pp-fig__ytitre"
        >Titre de l’axe Y</span>

        <div class="pp-fig__col">
          <div class="pp-fig__zone" :class="{ 'pp-fig__zone--sans-y': !montreYAxis }">
            <div v-if="montreYAxis" class="pp-fig__yaxis" aria-hidden="true">
              <span v-for="(tick, index) in ticks" :key="index" class="pp-fig__ytick">
                <span v-if="props.state.yLabels" class="pp-fig__ytick-label">{{ formatTick(tick) }}</span>
                <span v-if="props.state.yTicks" class="pp-fig__ytick-mark"></span>
              </span>
            </div>

            <div
              class="pp-fig__dessin"
              :class="[
                `pp-fig__dessin--${props.mark}`,
                heightClass,
                { 'pp-fig__dessin--sans-y': !montreYAxis },
              ]"
            >
              <span
                v-if="aAxes && horsEtendue > 0"
                class="pp-fig__hors"
                :title="`${horsEtendue} valeur${horsEtendue > 1 ? 's' : ''} hors de l’étendue`"
              >↑ {{ horsEtendue }}</span>

              <template v-if="props.mark === 'bar'">
                <div
                  class="pps-bars"
                  :class="[
                    `pps-bars--${props.state.barWidth}`,
                    { 'pps-bars--inclined': props.state.inclineLabels },
                  ]"
                >
                  <div v-for="(height, index) in BAR_HEIGHTS" :key="index" class="pps-bar-slot">
                    <span v-if="props.state.barNames" class="pps-bar-name">{{ nomBarre(index) }}</span>
                    <span
                      class="pps-bar"
                      :style="{ height: `${height}%`, background: props.state.markColor }"
                    ></span>
                  </div>
                </div>
              </template>

              <template v-else-if="props.mark === 'line'">
                <svg class="pps-line" viewBox="0 0 300 150" preserveAspectRatio="none" aria-hidden="true">
                  <template v-if="props.state.yTicks">
                    <line x1="0" y1="120" x2="300" y2="120" class="pps-axisline" />
                    <line x1="0" y1="75" x2="300" y2="75" class="pps-gridline" />
                    <line x1="0" y1="30" x2="300" y2="30" class="pps-gridline" />
                  </template>
                  <polyline
                    :points="LINE_POINTS"
                    fill="none"
                    :stroke="props.state.markColor"
                    stroke-width="3"
                    vector-effect="non-scaling-stroke"
                  />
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
              </template>

              <template v-else>
                <div class="pps-ring-wrap">
                  <div class="pps-ring" :style="{ background: ringGradient }"></div>
                </div>
              </template>
            </div>

            <div
              v-if="aAxeCategories && props.state.catLabels"
              class="pp-fig__xlabels"
              :class="{
                'pp-fig__xlabels--inclined': props.state.inclineLabels,
                'pp-fig__xlabels--sans-y': !montreYAxis,
              }"
            >
              <span v-for="label in PROTO_CATEGORY_LABELS" :key="label" class="pp-fig__xlabel">
                {{ couper(label) }}
              </span>
            </div>
          </div>

          <span v-if="aAxeCategories && props.state.axisX" class="pp-fig__xtitre">Titre de l’axe X</span>

          <div v-if="props.mark === 'arc' && props.state.groupNames" class="pp-fig__groupes">
            <span v-for="groupe in GROUPES_ANNEAU" :key="groupe">{{ groupe }}</span>
          </div>
        </div>
      </div>

      <div v-if="props.state.legend" class="pp-fig__legende">
        <span class="pp-fig__legende-titre">Légende</span>
        <span class="pp-fig__legende-teintes" :style="{ background: teintesGradient }" aria-hidden="true"></span>
        <span class="pps-legend-dots" aria-hidden="true">
          <i
            v-for="(color, index) in props.state.categoryColors.slice(0, 4)"
            :key="index"
            :style="{ background: color }"
          ></i>
        </span>
      </div>

      <p v-if="props.state.sources" class="pp-fig__sources">Sources</p>
    </div>
  </div>
</template>
