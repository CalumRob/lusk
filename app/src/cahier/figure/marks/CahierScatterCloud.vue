<script setup lang="ts" generic="P extends CahierScatterPoint">
/**
 * Cahier scatter cloud — a domain-neutral, zoomable and pannable point plot.
 *
 * Owns the plot mechanics only: zoom (ctrl/⌘+wheel and pinch always; plain wheel once
 * zoomed), drag pan, the fixed icon control row, keyboard inspection, hover and tooltip,
 * and the `open` event for a chosen point. Callers own every label, colour, status and
 * destination; they map their rows to points and tooltip content through props.
 */
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { RotateCcw, ZoomIn, ZoomOut } from 'lucide-vue-next'
import CahierFigureFrame from '@/fiche/prototype/CahierFigureFrame.vue'
import CahierFigureAxes from '@/fiche/prototype/CahierFigureAxes.vue'
import CahierFigureAxisLabels from '@/fiche/prototype/CahierFigureAxisLabels.vue'
import CahierFigureTooltip from '@/fiche/prototype/CahierFigureTooltip.vue'
import RepereFigure from '../repere/RepereFigure.vue'
import FlecheHorsEtendue from './FlecheHorsEtendue.vue'
import type { FigureRepereAxis } from '../repere/types'
import CahierActionButton from '@/fiche/prototype/CahierActionButton.vue'
import { formaterNombreFR } from '@/payload/selectors'
import {
  CAHIER_AXIS_TITLE_LINE_HEIGHT,
  rotatedAxisTitleRail,
  wrapRotatedAxisTitle,
} from '../cahierAxisTitle'
import { measureAxisTitle } from '../cahierAxisTitleMesure'
import {
  nearestScatterPoint,
  pointerToViewBox,
  scatterAxisTitleGeometry,
  scatterGeometry,
  scatterTooltipAnchor,
  viewBoxTransform,
  type ScatterTitleBox,
} from './cahierScatterGeometry'
import { useCahierRenderedBox } from './useCahierRenderedBox'
import type {
  CahierScatterPoint,
  CahierScatterReference,
  CahierScatterTooltipContent,
} from './cahierScatterGeometry'
import {
  extensionEtiquettesSpanAxe, extensionTraitsAxe, margeBasseFigure,
} from '../margeBasse'
import { FIGURE_RETENTER_LABEL } from '../../content'
import {
  axisTicks,
  CAHIER_SCATTER_DRAG_TOLERANCE,
  CAHIER_SCATTER_ZOOM_MAX,
  CAHIER_SCATTER_ZOOM_MIN,
  CAHIER_SCATTER_ZOOM_STEP,
  clampScatterZoom,
  panOrigin,
  scatterMaximum,
  visibleSpan,
  wheelZoomFactor,
  zoomOrigin,
} from './cahierScatterViewport'

