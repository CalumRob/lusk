<script setup lang="ts">
/**
 * PROTOTYPE — aperçu vivant de la figure factice, présenté dans le cadre
 * « toile » du dialogue Données (plein corps, au-dessus des deux colonnes).
 * Reflète tout l'état partagé : textes présents/absents, titres d'axes,
 * graduations/étiquettes/étendue/format + flèche hors étendue, libellés
 * inclinés, largeur des barres, densité, couleurs, dimensions et marque.
 */
import { computed } from 'vue'

import {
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

/** Valeurs factices des cinq catégories (Barres et Courbe). */
const VALEURS = [12_400, 22_100, 17_540, 38_900, 31_200] as const

const aAxes = computed(() => props.mark !== 'arc')

const bornes = computed(() => {
  const min = parseRange(props.state.yMin) ?? PROTO_Y_DOMAIN.min
  const max = parseRange(props.state.yMax) ?? PROTO_Y_DOMAIN.max
  return max > min ? { min, max } : { min: PROTO_Y_DOMAIN.min, max: PROTO_Y_DOMAIN.max }
})
const lo = computed(() => bornes.value.min)
const hi = computed(() => bornes.value.max)
const ecart = computed(() => hi.value - lo.value)

const ticks = computed(() => [hi.value, lo.value + ecart.value / 2, lo.value])
const horsEtendue = computed(() => valeursHorsEtendue(props.state))
const montreYAxis = computed(
  () => aAxes.value && (props.state.yTicks || props.state.yLabels),
)

function ratio(value: number): number {
  return Math.max(0, Math.min(1, (value - lo.value) / ecart.value))
}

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

const categories = computed(() => props.state.categories.map((cat) => cat.label))

/** Barres : hauteurs en % de l'étendue courante (bornées à l'étendue). */
const barres = computed(() => VALEURS.map((value) => `${(ratio(value) * 100).toFixed(1)}%`))

/** Courbe : géométrie dans un viewBox 300 × 150, bornée à l'étendue. */
const ligne = computed(() => {
  const n = VALEURS.length
  return VALEURS.map((value, index) => ({
    x: 12 + index * (276 / (n - 1)),
    y: 138 - ratio(value) * 120,
  }))
})
const lignePoints = computed(() =>
  ligne.value.map(({ x, y }) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' '))

/** Anneau : 3 groupes de 3 parts ; l'échelle commune réduit la part de chaque groupe. */
const RAYONS = [46, 34, 22] as const
const PARTAGE_PARTS = [
  [0.46, 0.32, 0.22],
  [0.38, 0.37, 0.25],
  [0.55, 0.27, 0.18],
] as const
const PART_ECHELLE_COMMUNE = [1, 0.72, 0.48] as const
const anneau = computed(() => {
  const couleurs = props.state.categoryColors
  const segments: Array<{ cle: string; r: number; stroke: string; dash: string; offset: string }> = []
  RAYONS.forEach((rayon, groupe) => {
    const circonference = 2 * Math.PI * rayon
    const total = props.state.arcScale === 'commun' ? PART_ECHELLE_COMMUNE[groupe]! : 1
    let depart = 0
    PARTAGE_PARTS[groupe]!.forEach((part, index) => {
      const longueur = circonference * total * part
      segments.push({
        cle: `${groupe}-${index}`,
        r: rayon,
        stroke: couleurs[index % couleurs.length] ?? 'var(--red-soft)',
        dash: `${longueur.toFixed(2)} ${(circonference - longueur).toFixed(2)}`,
        offset: `${(-circonference * depart).toFixed(2)}`,
      })
      depart += total * part
    })
  })
  return segments
})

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

const GROUPES_ANNEAU = ['Groupe 1', 'Groupe 2', 'Groupe 3']
const nomSerie = computed(() =>
  props.state.lineNameSource === 'territoire' ? 'Île-de-France' : 'Indicateur')

function nomBarre(index: number): string {
  if (props.state.barNameSource === 'territoire') return couper(categories.value[index] ?? '', 12)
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

      <template v-if="props.mark !== 'arc'">
        <div class="pp-fig__plot">
          <span v-if="props.state.axisY" class="pp-fig__ytitre">Titre de l’axe Y</span>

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
                  v-if="horsEtendue > 0"
                  class="pp-fig__hors"
                  :title="`${horsEtendue} valeur${horsEtendue > 1 ? 's' : ''} hors de l’étendue`"
                >↑ {{ horsEtendue }}</span>

                <div v-if="props.mark === 'bar' && props.state.yTicks" class="pp-fig__grid" aria-hidden="true">
                  <span v-for="n in 3" :key="n"></span>
                </div>

                <template v-if="props.mark === 'bar'">
                  <div class="pps-bars" :class="`pps-bars--${props.state.barWidth}`">
                    <div v-for="n in categories.length" :key="n" class="pps-bar-slot">
                      <span v-if="props.state.barNames" class="pps-bar-name">{{ nomBarre(n - 1) }}</span>
                      <span
                        class="pps-bar"
                        :style="{ height: barres[n - 1], background: props.state.markColor }"
                      ></span>
                    </div>
                  </div>
                </template>

                <template v-else>
                  <svg class="pps-line" viewBox="0 0 300 150" preserveAspectRatio="none" aria-hidden="true">
                    <template v-if="props.state.yTicks">
                      <line x1="0" y1="138" x2="300" y2="138" class="pps-axisline" />
                      <line x1="0" y1="74" x2="300" y2="74" class="pps-gridline" />
                      <line x1="0" y1="10" x2="300" y2="10" class="pps-gridline" />
                    </template>
                    <polyline
                      :points="lignePoints"
                      fill="none"
                      :stroke="props.state.markColor"
                      stroke-width="3"
                      vector-effect="non-scaling-stroke"
                    />
                    <template v-if="props.state.points">
                      <circle
                        v-for="(point, index) in ligne"
                        :key="index"
                        :cx="point.x"
                        :cy="point.y"
                        r="4"
                        :fill="props.state.markColor"
                        stroke="var(--paper, #f1f2ec)"
                        stroke-width="1.5"
                        vector-effect="non-scaling-stroke"
                      />
                    </template>
                  </svg>
                </template>
              </div>

              <div
                v-if="props.state.catLabels"
                class="pp-fig__xlabels"
                :class="{
                  'pp-fig__xlabels--inclined': props.state.inclineLabels,
                  'pp-fig__xlabels--sans-y': !montreYAxis,
                }"
              >
                <span v-for="(label, index) in categories" :key="index" class="pp-fig__xlabel">
                  {{ couper(label, 13) }}
                </span>
              </div>
            </div>

            <span v-if="props.state.axisX" class="pp-fig__xtitre">Titre de l’axe X</span>
          </div>
        </div>
      </template>

      <template v-else>
        <div class="pp-fig__plot">
          <div class="pp-fig__col">
            <div class="pp-fig__dessin pp-fig__dessin--arc" :class="heightClass">
              <div class="pps-ring-wrap">
                <svg class="pps-ring-svg" viewBox="0 0 120 120" role="img" aria-label="Anneau factice">
                  <g transform="rotate(-90 60 60)">
                    <circle
                      v-for="segment in anneau"
                      :key="segment.cle"
                      cx="60"
                      cy="60"
                      :r="segment.r"
                      fill="none"
                      :stroke="segment.stroke"
                      stroke-width="9"
                      :stroke-dasharray="segment.dash"
                      :stroke-dashoffset="segment.offset"
                    />
                  </g>
                  <circle cx="60" cy="60" r="6" :fill="props.state.markColor" />
                </svg>
              </div>
            </div>
            <div v-if="props.state.groupNames" class="pp-fig__groupes">
              <span v-for="groupe in GROUPES_ANNEAU" :key="groupe">{{ groupe }}</span>
            </div>
          </div>
        </div>
      </template>

      <div v-if="props.state.legend" class="pp-fig__legende">
        <span class="pp-fig__legende-titre">Légende</span>
        <span v-if="props.mark === 'line'" class="pps-legend-serie">
          <i :style="{ background: props.state.markColor }" aria-hidden="true"></i>
          {{ nomSerie }}
        </span>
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
