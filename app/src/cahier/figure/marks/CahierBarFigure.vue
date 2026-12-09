<script setup lang="ts">
/**
 * Le dessin de barres de l'Atelier (#1369), une marque de la grammaire.
 *
 * Il ne possède que la lecture des barres (barresFigure.ts) et leur mise en
 * place ; le cadre, le SVG, la grille, l'axe et les étiquettes viennent du
 * dessin partagé `CahierBarPlot` avec les figures de production. Quatre
 * options de présentation : orientation, séries groupées ou empilées, piste
 * 0–100 % et repère saisi. Aucun fait n'est recalculé, aucune comparaison
 * n'est ajoutée (ADR-0053).
 */
import { computed, ref } from 'vue'

import { CAHIER_FIGURE_GEOMETRY } from '@/fiche/cahierFigureGrammaire'
import type { CahierFigureAxisTick, CahierFigureTooltipAnchor, CahierTooltipRow } from '@/fiche/cahierFigureGrammaire'
import CahierBarPlot from '@/fiche/prototype/CahierBarPlot.vue'
import CahierFigureTooltip from '@/fiche/prototype/CahierFigureTooltip.vue'
import { useMeasuredCahierFigureGeometry } from '@/fiche/prototype/useMeasuredCahierFigureGeometry'
import { PRESETS_PALETTES_CATEGORIELLES } from '@/cahier/figure/echellesCouleur'
import { FIGURE_AUCUNE_VALEUR_TEXT, FIGURE_DETAILS_PAR_PREFIX, FIGURE_VALEUR_INDISPONIBLE_TEXT } from '@/cahier/content'
import type { FigureModel } from '../grammar'
import type { FigureBars } from '../types'
import { lireBarres } from './barresFigure'

const props = withDefaults(defineProps<{
  model: FigureModel
  bars?: FigureBars
  /** Couleur choisie pour la série unique (couleurs de la Figure). */
  markColor?: string
}>(), {
  bars: undefined,
  markColor: 'var(--cahier-theme-strong)',
})

const lecture = computed(() => lireBarres(props.model, props.bars))
const nombre = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 })
function formatValeur(value: number): string {
  return nombre.format(value)
}

const barPlot = ref<InstanceType<typeof CahierBarPlot> | null>(null)
const plotElement = computed(() => barPlot.value?.plotElement ?? null)

const verticale = computed(() => lecture.value.orientation === 'verticale')
const categories = computed(() => lecture.value.categories)
const series = computed(() => lecture.value.series)
/** Une Figure sans aucune valeur servie dit son état honnête, jamais un tracé vide. */
const aDesValeurs = computed(() => series.value.some((serie) =>
  serie.values.some((value) => value !== null && Number.isFinite(value))))

/** La couleur d'une série : la couleur de la Figure pour une seule, sinon la palette. */
const palette = PRESETS_PALETTES_CATEGORIELLES.find((preset) => preset.id === 'lusk')?.colors ?? []
function couleurSerie(index: number): string {
  if (series.value.length <= 1) return props.markColor
  return palette[index % Math.max(1, palette.length)] ?? props.markColor
}

/* ------------------------------------------------------------ géométrie */

const yTickLabels = computed<readonly (string | null)[]>(() => verticale.value
  ? lecture.value.ticks.map(formatValeur)
  : categories.value.map((category) => category.label))

const geometry = useMeasuredCahierFigureGeometry(plotElement, yTickLabels, CAHIER_FIGURE_GEOMETRY)
const plotLeft = computed(() => geometry.value.margin.left)
const plotTop = computed(() => geometry.value.margin.top)
const plotWidth = computed(() => geometry.value.width - geometry.value.margin.left - geometry.value.margin.right)
const plotHeight = computed(() => geometry.value.height - geometry.value.margin.top - geometry.value.margin.bottom)

const span = computed(() => {
  const lectureValue = lecture.value
  return lectureValue.maximum - lectureValue.minimum || 1
})