const props = withDefaults(defineProps<{
  points: readonly P[]
  /** Stable id base to keep SVG ids unique across figures/apps. */
  uid?: string
  /** Actual SVG drawing height. */
  plotHeight?: number
  title: string
  xTitle: string
  yTitle: string
  /** Tooltip content for an inspected point; the caller owns the wording and rows. */
  describe: (point: P) => CahierScatterTooltipContent
  /** Reference lines at data values, drawn clipped to the plot. */
  references?: readonly CahierScatterReference[]
  /** Les repères par axe (#1369 r15) : une ligne par emplacement présent, au-dessus des points. */
  reperes?: { x?: { axis: FigureRepereAxis; value: number; label?: string } | null; y?: { axis: FigureRepereAxis; value: number; label?: string } | null } | null
  /** Text drawn beside the first focal point; null draws none. */
  focalText?: string | null
  /** Values the full-view domain must contain. */
  domainValues: readonly number[]
  /** Optional separate full-view maxima and minima; by default both axes start at 0. */
  xMinimum?: number
  xMaximum?: number
  yMinimum?: number
  yMaximum?: number
  /** A change resets zoom and the inspected point (for example, a different view). */
  domainKey?: unknown
  /** DOM id of the scrollable region; callers reference it from their own controls. */
  regionId: string
  /** Accessible summary of the plot, composed by the caller. */
  plotLabel: string
  emptyText?: string
  /** True while the caller's reads are still settling; never shows the empty message then. */
  loading?: boolean
  loadingText?: string
  /** The read error; shown instead of the empty message, because the result is unknown. */
  errorText?: string
  /** Relance les lectures en échec, à côté du message d'erreur (#1653 round 3). */
  onReessayer?: () => void
  /** Accessible name of the in-plot control group, owned by the caller's content. */
  controlsLabel: string
  /** Formats one tick; the default is fr-FR with `digits` decimals. */
  formatTick?: (value: number, digits: number) => string
  /** Formats one X-axis tick (#1611); defaults to `formatTick`. */
  formatXTick?: (value: number, digits: number) => string
  /** Formats one Y-axis tick (#1611); defaults to `formatTick`. */
  formatYTick?: (value: number, digits: number) => string
  /** Graduations of X/Y axis shown (#1611) ; default true. */
  xTicksVisible?: boolean
  yTicksVisible?: boolean
  /** Labels of X/Y axis shown (#1611) ; default true. */
  xLabelsVisible?: boolean
  yLabelsVisible?: boolean
  /** Smallest nice-number step for the full-view maximum. */
  domainStep?: number
  /**
   * Comptes hors étendue du modèle, par axe et côté (#1612 retour) : les
   * flèches se lisent ici, jamais recalculées depuis les points — dialogue
   * et tracé ne peuvent pas diverger.
   */
  horsEtendue?: { x?: { bas: number; haut: number }; y?: { bas: number; haut: number } }
}>(), {
  references: () => [],
  reperes: null,
  focalText: null,
  domainKey: undefined,
  emptyText: '',
  loading: false,
  loadingText: '',
  errorText: '',
  formatTick: (value: number, digits: number) => formaterNombreFR(value, digits),
  formatXTick: undefined,
  formatYTick: undefined,
  xTicksVisible: true,
  yTicksVisible: true,
  xLabelsVisible: true,
  yLabelsVisible: true,
  domainStep: 5,
})
const emit = defineEmits<{ open: [key: string]; geometry: [box: ScatterTitleBox] }>()

const scrollport = ref<HTMLElement | null>(null)
const plot = ref<HTMLElement | null>(null)
const svg = ref<SVGSVGElement | null>(null)
/** Boîte rendue du SVG et `preserveAspectRatio` : source unique du pointage et de l'infobulle (#1482). */
const boiteSvg = useCahierRenderedBox(svg)
const renderedWidth = ref(440)
const scrollLeft = ref(0)
const viewportWidth = ref(440)
const maxScroll = ref(0)
const localUid = (props.uid as string | undefined) || ('scatter-' + Math.random().toString(36).slice(2, 10))
const tooltipId = `cahier-scatter-tooltip-${localUid}`
const clipId = `cahier-scatter-clip-${localUid}`
const clipMarqueursId = `cahier-scatter-clip-marqueurs-${localUid}`
const selectedKey = ref<string | null>(null)
const pinnedKey = ref<string | null>(null)
const zoom = ref(CAHIER_SCATTER_ZOOM_MIN)
const originX = ref(0)
const originY = ref(0)
const zoomed = computed(() => zoom.value > CAHIER_SCATTER_ZOOM_MIN)
const scrollable = computed(() => maxScroll.value > 1 || zoomed.value)
let observer: ResizeObserver | undefined
let drag: { id: number; startX: number; startY: number; x: number; y: number; moved: boolean } | null = null

onMounted(() => {
  observer = new ResizeObserver(() => {
    if (plot.value?.clientWidth) renderedWidth.value = plot.value.clientWidth
    syncScroll()
  })
  if (plot.value) observer.observe(plot.value)
  if (scrollport.value) observer.observe(scrollport.value)
})
onBeforeUnmount(() => observer?.disconnect())

/**
 * La marge basse du nuage (#1613 round 3) : elle épouse ce qui vit sous
 * l'axe X — les spans de graduations quand ils sont affichés, les traits
 * sinon, la garde seule quand tout est masqué.
 */
const margeBasse = computed(() => margeBasseFigure(
  props.xLabelsVisible
    ? extensionEtiquettesSpanAxe()
    : props.xTicksVisible
      ? extensionTraitsAxe()
      : 0,
))
const baseGeometry = computed(() => scatterGeometry(renderedWidth.value, props.plotHeight, margeBasse.value))
const plotHeight = computed(() => baseGeometry.value.height - baseGeometry.value.margin.top - baseGeometry.value.margin.bottom)

const yTitleLayout = computed(() => wrapRotatedAxisTitle(
  props.yTitle,
  Math.max(1, plotHeight.value - 12),
  measureAxisTitle,
  CAHIER_AXIS_TITLE_LINE_HEIGHT,
))

