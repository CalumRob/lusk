<script setup lang="ts">
/**
 * Le dessin en anneaux partagé de l'Anneau (#1575), repris du prototype HLM
 * (#1039) et généralisé de deux bandes codées en dur à 1–3 bandes
 * concentriques, plus l'arrangement « côte à côte ».
 *
 * Neutre du domaine : la marque prépare les anneaux, les parts, leurs
 * couleurs, leurs légendes et la lecture d'infobulle ; ce composant ne fait
 * que dessiner et lire au pointeur / clavier. Le survol et le focus sont
 * décidés géométriquement sur une seule surface transparente : les arcs peints
 * ne prennent aucun événement de pointeur et ne changent jamais de taille ni
 * de contour au survol, la zone de visée ne peut donc pas clignoter. La
 * dernière part survolée reste mise en avant quand le pointeur traverse un
 * espace entre deux anneaux, et l'infobulle suit le pointeur (jamais épinglée),
 * sans événements de pointeur.
 */
import { computed, ref, useId } from 'vue'
import type { CahierFigureTooltipAnchor, FigureLegendEntry } from '@/fiche/cahierFigureGrammaire'
import { cahierChartTooltipXShare } from '@/fiche/cahierFigureGrammaire'
import CahierFigureLegend from '@/fiche/prototype/CahierFigureLegend.vue'
import CahierFigureTooltip from '@/fiche/prototype/CahierFigureTooltip.vue'
import {
  FIGURE_ANNEAU_LEGENDE_ANNEAUX_LABEL, FIGURE_ANNEAU_LEGENDE_PARTS_LABEL,
  figureDonutPartAriaLabel, figurePourcentageLabel,
} from '@/cahier/content'
import {
  CAHIER_DONUT_DIM_OPACITY,
  type CahierDonutLegend, type CahierDonutReading, type CahierDonutRing,
} from './cahierDonut'

const props = withDefaults(defineProps<{
  title: string
  /** Les anneaux dessinés, dans l'ordre (intérieur d'abord en concentrique). */
  rings: readonly CahierDonutRing[]
  /** L'infobulle d'une part, désignée par sa clé partagée entre anneaux. */
  describe: (partKey: string) => CahierDonutReading | null
  /** Légendes déjà préparées par la marque ; sinon construites depuis les anneaux. */
  legends?: readonly CahierDonutLegend[]
  legendLabel?: string
  ringLegendLabel?: string
  /** Diamètre maximal rendu, en longueur CSS. Défaut du composant : 19rem. */
  size?: string
  /** Anneaux concentriques (défaut, 3 au plus) ou côte à côte (sans plafond). */
  disposition?: 'concentriques' | 'cote-a-cote'
  /** La toile de l'Atelier : les parts sont sélectionnables au clic / clavier. */
  selectable?: boolean
  /** Les clés des parts sélectionnées dans la toile (clé propre de l'arc). */
  selectedKeys?: readonly string[]
}>(), {
  disposition: 'concentriques',
  selectable: false,
  selectedKeys: () => [],
})

const emit = defineEmits<{
  selectSegment: [key: string, modifs: { ctrl: boolean; shift: boolean }]
  toucheSegment: [key: string, touche: ' ' | 'Enter' | 'ArrowUp' | 'ArrowDown', modifs: { shift: boolean }]
  clicAilleurs: []
  geometry: [box: { width: number; height: number }]
}>()

/** Instance-unique id prefix: two charts with the same title must not collide on one page. */
const instanceId = useId()

const VIEW = 260
const CENTER = 130
/**
 * Les bandes en unités viewBox, intérieures d'abord. À deux anneaux, les bandes
 * du prototype sont gardées telles quelles (fines, écart de 10, bord extérieur
 * à 124) ; à un ou trois anneaux, même épaisseur et même bord extérieur.
 */
const BANDES: Record<1 | 2 | 3, readonly (readonly [number, number])[]> = {
  1: [[94, 124]],
  2: [[58, 88], [98, 124]],
  3: [[26, 52], [62, 88], [98, 124]],
}
const TAU = 2 * Math.PI
const INK = 'var(--ink, var(--editorial-ink))'