/** La position d'une valeur sur l'axe des valeurs (y en vertical, x en horizontal). */
function positionValeur(value: number): number {
  const ratio = (value - lecture.value.minimum) / span.value
  return verticale.value
    ? plotTop.value + (1 - ratio) * plotHeight.value
    : plotLeft.value + ratio * plotWidth.value
}

const zero = computed(() => positionValeur(0))
const bande = computed(() => (verticale.value ? plotWidth.value : plotHeight.value) /
  Math.max(1, categories.value.length))

/** Le début d'une bande de catégorie, sur l'axe des catégories. */
function debutBande(index: number): number {
  return (verticale.value ? plotLeft.value : plotTop.value) + index * bande.value
}

const groupe = computed(() => bande.value * 0.72)
const largeurBarre = computed(() => lecture.value.seriesMode === 'empilees' || series.value.length === 0
  ? groupe.value
  : Math.max(2, groupe.value / series.value.length))

interface Rect { x: number; y: number; width: number; height: number }

/** Le rectangle d'une barre groupée (une série dans une catégorie). */
function rectGroupe(categoryIndex: number, seriesIndex: number, value: number): Rect {
  const start = debutBande(categoryIndex) + (bande.value - groupe.value) / 2 + seriesIndex * largeurBarre.value
  const valuePos = positionValeur(value)
  if (verticale.value) {
    return { x: start, y: Math.min(valuePos, zero.value), width: largeurBarre.value, height: Math.abs(zero.value - valuePos) }
  }
  return { x: Math.min(valuePos, zero.value), y: start, width: Math.abs(zero.value - valuePos), height: largeurBarre.value }
}

interface Segment extends Rect { key: string; fill: string }

/** Les segments empilés d'une catégorie : positifs vers le haut, négatifs vers le bas. */
function segmentsEmpiles(categoryIndex: number): Segment[] {
  const segments: Segment[] = []
  let positifs = 0
  let negatifs = 0
  const start = debutBande(categoryIndex) + (bande.value - groupe.value) / 2
  series.value.forEach((serie, seriesIndex) => {
    const value = serie.values[categoryIndex]
    if (value === null || value === undefined || !Number.isFinite(value)) return
    const base = value >= 0 ? positifs : negatifs
    positifs += value >= 0 ? value : 0
    negatifs += value < 0 ? value : 0
    const from = positionValeur(base)
    const to = positionValeur(base + value)
    const fill = couleurSerie(seriesIndex)
    if (verticale.value) {
      segments.push({ key: `${serie.key}-${categoryIndex}`, fill, x: start, y: Math.min(from, to), width: largeurBarre.value, height: Math.abs(from - to) })
    } else {
      segments.push({ key: `${serie.key}-${categoryIndex}`, fill, x: Math.min(from, to), y: start, width: Math.abs(from - to), height: largeurBarre.value })
    }
  })
  return segments
}

/* ------------------------------------------------------------------ ticks */

const valueTicks = computed<CahierFigureAxisTick[]>(() => lecture.value.ticks.map((value) => ({
  key: value,
  position: positionValeur(value),
  label: formatValeur(value),
})))

const categoryTicks = computed<CahierFigureAxisTick[]>(() => categories.value.map((category, index) => ({
  key: category.key,
  position: debutBande(index) + bande.value / 2,
  label: category.label,
})))

const xTicks = computed(() => verticale.value ? categoryTicks.value : valueTicks.value)
const yTicks = computed(() => verticale.value ? valueTicks.value : categoryTicks.value)

/* --------------------------------------------------------------- libellés */

const accessibleLabel = computed(() => {
  const titre = props.model.title
  const count = categories.value.length
  return `${titre} — ${count} ${count === 1 ? 'catégorie' : 'catégories'}.`
})

function ariaCategorie(index: number): string {
  const category = categories.value[index]
  if (!category) return ''
  const parts = series.value.map((serie) => {
    const value = serie.values[index]
    const texte = value === null || value === undefined ? FIGURE_VALEUR_INDISPONIBLE_TEXT : formatValeur(value)
    return `${serie.label} : ${texte}${serie.unit ? ` ${serie.unit}` : ''}`
  })
  return `${category.label}. ${parts.join('. ')}`
}