const geometry = computed(() => {
  const base = baseGeometry.value
  const left = Math.max(base.margin.left, rotatedAxisTitleRail(yTitleLayout.value, base.margin.left))
  return {
    ...base,
    margin: { ...base.margin, left: Math.min(left, base.width - base.margin.right - 40) },
  }
})
const plotWidth = computed(() => geometry.value.width - geometry.value.margin.left - geometry.value.margin.right)
/**
 * Débordement maximal d'un marqueur (focal : rayon 6 + trait 3/2 = 7,5) : les
 * marqueurs se clipent au tracé élargi de ce marge, borné au viewBox — un
 * point aux bornes du domaine reste entier sans changer ni domaine ni ticks.
 */
const MARQUEUR_DEBORDEMENT = 8
const clipMarqueursRect = computed(() => {
  const { margin, width, height } = geometry.value
  const x = Math.max(0, margin.left - MARQUEUR_DEBORDEMENT)
  const y = Math.max(0, margin.top - MARQUEUR_DEBORDEMENT)
  const droite = Math.min(width, width - margin.right + MARQUEUR_DEBORDEMENT)
  const bas = Math.min(height, height - margin.bottom + MARQUEUR_DEBORDEMENT)
  return { x, y, width: droite - x, height: bas - y }
})
/** La boîte du titre Y suit la géométrie réelle du cadre (largeur mesurée, hauteur, titre). */
const titleBox = computed<ScatterTitleBox>(() => scatterAxisTitleGeometry(geometry.value.height, geometry.value.margin.bottom))
watch(titleBox, (box) => emit('geometry', box), { flush: 'post' })
onMounted(() => emit('geometry', titleBox.value))
const focalPoint = computed(() => props.points.find((point) => point.isFocal) ?? null)
// Le focal hors étendue n'a ni anneau ni étiquette : même loi que les autres points.
const focalPlot = computed(() => plotted.value.find((entry) => entry.point.isFocal && entry.inside && entry.etendue) ?? null)
const minimumX = computed(() => props.xMinimum ?? 0)
const minimumY = computed(() => props.yMinimum ?? 0)
const maximumX = computed(() => props.xMaximum ?? scatterMaximum(props.domainValues, props.domainStep, props.domainStep))
const maximumY = computed(() => props.yMaximum ?? scatterMaximum(props.domainValues, props.domainStep, props.domainStep))
const rangeX = computed(() => maximumX.value - minimumX.value > 0 ? maximumX.value - minimumX.value : 1)
const rangeY = computed(() => maximumY.value - minimumY.value > 0 ? maximumY.value - minimumY.value : 1)
const spanX = computed(() => visibleSpan(rangeX.value, zoom.value))
const spanY = computed(() => visibleSpan(rangeY.value, zoom.value))
watch(() => [props.domainKey, minimumX.value, maximumX.value, minimumY.value, maximumY.value], () => {
  selectedKey.value = pinnedKey.value = null
  resetZoom()
  scrollport.value?.scrollTo({ left: 0 })
})
const x = (value: number) => geometry.value.margin.left +
  ((value - minimumX.value) - originX.value) / spanX.value * plotWidth.value
const y = (value: number) => geometry.value.height - geometry.value.margin.bottom -
  ((value - minimumY.value) - originY.value) / spanY.value * plotHeight.value
const plotted = computed(() => props.points.map((point) => {
  const px = x(point.x)
  const py = y(point.y)
  const inside = px >= geometry.value.margin.left && px <= geometry.value.width - geometry.value.margin.right
    && py >= geometry.value.margin.top && py <= geometry.value.height - geometry.value.margin.bottom
  // Hors du domaine dessiné : le modèle l'a décidé (`horsEtendue` du point,
  // posé par l'hôte depuis le modèle composé) — jamais dessiné, zoom ou pas.
  // Le nuage ne recalcule aucune comparaison de bornes (#1612 retour).
  const etendue = !point.horsEtendue
  return { point, x: px, y: py, inside, etendue }
}))
const pointsDessines = computed(() => plotted.value.filter((entry) => entry.etendue))
/** Les flèches d'Étendue (#1612 retour) : lues du compte du modèle, par côté. */
const flechesEtendue = computed(() => {
  const { margin, width, height } = geometry.value
  const milieuX = margin.left + plotWidth.value / 2
  const milieuY = margin.top + plotHeight.value / 2
  const fleches: Array<{ axe: 'x' | 'y'; cote: 'min' | 'max'; x: number; y: number; direction: 'haut' | 'bas' | 'gauche' | 'droite' }> = []
  const horsX = props.horsEtendue?.x
  const horsY = props.horsEtendue?.y
  if (horsX?.bas) {
    fleches.push({ axe: 'x', cote: 'min', x: margin.left, y: milieuY, direction: 'gauche' })
  }
  if (horsX?.haut) {
    fleches.push({ axe: 'x', cote: 'max', x: width - margin.right, y: milieuY, direction: 'droite' })
  }
  if (horsY?.bas) {
    fleches.push({ axe: 'y', cote: 'min', x: milieuX, y: height - margin.bottom, direction: 'bas' })
  }
  if (horsY?.haut) {
    fleches.push({ axe: 'y', cote: 'max', x: milieuX, y: margin.top, direction: 'haut' })
  }
  return fleches
})
const formatX = (value: number, digits: number): string =>
  (props.formatXTick ?? props.formatTick)(value, digits)