interface Arc {
  id: string
  uniqueKey: string
  zoneIndex: number
  bandIndex: number
  ringIndex: number
  ringKey: string
  ringLabel: string
  key: string
  emphasisKey: string
  label: string
  color: string
  start: number
  end: number
  d: string
  mid: { x: number; y: number }
  share: number
  dimmed: boolean
  ariaLabel: string
}

interface ZoneTrack {
  key: string
  d: string
}

interface Zone {
  index: number
  key: string
  bands: readonly (readonly [number, number])[]
  arcs: Arc[]
  tracks: ZoneTrack[]
}

/** Annular sector from angle a0 to a1 (radians, clockwise from 12 o'clock). */
function sectorPath(r0: number, r1: number, a0: number, a1: number): string {
  const sweep = Math.min(a1 - a0, TAU - 1e-4)
  const large = sweep > Math.PI ? 1 : 0
  const at = (r: number, a: number) => `${(CENTER + r * Math.sin(a)).toFixed(2)},${(CENTER - r * Math.cos(a)).toFixed(2)}`
  return `M${at(r1, a0)} A${r1},${r1} 0 ${large} 1 ${at(r1, a0 + sweep)} L${at(r0, a0 + sweep)} A${r0},${r0} 0 ${large} 0 ${at(r0, a0)} Z`
}

const percent = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 })

function arcsDeZone(
  zoneIndex: number,
  zoneKey: string,
  ring: CahierDonutRing,
  ringIndex: number,
  bandIndex: number,
  band: readonly [number, number],
): { arcs: Arc[]; track: ZoneTrack | null } {
  const [r0, r1] = band
  const positif = ring.segments.reduce((somme, segment) => somme + Math.max(0, segment.value), 0)
  const total = typeof ring.total === 'number' && ring.total > 0 ? ring.total : positif
  if (!(total > 0)) return { arcs: [], track: null }
  let curseur = 0
  const arcs: Arc[] = []
  for (const segment of ring.segments) {
    if (!(segment.value > 0)) continue
    const start = Math.min(1, curseur / total)
    curseur += Math.max(0, segment.value)
    const end = Math.min(1, curseur / total)
    if (end <= start) continue
    const mid = (start + end) / 2 * TAU
    const rMid = (r0 + r1) / 2
    const emphasisKey = segment.partKey ?? segment.key
    const share = 100 * segment.value / total
    arcs.push({
      id: arcId(zoneKey, ringIndex, bandIndex, segment.key),
      uniqueKey: `${zoneKey}:${ring.key}:${segment.key}`,
      zoneIndex,
      bandIndex,
      ringIndex,
      ringKey: ring.key,
      ringLabel: ring.label,
      key: segment.key,
      emphasisKey,
      label: segment.label,
      color: segment.color,
      start,
      end,
      d: sectorPath(r0, r1, start * TAU, end * TAU),
      mid: { x: CENTER + rMid * Math.sin(mid), y: CENTER - rMid * Math.cos(mid) },
      share,
      dimmed: ring.dimmed === true,
      ariaLabel: figureDonutPartAriaLabel(ring.label, segment.label, figurePourcentageLabel(percent.format(share))),
    })
  }
  const reste = positif + 1e-9 < total
  const track = reste
    ? { key: `${zoneKey}:${ring.key}:track`, d: sectorPath(r0, r1, 0, TAU) }
    : null
  return { arcs, track }
}

function construireZones(): Zone[] {
  if (!props.rings.length) return []
  if (props.disposition === 'cote-a-cote') {
    return props.rings.map((ring, ringIndex) => {
      const bands = BANDES[1]
      const { arcs, track } = arcsDeZone(ringIndex, ring.key, ring, 0, 0, bands[0]!)
      return { index: ringIndex, key: ring.key, bands, arcs, tracks: track ? [track] : [] }
    })
  }
  const dessines = props.rings.slice(0, 3)
  const bands = BANDES[Math.min(3, Math.max(1, dessines.length)) as 1 | 2 | 3]
  const arcs: Arc[] = []
  const tracks: ZoneTrack[] = []
  dessines.forEach((ring, ringIndex) => {
    const band = bands[ringIndex]!
    const resultat = arcsDeZone(0, 'anneaux', ring, ringIndex, ringIndex, band)
    arcs.push(...resultat.arcs)
    if (resultat.track) tracks.push(resultat.track)
  })
  return [{ index: 0, key: 'anneaux', bands, arcs, tracks }]
}