const survolee = ref<number | null>(null)
const epinglee = ref<number | null>(null)
const selectionnee = computed(() => epinglee.value ?? survolee.value)

function activer(index: number): void {
  epinglee.value = epinglee.value === index ? null : index
  survolee.value = index
}

const lignesInfobulle = computed<readonly CahierTooltipRow[]>(() => {
  const index = selectionnee.value
  if (index === null) return []
  return series.value.map((serie) => ({
    label: serie.label,
    value: `${serie.values[index] === null || serie.values[index] === undefined ? FIGURE_VALEUR_INDISPONIBLE_TEXT : formatValeur(serie.values[index]!)}${serie.unit ? ` ${serie.unit}` : ''}`,
    tone: 'neutral' as const,
  }))
})

const ancreInfobulle = computed<CahierFigureTooltipAnchor | undefined>(() => {
  const index = selectionnee.value
  if (index === null) return undefined
  const valeurs = series.value.map((serie) => serie.values[index])
    .filter((value): value is number => value !== null && value !== undefined && Number.isFinite(value))
  const haute = Math.max(0, ...valeurs)
  const centre = debutBande(index) + bande.value / 2
  const x = verticale.value ? centre / geometry.value.width : Math.min(0.84, Math.max(0.14, positionValeur(haute) / geometry.value.width))
  const y = verticale.value ? Math.min(0.84, Math.max(0.14, positionValeur(haute) / geometry.value.height)) : centre / geometry.value.height
  return { x: `${x * 100}%`, y: `${y * 100}%` }
})

function styleHitbox(index: number): Record<string, string> {
  return verticale.value
    ? {
        left: `${(debutBande(index) / geometry.value.width) * 100}%`,
        top: `${(plotTop.value / geometry.value.height) * 100}%`,
        width: `${(bande.value / geometry.value.width) * 100}%`,
        height: `${(plotHeight.value / geometry.value.height) * 100}%`,
      }
    : {
        left: `${(plotLeft.value / geometry.value.width) * 100}%`,
        top: `${(debutBande(index) / geometry.value.height) * 100}%`,
        width: `${(plotWidth.value / geometry.value.width) * 100}%`,
        height: `${(bande.value / geometry.value.height) * 100}%`,
      }
}
</script>