const formatY = (value: number, digits: number): string =>
  (props.formatYTick ?? props.formatTick)(value, digits)
const xTicks = computed(() => axisTicks(originX.value, spanX.value, rangeX.value)
  .map((tick) => {
    const value = minimumX.value + tick.value
    return { key: value, position: x(value), label: formatX(value, tick.digits) }
  }))
const yTicks = computed(() => axisTicks(originY.value, spanY.value, rangeY.value)
  .map((tick) => {
    const value = minimumY.value + tick.value
    return { key: value, position: y(value), label: formatY(value, tick.digits) }
  }))
const xTicksCadre = computed(() => (props.xTicksVisible ? xTicks.value : []))
const yTicksCadre = computed(() => (props.yTicksVisible ? yTicks.value : []))
const xTicksEtiquettes = computed(() => (props.xLabelsVisible ? xTicks.value : []))
const yTicksEtiquettes = computed(() => (props.yLabelsVisible ? yTicks.value : []))

const activePlot = computed(() => plotted.value.find((plot) => plot.point.key === selectedKey.value) ?? null)
const active = computed(() => activePlot.value?.point ?? null)
const content = computed(() => active.value ? props.describe(active.value) : null)

const tooltipAnchor = computed(() => {
  if (!activePlot.value) return { x: '50%', y: '8px', above: false }
  const boite = boiteSvg.lireBoite()
  return scatterTooltipAnchor(
    { x: activePlot.value.x, y: activePlot.value.y },
    geometry.value,
    viewportWidth.value,
    scrollLeft.value,
    { width: boite?.width, height: boite?.height, preserveAspectRatio: boiteSvg.preserveAspectRatio() },
  )
})

const focalLabel = computed(() => {
  const point = focalPoint.value
  if (!point || point.horsEtendue) return null
  const px = x(point.x)
  const py = y(point.y)
  const { margin, width, height } = geometry.value
  if (px < margin.left || px > width - margin.right || py < margin.top || py > height - margin.bottom) return null
  const anchorEnd = px > width - margin.right - 100
  const below = py < margin.top + 18
  return {
    x: px + (anchorEnd ? -8 : 8),
    y: py + (below ? 16 : -8),
    anchor: anchorEnd ? 'end' : 'start',
  }
})

/** Reference line geometry: `x` references are vertical, `y` references horizontal. */
function referenceLine(reference: CahierScatterReference) {
  const { margin, width, height } = geometry.value
  return reference.axis === 'x'
    ? { x1: x(reference.value), x2: x(reference.value), y1: margin.top, y2: height - margin.bottom }
    : { x1: margin.left, x2: width - margin.right, y1: y(reference.value), y2: y(reference.value) }
}

function clampUnit(value: number): number {
  return Math.min(1, Math.max(0, value))
}
/** Cursor position as fractions of the plot: fx from the left, fy from the bottom. */
function plotFraction(event: { clientX: number; clientY: number }): { fx: number; fy: number } {
  const box = boiteSvg.lireBoite()
  const point = box ? pointerToViewBox(event, box, geometry.value, boiteSvg.preserveAspectRatio()) : null
  if (!point) return { fx: 0.5, fy: 0.5 }
  return {
    fx: clampUnit((point.x - geometry.value.margin.left) / plotWidth.value),
    fy: clampUnit((geometry.value.height - geometry.value.margin.bottom - point.y) / plotHeight.value),
  }
}
function pointAtPointer(event: PointerEvent): P | null {
  const box = boiteSvg.lireBoite()
  const preserveAspectRatio = boiteSvg.preserveAspectRatio()
  const point = box ? pointerToViewBox(event, box, geometry.value, preserveAspectRatio) : null
  if (!box || !point) return null
  // La tolérance de 24 px CSS reste exprimée en unités du viewBox (échelle uniforme meet/slice ;
  // pour `none`, l'échelle la plus grande garde un rayon CSS au plus de 24 px).
  const transform = viewBoxTransform(box, geometry.value, preserveAspectRatio)
  const tolerance = 24 / Math.max(transform.scaleX, transform.scaleY)
  const candidates = plotted.value.filter((plot) => plot.inside && plot.etendue)
  return nearestScatterPoint(candidates, point.x, point.y, tolerance)?.point ?? null
}