const zones = computed<Zone[]>(() => construireZones())
const tousArcs = computed<Arc[]>(() => zones.value.flatMap((zone) => zone.arcs))
const hitRadius = computed(() => (zones.value[0]?.bands.at(-1)?.[1] ?? 124) + 2)

/**
 * La part mise en avant, partagée par tous les anneaux : survoler ou focuser
 * une part d'un anneau met en avant la part de même clé dans les autres. Elle
 * reste pendant que le pointeur traverse un espace entre anneaux et s'efface
 * seulement quand il quitte le dessin.
 */
const active = ref<string | null>(null)
const activeZone = ref<number | null>(null)
const anchor = ref<CahierFigureTooltipAnchor | undefined>(undefined)

function cleArc(arc: Arc): string {
  return arc.uniqueKey
}

function arcId(zoneKey: string, ringIndex: number, bandIndex: number, segmentKey: string): string {
  const propre = `${zoneKey}-${ringIndex}-${bandIndex}-${segmentKey}`.replace(/[^a-zA-Z0-9_-]/g, '-')
  return `cahier-donut-${instanceId}-${propre}`
}

const reading = computed(() => active.value === null ? null : props.describe(active.value))

function isEmphasised(arc: Arc): boolean {
  return active.value === arc.emphasisKey
}

function isSelected(arc: Arc): boolean {
  return props.selectedKeys.includes(arc.key)
}

/**
 * La règle unique d'opacité : la part mise en avant (survolée ou focusée,
 * dans n'importe quel anneau) garde sa pleine couleur ; toute autre part
 * pendant qu'une part est montrée, et un anneau `dimmed` au repos, prennent
 * l'opacité atténuée.
 */
function opacityOf(arc: Arc): number {
  if (isEmphasised(arc)) return 1
  return active.value !== null || arc.dimmed ? CAHIER_DONUT_DIM_OPACITY : 1
}

function arcAt(x: number, y: number, zone: Zone): Arc | null {
  const dx = x - CENTER
  const dy = y - CENTER
  const r = Math.hypot(dx, dy)
  const bandIndex = zone.bands.findIndex(([r0, r1]) => r >= r0 && r <= r1)
  if (bandIndex < 0) return null
  let angle = Math.atan2(dx, -dy)
  if (angle < 0) angle += TAU
  const fraction = angle / TAU
  return zone.arcs.find((arc) => arc.bandIndex === bandIndex
    && fraction >= arc.start && fraction < arc.end) ?? null
}

function svgPoint(event: PointerEvent, box: DOMRect): { x: number; y: number } {
  return {
    x: (event.clientX - box.left) * VIEW / Math.max(1, box.width),
    y: (event.clientY - box.top) * VIEW / Math.max(1, box.height),
  }
}

/** L'ancre d'infobulle en fractions du tracé : le pointeur, borné dans le tracé. */
function anchorFromFractions(fx: number, fy: number, renderedWidth: number): CahierFigureTooltipAnchor {
  return {
    x: `${cahierChartTooltipXShare(fx, renderedWidth, window.innerWidth) * 100}%`,
    y: `${Math.max(0.14, Math.min(0.84, fy)) * 100}%`,
  }
}

const plotElements: Array<HTMLElement | null> = []
function setPlotElement(index: number, el: Element | { $el?: Element } | null): void {
  const node = el instanceof HTMLElement ? el : ((el as { $el?: Element } | null)?.$el instanceof HTMLElement ? (el as { $el: HTMLElement }).$el : null)
  plotElements[index] = node
}
function plotRect(index: number): DOMRect | null {
  const el = plotElements[index]
  if (!el) return null
  const rect = el.getBoundingClientRect()
  return rect && rect.width > 0 && rect.height > 0 ? rect : null
}

function onPointerMove(event: PointerEvent, zone: Zone): void {
  const box = plotRect(zone.index)
  if (!box) return
  const point = svgPoint(event, box)
  const arc = arcAt(point.x, point.y, zone)
  if (!arc) return
  if (active.value !== arc.emphasisKey) active.value = arc.emphasisKey
  activeZone.value = zone.index
  anchor.value = anchorFromFractions(
    (event.clientX - box.left) / box.width,
    (event.clientY - box.top) / box.height,
    box.width,
  )
}