<template>
  <div class="cahier-bar-figure">
    <CahierBarPlot
      v-if="categories.length && series.length && aDesValeurs"
      ref="barPlot"
      block="cahier-bar-figure"
      :geometry="geometry"
      :x-ticks="xTicks"
      :y-ticks="yTicks"
      :x-title="model.axes.x?.title"
      :y-title="model.axes.y?.title"
      :plot-label="accessibleLabel"
      :grid-direction="verticale ? 'horizontal' : 'vertical'"
    >
      <template #marks>
        <g class="cahier-bar-figure__marques">
          <!-- La piste 0–100 % : un fond discret sous chaque barre, jamais une valeur. -->
          <template v-if="lecture.track">
            <rect
              v-for="(category, index) in categories"
              :key="`piste-${category.key}`"
              class="cahier-bar-figure__piste"
              :x="verticale ? debutBande(index) + (bande - groupe) / 2 : positionValeur(0)"
              :y="verticale ? positionValeur(100) : debutBande(index) + (bande - groupe) / 2"
              :width="verticale ? groupe : positionValeur(100) - positionValeur(0)"
              :height="verticale ? positionValeur(0) - positionValeur(100) : groupe"
              aria-hidden="true"
            />
          </template>
          <template v-for="(category, index) in categories" :key="`barres-${category.key}`">
            <template v-if="lecture.seriesMode === 'empilees'">
              <rect
                v-for="segment in segmentsEmpiles(index)"
                :key="segment.key"
                class="cahier-bar-figure__segment"
                :x="segment.x"
                :y="segment.y"
                :width="segment.width"
                :height="segment.height"
                :fill="segment.fill"
                aria-hidden="true"
              />
            </template>
            <template v-else>
              <template v-for="(serie, seriesIndex) in series" :key="`${serie.key}-${category.key}`">
                <rect
                  v-if="serie.values[index] !== null && serie.values[index] !== undefined && Number.isFinite(serie.values[index]!)"
                  class="cahier-bar-figure__barre"
                  :data-serie="serie.key"
                  :data-categorie="category.key"
                  :x="rectGroupe(index, seriesIndex, serie.values[index]!).x"
                  :y="rectGroupe(index, seriesIndex, serie.values[index]!).y"
                  :width="rectGroupe(index, seriesIndex, serie.values[index]!).width"
                  :height="rectGroupe(index, seriesIndex, serie.values[index]!).height"
                  :fill="couleurSerie(seriesIndex)"
                  aria-hidden="true"
                />
              </template>
            </template>
          </template>
          <!-- Le repère saisi : une ligne droite, sa valeur écrite, jamais une comparaison. -->
          <g v-if="lecture.reference !== null" class="cahier-bar-figure__repere" aria-hidden="true">
            <line
              v-if="verticale"
              :x1="plotLeft"
              :x2="plotLeft + plotWidth"
              :y1="positionValeur(lecture.reference)"
              :y2="positionValeur(lecture.reference)"
            />
            <line
              v-else
              :x1="positionValeur(lecture.reference)"
              :x2="positionValeur(lecture.reference)"
              :y1="plotTop"
              :y2="plotTop + plotHeight"
            />
            <text
              :x="verticale ? plotLeft + plotWidth : positionValeur(lecture.reference) + 4"
              :y="verticale ? positionValeur(lecture.reference) - 4 : plotTop + 10"
              text-anchor="end"
            >{{ formatValeur(lecture.reference) }}</text>
          </g>
        </g>
      </template>
      <template #overlay>
        <div class="cahier-bar-figure__hitboxes" role="group" :aria-label="`${FIGURE_DETAILS_PAR_PREFIX} ${model.stepsAxisLabel ?? 'catégorie'}`">
          <button
            v-for="(category, index) in categories"
            :key="category.key"
            type="button"
            class="cahier-bar-figure__hitbox"
            :style="styleHitbox(index)"
            :aria-label="ariaCategorie(index)"
            @mouseenter="survolee = index"
            @mouseleave="survolee = null"
            @focus="survolee = index"
            @blur="survolee = null"
            @click="activer(index)"
          />
        </div>
        <CahierFigureTooltip
          v-if="selectionnee !== null"
          class="cahier-bar-figure__tooltip"
          :title="categories[selectionnee]?.label ?? ''"
          :rows="lignesInfobulle"
          :anchor="ancreInfobulle"
          aria-live="polite"
        />
      </template>
    </CahierBarPlot>
    <p v-else class="cahier-bar-figure__vide">{{ model.emptyText ?? FIGURE_AUCUNE_VALEUR_TEXT }}</p>
  </div>
</template>

<style scoped>
.cahier-bar-figure { display: grid; gap: var(--space-1); min-width: 0; }
.cahier-bar-figure__barre { fill-opacity: 0.82; shape-rendering: crispEdges; }
.cahier-bar-figure__segment { fill-opacity: 0.9; shape-rendering: crispEdges; }
.cahier-bar-figure__piste { fill: color-mix(in srgb, var(--cahier-theme) 10%, transparent); }
.cahier-bar-figure__repere line { stroke: var(--cahier-theme-strong); stroke-width: 1; stroke-dasharray: 4 3; }
.cahier-bar-figure__repere text { fill: var(--cahier-theme-strong); font: var(--type-figure-label); }
.cahier-bar-figure__hitboxes { position: absolute; inset: 0; }
.cahier-bar-figure__hitbox { position: absolute; display: block; margin: 0; padding: 0; border: 0; background: transparent; cursor: help; }
.cahier-bar-figure__hitbox:hover, .cahier-bar-figure__hitbox:focus-visible { outline: 1px solid color-mix(in srgb, var(--cahier-theme-strong) 34%, transparent); outline-offset: -1px; }
.cahier-bar-figure__tooltip { width: min(300px, calc(100vw - 32px)); pointer-events: none; }
.cahier-bar-figure__vide { margin: 0; color: var(--text-secondary); font: var(--type-figure-legend); }
</style>