/** Zoom to `next`, keeping the data under the anchor fractions fixed. Returns whether it changed. */
function setZoom(next: number, fx = 0.5, fy = 0.5): boolean {
  const target = clampScatterZoom(next)
  if (target === zoom.value) return false
  originX.value = zoomOrigin(originX.value, rangeX.value, zoom.value, target, fx)
  originY.value = zoomOrigin(originY.value, rangeY.value, zoom.value, target, fy)
  zoom.value = target
  return true
}
function zoomIn(): void { setZoom(zoom.value * CAHIER_SCATTER_ZOOM_STEP) }
function zoomOut(): void { setZoom(zoom.value / CAHIER_SCATTER_ZOOM_STEP) }
function resetZoom(): void {
  zoom.value = CAHIER_SCATTER_ZOOM_MIN
  originX.value = 0
  originY.value = 0
}
/** Shift the zoomed window by pixels of the plot (positive x: content moves right). */
function panBy(pixelsX: number, pixelsY: number): void {
  if (!zoomed.value) return
  originX.value = panOrigin(originX.value, rangeX.value, spanX.value, pixelsX, plotWidth.value)
  originY.value = panOrigin(originY.value, rangeY.value, spanY.value, pixelsY, plotHeight.value, true)
}
function onWheel(event: WheelEvent): void {
  const pinch = event.ctrlKey || event.metaKey
  if (!pinch && !zoomed.value) return
  const { fx, fy } = plotFraction(event)
  const changed = setZoom(zoom.value * wheelZoomFactor(event.deltaY, event.deltaMode), fx, fy)
  if (pinch || changed) event.preventDefault()
}
function onPointerDown(event: PointerEvent): void {
  if (event.button !== 0) return
  drag = { id: event.pointerId, startX: event.clientX, startY: event.clientY, x: event.clientX, y: event.clientY, moved: false }
  ;(event.currentTarget as Element).setPointerCapture?.(event.pointerId)
}
function onPointerMove(event: PointerEvent): void {
  if (drag !== null && drag.id === event.pointerId) {
    if (!drag.moved && Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) > CAHIER_SCATTER_DRAG_TOLERANCE) {
      drag.moved = true
    }
    if (drag.moved) {
      const box = boiteSvg.lireBoite()
      const transform = box ? viewBoxTransform(box, geometry.value, boiteSvg.preserveAspectRatio()) : null
      if (transform && transform.scaleX && transform.scaleY) {
        panBy(
          (event.clientX - drag.x) / transform.scaleX,
          (event.clientY - drag.y) / transform.scaleY,
        )
      }
      drag.x = event.clientX
      drag.y = event.clientY
      return
    }
  }
  if (event.pointerType !== 'mouse') return
  selectedKey.value = pointAtPointer(event)?.key ?? null
  pinnedKey.value = null
}
function onPointerUp(event: PointerEvent): void {
  if (drag !== null && drag.id === event.pointerId) {
    const moved = drag.moved
    drag = null
    if (moved) return
  }
  const point = pointAtPointer(event)
  selectedKey.value = point?.key ?? null
  pinnedKey.value = point?.key ?? null
  if (point) emit('open', point.key)
}
function onPointerCancel(event: PointerEvent): void {
  if (drag !== null && drag.id === event.pointerId) drag = null
}
function onPointerLeave(): void {
  if (pinnedKey.value === null) selectedKey.value = null
}
function syncScroll(): void {
  if (!scrollport.value?.clientWidth) return
  scrollLeft.value = scrollport.value.scrollLeft
  viewportWidth.value = scrollport.value.clientWidth
  maxScroll.value = scrollport.value.scrollWidth - viewportWidth.value
}
/** Pan buttons and keys: the zoomed window when zoomed, otherwise the horizontal overflow. */
function pan(direction: -1 | 1): void {
  if (zoomed.value) {
    panBy(-direction * plotWidth.value / 4, 0)
    return
  }
  if (direction < 0 ? scrollLeft.value <= 1 : scrollLeft.value >= maxScroll.value - 1) return
  scrollport.value?.scrollBy({ left: direction * Math.max(48, viewportWidth.value * 0.4) })
}
function onScrollKeydown(event: KeyboardEvent): void {
  if (!scrollable.value || (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight')) return
  event.preventDefault()
  pan(event.key === 'ArrowRight' ? 1 : -1)
}
function revealSelected(): void {
  const frame = scrollport.value
  const point = activePlot.value
  if (!frame || !point || !frame.clientWidth) return
  const margin = 16
  if (point.x < frame.scrollLeft + margin) frame.scrollLeft = point.x - margin
  if (point.x > frame.scrollLeft + frame.clientWidth - margin) frame.scrollLeft = point.x - frame.clientWidth + margin
  syncScroll()
}
function onFocus(event: FocusEvent): void {
  if (selectedKey.value === null) {
    const focalDessine = focalPoint.value && plotted.value.some((entry) => entry.point.key === focalPoint.value!.key && entry.etendue)
      ? focalPoint.value
      : null
    selectedKey.value = focalDessine?.key ?? pointsDessines.value[0]?.point.key ?? null
  }
  if ((event.currentTarget as SVGSVGElement).matches(':focus-visible')) revealSelected()
}
function onBlur(): void {
  if (pinnedKey.value === null) selectedKey.value = null
}
function cycle(delta: number): void {
  const liste = pointsDessines.value.map((entry) => entry.point)
  if (!liste.length) return
  const current = liste.findIndex((point) => point.key === selectedKey.value)
  const index = (current + delta + liste.length) % liste.length
  selectedKey.value = liste[index]!.key
  pinnedKey.value = null
}
function onKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape') {
    selectedKey.value = null
    pinnedKey.value = null
    return
  }
  if (event.key === 'Enter') {
    if (active.value) {
      event.preventDefault()
      emit('open', active.value.key)
    }
    return
  }
  if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return
  event.preventDefault()
  cycle(event.key === 'ArrowRight' ? 1 : -1)
  revealSelected()
}
/** Ring and selection stroke as inline style, so the selected point's ink outline wins. */
function pointStyle(point: P, selected: boolean): Record<string, string> | undefined {
  if (selected) return { stroke: 'var(--ink)', strokeWidth: '2' }
  return point.ring ? { stroke: point.ring, strokeWidth: '1.6' } : undefined
}
</script>