function onPointerLeave(): void {
  active.value = null
  activeZone.value = null
  anchor.value = undefined
}

function focusArc(arc: Arc, zoneIndex: number): void {
  active.value = arc.emphasisKey
  activeZone.value = zoneIndex
  anchor.value = anchorFromFractions(arc.mid.x / VIEW, arc.mid.y / VIEW, plotRect(zoneIndex)?.width ?? 260)
}

function blurArc(): void {
  active.value = null
  activeZone.value = null
  anchor.value = undefined
}

function stepFocus(current: Arc, direction: 1 | -1): void {
  const list = tousArcs.value
  const index = list.findIndex((arc) => cleArc(arc) === cleArc(current))
  if (index < 0 || !list.length) return
  const next = list[(index + direction + list.length) % list.length]
  if (!next) return
  document.getElementById(next.id)?.focus()
}

function onArcClick(arc: Arc, event: MouseEvent): void {
  if (!props.selectable) return
  event.stopPropagation()
  emit('selectSegment', arc.key, {
    ctrl: Boolean(event.ctrlKey || event.metaKey),
    shift: Boolean(event.shiftKey),
  })
}

function onBackgroundClick(event: MouseEvent, zone: Zone): void {
  if (!props.selectable) return
  event.stopPropagation()
  const box = plotRect(zone.index)
  if (box) {
    const point = { x: (event.clientX - box.left) * VIEW / box.width, y: (event.clientY - box.top) * VIEW / box.height }
    const arc = arcAt(point.x, point.y, zone)
    if (arc) {
      emit('selectSegment', arc.key, {
        ctrl: Boolean(event.ctrlKey || event.metaKey),
        shift: Boolean(event.shiftKey),
      })
      return
    }
  }
  emit('clicAilleurs')
}

function onArcKeydown(arc: Arc, event: KeyboardEvent): void {
  if (!props.selectable) return
  const touche = event.key === 'Spacebar' ? ' ' : event.key
  if (touche === ' ' || touche === 'Enter' || (event.shiftKey && (touche === 'ArrowUp' || touche === 'ArrowDown'))) {
    event.preventDefault()
    event.stopPropagation()
    emit('toucheSegment', arc.key, touche as ' ' | 'Enter' | 'ArrowUp' | 'ArrowDown', { shift: event.shiftKey })
  }
}

/* Légendes : celles préparées par la marque, sinon construites depuis les anneaux (comme le prototype). */
const legendsParDefaut = computed<CahierDonutLegend[]>(() => {
  if (!props.rings.length) return []
  const legendes: CahierDonutLegend[] = []
  if (props.rings.length > 1) {
    const entries: FigureLegendEntry[] = props.rings.map((ring) => ({
      key: ring.key, label: ring.label, marker: 'dot' as const,
    }))
    const markColors: Record<string, string> = Object.fromEntries(props.rings.map((ring) => [
      ring.key,
      ring.dimmed ? `color-mix(in srgb, ${INK} ${CAHIER_DONUT_DIM_OPACITY * 100}%, transparent)` : INK,
    ]))
    legendes.push({ entries, markColors, label: props.ringLegendLabel ?? FIGURE_ANNEAU_LEGENDE_ANNEAUX_LABEL })
  }
  const premier = props.rings.find((ring) => !ring.dimmed) ?? props.rings[0]!
  const parts = premier.segments.filter((segment) => segment.value > 0)
  if (parts.length) {
    const entries: FigureLegendEntry[] = parts.map((segment) => ({
      key: segment.key, label: segment.label, marker: 'square' as const,
    }))
    const markColors: Record<string, string> = Object.fromEntries(parts.map((segment) => [segment.key, segment.color]))
    legendes.push({ entries, markColors, label: props.legendLabel ?? FIGURE_ANNEAU_LEGENDE_PARTS_LABEL })
  }
  return legendes
})
const legendesAffichees = computed(() => props.legends ?? legendsParDefaut.value)
</script>