<template>
  <figure class="cahier-scatter-cloud">
    <figcaption v-if="title" class="cahier-figure-title">{{ title }}</figcaption>
    <slot name="header" />
    <!-- « non tracés » n'est plus affiché ; le vide honnête attend la fin des lectures. -->
    <p v-if="!points.length" class="cahier-scatter-empty"
      :role="errorText ? 'alert' : loading ? 'status' : undefined">
      {{ errorText || (loading ? loadingText : emptyText) }}
      <button v-if="errorText && onReessayer" type="button" class="cahier-scatter-reessayer" @click="onReessayer()">{{ FIGURE_RETENTER_LABEL }}</button>
    </p>
    <div :id="regionId" ref="scrollport" class="cahier-scatter-scroll" role="region" :tabindex="scrollable ? 0 : -1"
      :aria-label="scrollable ? 'Graphique défilant : flèches gauche et droite pour faire défiler' : 'Graphique'"
      @scroll.passive="syncScroll" @keydown.self="onScrollKeydown">
    <CahierFigureFrame
      :x-title="xTitle"
      :y-title="yTitle"
      :y-title-lines="yTitleLayout.lines"
      :y-title-width="Math.round(yTitleLayout.titleWidth)"
      :y-title-thickness="yTitleLayout.thickness"
      :geometry="geometry"
      size="standard"
    >
      <template v-if="$slots['y-title']" #y-title="slotProps">
        <slot name="y-title" v-bind="slotProps" />
      </template>
      <template #plot>
        <div ref="plot" class="cahier-scatter-plot" :style="{ aspectRatio: `${geometry.width} / ${geometry.height}` }">
          <!-- The figure's controls sit inside the plot, top right; the caller's
               settings button shares the row and the figure fades the row out. -->
          <div class="cahier-scatter-tools" role="group" :aria-label="controlsLabel">
            <slot name="controls" />
            <CahierActionButton class="cahier-scatter-tool" aria-label="Dézoomer" title="Dézoomer"
              :disabled="!zoomed" @click="zoomOut">
              <ZoomOut />
            </CahierActionButton>
            <CahierActionButton class="cahier-scatter-tool" aria-label="Zoomer" title="Zoomer"
              :disabled="zoom >= CAHIER_SCATTER_ZOOM_MAX" @click="zoomIn">
              <ZoomIn />
            </CahierActionButton>
            <CahierActionButton class="cahier-scatter-tool" aria-label="Réinitialiser le zoom" title="Réinitialiser le zoom"
              :disabled="!zoomed" @click="resetZoom">
              <RotateCcw />
            </CahierActionButton>
          </div>
          <svg
            ref="svg"
            class="cahier-scatter-svg"
            :class="{ 'is-zoomed': zoomed }"
            :viewBox="`0 0 ${geometry.width} ${geometry.height}`"
            role="img"
            tabindex="0"
            :aria-label="plotLabel"
            :aria-describedby="active ? tooltipId : undefined"
            @keydown="onKeydown"
            @focus="onFocus"
            @blur="onBlur"
            @wheel="onWheel"
            @pointerdown="onPointerDown"
            @pointermove="onPointerMove"
            @pointerup="onPointerUp"
            @pointercancel="onPointerCancel"
            @pointerleave="onPointerLeave"
          >
            <defs>
              <clipPath :id="clipId">
                <rect :x="geometry.margin.left" :y="geometry.margin.top" :width="plotWidth" :height="plotHeight" />
              </clipPath>
              <clipPath :id="clipMarqueursId">
                <rect :x="clipMarqueursRect.x" :y="clipMarqueursRect.y" :width="clipMarqueursRect.width" :height="clipMarqueursRect.height" />
              </clipPath>
            </defs>
            <CahierFigureAxes :geometry="geometry" :x-ticks="xTicksCadre" :y-ticks="yTicksCadre" :show-labels="false" />
            <g :clip-path="`url(#${clipId})`">
              <g v-if="references.length" class="cahier-scatter-references" aria-hidden="true">
                <line v-for="(reference, index) in references" :key="index" v-bind="referenceLine(reference)" />
              </g>
            </g>
            <g :clip-path="`url(#${clipMarqueursId})`">
              <g class="cahier-scatter-points" aria-hidden="true">
                <circle
                  v-for="plotPoint in pointsDessines"
                  :key="plotPoint.point.key"
                  :cx="plotPoint.x"
                  :cy="plotPoint.y"
                  r="4"
                  :fill="plotPoint.point.fill"
                  :style="pointStyle(plotPoint.point, selectedKey === plotPoint.point.key)"
                  :class="{ 'is-selected': selectedKey === plotPoint.point.key, 'is-solid': plotPoint.point.solid, 'is-ringed': !!plotPoint.point.ring }"
                />
              </g>
              <g v-if="focalPlot" class="cahier-scatter-focal-overlay" aria-hidden="true">
                <circle
                  :cx="focalPlot.x" :cy="focalPlot.y" r="6"
                  :style="focalPlot.point.fill ? { fill: focalPlot.point.fill } : undefined"
                  :data-fill="focalPlot.point.fill ?? ''"
                />
              </g>
            </g>
            <!-- Repère hors du domaine pleine vue (Étendue auteur comprise) :
                 pas dessiné, surtout pas plaqué au bord comme s'il valait la
                 borne (#1612 retour). Dans le domaine mais hors de la fenêtre
                 zoomée, `RepereFigure` le plaque toujours au bord visible. -->
            <g :clip-path="`url(#${clipId})`">
              <RepereFigure
                v-if="reperes?.y && reperes.y.value >= minimumY && reperes.y.value <= maximumY"
                axis="y"
                :at="y(reperes.y.value)"
                :label="reperes.y.label"
                :plot="{ left: geometry.margin.left, top: geometry.margin.top, right: geometry.width - geometry.margin.right, bottom: geometry.height - geometry.margin.bottom }"
              />
              <RepereFigure
                v-if="reperes?.x && reperes.x.value >= minimumX && reperes.x.value <= maximumX"
                axis="x"
                :at="x(reperes.x.value)"
                :label="reperes.x.label"
                :plot="{ left: geometry.margin.left, top: geometry.margin.top, right: geometry.width - geometry.margin.right, bottom: geometry.height - geometry.margin.bottom }"
              />
            </g>
            <FlecheHorsEtendue
              v-for="fleche in flechesEtendue"
              :key="`${fleche.axe}-${fleche.cote}`"
              v-bind="fleche"
            />
            <text
              v-if="focalLabel && focalText"
              class="cahier-scatter-focal-label"
              :x="focalLabel.x"
              :y="focalLabel.y"
              :text-anchor="focalLabel.anchor"
            >{{ focalText }}</text>
          </svg>
          <CahierFigureAxisLabels :geometry="geometry" :x-ticks="xTicksEtiquettes" :y-ticks="yTicksEtiquettes" />
          <CahierFigureTooltip
            v-if="content"
            :id="tooltipId"
            class="cahier-figure-tooltip--chart cahier-scatter-tooltip"
            :class="{ 'is-above': tooltipAnchor.above }"
            :style="{ pointerEvents: 'none' }"
            :title="content.title"
            :subtitle="content.subtitle"
            :anchor="{ x: tooltipAnchor.x, y: tooltipAnchor.y, above: tooltipAnchor.above }"
            aria-live="polite"
            :rows="content.rows"
          />
        </div>
      </template>
    </CahierFigureFrame>
    </div>
    <slot name="footer" />
  </figure>
</template>

<style scoped>
.cahier-scatter-cloud { min-width: 0; margin: 0; }
.cahier-scatter-tools {
  position: absolute;
  top: var(--space-1);
  right: var(--space-1);
  z-index: 2;
  display: flex;
  flex-wrap: nowrap;
  align-items: center;
  gap: var(--space-1);
}
.cahier-scatter-tools .cahier-scatter-tool { display: inline-grid; place-items: center; flex: none; min-inline-size: var(--space-8); min-block-size: var(--space-8); padding: 0; }
.cahier-scatter-tools .cahier-scatter-tool svg { inline-size: 1.25em; block-size: 1.25em; }
.cahier-scatter-scroll { overflow-x: auto; }
.cahier-scatter-scroll > .cahier-figure-frame { min-inline-size: 0; width: 100%; }
.cahier-scatter-empty { margin: 0; color: var(--cahier-default); font: 500 var(--text-source-stamp-size)/1.4 var(--font-metadata); letter-spacing: var(--text-caption-tracking); overflow-wrap: anywhere; }
.cahier-scatter-empty[role="alert"] { color: var(--red); }
.cahier-scatter-reessayer {
  border: 0;
  background: transparent;
  padding: 0;
  color: var(--accent-primary);
  font: inherit;
  text-decoration: underline;
  cursor: pointer;
}
.cahier-scatter-reessayer:hover { color: var(--accent-hover); }
.cahier-scatter-reessayer:focus-visible { outline: 2px solid var(--accent-primary); outline-offset: 2px; }
.cahier-scatter-plot { position: relative; width: 100%; -webkit-tap-highlight-color: transparent; }
.cahier-scatter-svg { display: block; width: 100%; height: 100%; overflow: visible; cursor: pointer; user-select: none; -webkit-tap-highlight-color: transparent; }
.cahier-scatter-svg.is-zoomed { cursor: grab; touch-action: none; }
.cahier-scatter-svg.is-zoomed:active { cursor: grabbing; }
.cahier-scatter-scroll:focus-visible,
.cahier-scatter-svg:focus-visible { outline: var(--focus-ring); outline-offset: -2px; }
.cahier-scatter-references line { stroke: var(--ink); stroke-width: 1.8; stroke-dasharray: 7 5; opacity: .85; }
.cahier-scatter-points circle { opacity: .78; }
.cahier-scatter-points circle.is-solid { opacity: 1; }
.cahier-scatter-points circle.is-selected { opacity: 1; stroke: var(--ink); stroke-width: 2; }
/* Le repère focal est peint APRÈS le nuage, au-dessus : inerte, il ne change
   ni l'ordre DOM ni l'interaction des points. */
.cahier-scatter-focal-overlay { pointer-events: none; }
/* Le focal garde SA teinte (échelle, catégorie ou défaut de l'hôte), jamais
   l'accent à la place : l'anneau accent, le rayon et le libellé le signalent. */
.cahier-scatter-focal-overlay circle { fill: var(--cahier-figure-mark-color, var(--accent-primary)); stroke: var(--accent-primary); stroke-width: 3; opacity: 1; }
.cahier-scatter-focal-label { fill: var(--ink); stroke: var(--paper); stroke-width: 3px; paint-order: stroke; font: var(--type-figure-label); letter-spacing: normal; pointer-events: none; }
.cahier-scatter-tooltip.is-above { transform: translate(-50%, -100%); }
</style>
<style>
@import "@/fiche/prototype/cahierEvidenceSource.css";
</style>