<template>
  <figure
    class="cahier-donut"
    :data-disposition="props.disposition"
    :style="props.size ? { '--cahier-donut-max-size': props.size } : undefined"
  >
    <div
      class="cahier-donut__plots"
      :class="{ 'cahier-donut__plots--cote-a-cote': props.disposition === 'cote-a-cote' }"
    >
      <div
        v-for="zone in zones"
        :key="zone.key"
        :ref="(el) => setPlotElement(zone.index, el)"
        class="cahier-donut__plot"
        :data-donut-zone="zone.key"
        :data-donut-plot-index="zone.index"
      >
        <svg
          class="cahier-donut__svg"
          :viewBox="`0 0 ${VIEW} ${VIEW}`"
          role="img"
          :aria-label="props.title"
        >
          <path
            v-for="track in zone.tracks"
            :key="track.key"
            class="cahier-donut__track"
            :d="track.d"
          />
          <path
            v-for="arc in zone.arcs"
            :id="arc.id"
            :key="arc.uniqueKey"
            class="cahier-donut__arc"
            :class="{ 'is-active': isEmphasised(arc), 'is-selected': isSelected(arc) }"
            :d="arc.d"
            :style="{ fill: arc.color, opacity: opacityOf(arc) }"
            tabindex="0"
            role="img"
            :aria-label="arc.ariaLabel"
            :data-donut-arc="arc.key"
            :data-donut-ring="arc.ringKey"
            :data-donut-part="arc.emphasisKey"
            @focus="focusArc(arc, zone.index)"
            @blur="blurArc"
            @keydown.left.prevent="stepFocus(arc, -1)"
            @keydown.right.prevent="stepFocus(arc, 1)"
            @keydown="onArcKeydown(arc, $event)"
            @click="onArcClick(arc, $event)"
          />
          <circle
            class="cahier-donut__hit"
            :cx="CENTER"
            :cy="CENTER"
            :r="hitRadius"
            aria-hidden="true"
            @pointermove="onPointerMove($event, zone)"
            @pointerleave="onPointerLeave"
            @click="onBackgroundClick($event, zone)"
          />
        </svg>
        <CahierFigureTooltip
          v-if="active !== null && reading && activeZone === zone.index"
          class="cahier-donut__tooltip cahier-figure-tooltip--chart"
          :title="reading.title"
          :subtitle="reading.subtitle"
          :rows="reading.rows"
          :anchor="anchor"
          aria-live="polite"
        />
      </div>
    </div>
    <CahierFigureLegend
      v-for="(legende, rang) in legendesAffichees"
      :key="`legende-${rang}`"
      :entries="legende.entries"
      :mark-colors="legende.markColors"
      :label="legende.label"
    />
  </figure>
</template>

<style scoped>
.cahier-donut { display: grid; gap: var(--space-3); margin: 0; min-width: 0; }
.cahier-donut__plots { display: grid; gap: var(--space-4); min-width: 0; }
.cahier-donut__plots--cote-a-cote { grid-template-columns: repeat(auto-fit, minmax(min(11rem, 100%), 1fr)); align-items: start; }
.cahier-donut__plot { position: relative; width: 100%; min-width: 0; }
.cahier-donut__svg { display: block; width: min(var(--cahier-donut-max-size, 19rem), 100%); height: auto; margin-inline: auto; overflow: visible; }
.cahier-donut__track { fill: color-mix(in srgb, var(--ink, var(--editorial-ink)) 8%, transparent); stroke: none; pointer-events: none; }
.cahier-donut__arc { stroke: none; pointer-events: none; }
.cahier-donut__arc:focus { outline: none; }
.cahier-donut__arc:focus-visible { stroke: var(--focus-ring-color, var(--ink, var(--editorial-ink))); stroke-width: 2; }
.cahier-donut__arc.is-selected { stroke: var(--ink, var(--editorial-ink)); stroke-width: 2; }
.cahier-donut__hit { fill: transparent; pointer-events: all; cursor: help; }
.cahier-donut__tooltip { width: min(320px, calc(100vw - 32px)); max-width: calc(100% - 16px); pointer-events: none; }
@media (max-width: 760px) {
  .cahier-donut__plots--cote-a-cote { grid-template-columns: minmax(0, 1fr); }
}
</style>
