<script setup lang="ts">
/**
 * Le dessin en anneaux partagé (#1575, groupes #1581), repris du prototype
 * HLM (#1039) et généralisé à des groupes d'anneaux côte à côte, chacun 1 à 3
 * bandes concentriques.
 *
 * Neutre du domaine : la marque prépare les groupes, les anneaux, les parts,
 * leurs couleurs et la lecture d'infobulle ; ce composant ne fait que dessiner
 * et lire au pointeur / clavier. Aucune légende n'est dessinée ici : la
 * légende de la Figure reste la seule. Le nom d'un groupe est rendu comme une
 * étiquette de catégorie des Barres (`cahier-figure-tick-label`).
 *
 * Le survol et le focus sont décidés géométriquement sur une seule surface
 * transparente : les arcs peints ne prennent aucun événement de pointeur et ne
 * changent jamais de taille ni de contour au survol, la zone de visée ne peut
 * donc pas clignoter. La géométrie du pointeur se lit sur la boîte rendue du
 * `<svg>` lui-même (jamais sur la boîte du tracé qui peut être plus large), et
 * la zone radiale tolère l'écart entre deux bandes : viser légèrement à côté
 * d'une bande atteint la plus proche, traverser un écart ne fait pas clignoter
 * l'infobulle — seule une vraie sortie la ferme.
 */
import { computed, nextTick, ref, useId } from 'vue'
import type { CahierFigureTooltipAnchor } from '@/fiche/cahierFigureGrammaire'
import { cahierChartTooltipXShare } from '@/fiche/cahierFigureGrammaire'
import CahierFigureTooltip from '@/fiche/prototype/CahierFigureTooltip.vue'
import {
  FIGURE_ANNEAU_MODIFIER_NOM_LABEL, FIGURE_ANNEAU_NOM_AUTO_LABEL,
  figureDonutPartAriaLabel, figurePourcentageLabel,
} from '@/cahier/content'
import {
  CAHIER_DONUT_DIAMETERS, CAHIER_DONUT_DIM_OPACITY,
  type CahierDonutGroupe, type CahierDonutReading, type CahierDonutRing,
} from './cahierDonut'

const props = withDefaults(defineProps<{
  title: string
  /** Les groupes d'anneaux côte à côte ; chaque groupe porte 1 à 3 anneaux concentriques. */
  groupes: readonly CahierDonutGroupe[]
  /** L'infobulle d'une part, désignée par sa clé partagée entre anneaux. */
  describe: (partKey: string) => CahierDonutReading | null
  /** Diamètre maximal rendu, en longueur CSS. Défaut du composant : la Normale dérivée (#1598). */
  size?: string
  /** La toile de l'Atelier : les parts sont sélectionnables au clic / clavier. */
  selectable?: boolean
  /** Les clés des parts sélectionnées dans la toile (clé propre de l'arc). */
  selectedKeys?: readonly string[]
  /** La figure de la page en Modifier : le nom d'un groupe s'édite sur le dessin, comme les Barres (#1598). */
  editableLabels?: boolean
}>(), {
  selectable: false,
  selectedKeys: () => [],
  editableLabels: false,
})

const emit = defineEmits<{
  selectSegment: [key: string, modifs: { ctrl: boolean; shift: boolean }]
  toucheSegment: [key: string, touche: ' ' | 'Enter' | 'ArrowUp' | 'ArrowDown', modifs: { shift: boolean }]
  clicAilleurs: []
  /** Le nom d'un groupe commité sur le dessin (#1598) : `null` rend le nom automatique. */
  editGroupLabel: [groupeId: string, label: string | null]
}>()

/** Le diamètre appliqué : le `size` explicite, sinon la Normale dérivée de la base partagée (#1598). */
const taille = computed(() => props.size ?? CAHIER_DONUT_DIAMETERS.normal)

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
/**
 * La tolérance radiale de visée (unités viewBox) : l'écart entre deux bandes
 * fait 10 unités, la moitié d'un écart (5) plus un souffle couvre le vide sans
 * jamais atteindre une bande non voisine.
 */
const HIT_TOLERANCE = 6
const TAU = 2 * Math.PI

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
  ariaLabel: string
}

interface ZoneTrack {
  key: string
  d: string
}

interface Zone {
  index: number
  key: string
  label: string
  bands: readonly (readonly [number, number])[]
  arcs: Arc[]
  tracks: ZoneTrack[]
  hitRadius: number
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
  return props.groupes.map((groupe, zoneIndex) => {
    const dessines = groupe.rings.slice(0, 3)
    const bands = BANDES[Math.min(3, Math.max(1, dessines.length)) as 1 | 2 | 3]
    const arcs: Arc[] = []
    const tracks: ZoneTrack[] = []
    dessines.forEach((ring, ringIndex) => {
      const band = bands[ringIndex]!
      const resultat = arcsDeZone(zoneIndex, groupe.key, ring, ringIndex, ringIndex, band)
      arcs.push(...resultat.arcs)
      if (resultat.track) tracks.push(resultat.track)
    })
    const outer = bands.at(-1)?.[1] ?? 124
    return {
      index: zoneIndex,
      key: groupe.key,
      label: groupe.label,
      bands,
      arcs,
      tracks,
      hitRadius: outer + HIT_TOLERANCE,
    }
  })
}

const zones = computed<Zone[]>(() => construireZones())
const tousArcs = computed<Arc[]>(() => zones.value.flatMap((zone) => zone.arcs))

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
 * pendant qu'une part est montrée prend l'opacité atténuée.
 */
function opacityOf(arc: Arc): number {
  if (isEmphasised(arc)) return 1
  return active.value !== null ? CAHIER_DONUT_DIM_OPACITY : 1
}

function arcAt(x: number, y: number, zone: Zone): Arc | null {
  const dx = x - CENTER
  const dy = y - CENTER
  const r = Math.hypot(dx, dy)
  // Tolérance radiale : la bande la plus proche dans HIT_TOLERANCE gagne (les
  // écarts entre bandes restent donc visables, sans jamais changer de bande).
  let bandIndex = -1
  let distanceMin = Infinity
  zone.bands.forEach(([r0, r1], index) => {
    const distance = r < r0 ? r0 - r : r > r1 ? r - r1 : 0
    if (distance <= HIT_TOLERANCE && distance < distanceMin) {
      distanceMin = distance
      bandIndex = index
    }
  })
  if (bandIndex < 0) return null
  let angle = Math.atan2(dx, -dy)
  if (angle < 0) angle += TAU
  const fraction = angle / TAU
  return zone.arcs.find((arc) => arc.bandIndex === bandIndex
    && fraction >= arc.start && fraction < arc.end) ?? null
}

function svgPoint(event: PointerEvent | MouseEvent, box: DOMRect): { x: number; y: number } {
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

/**
 * La boîte du `<svg>` (géométrie de visée) et celle du tracé (ancrage d'infobulle).
 * Ces tableaux vivent dans `<script setup>` : chaque instance du composant a
 * les siens (deux graphiques montés ensemble ne partagent jamais leurs boîtes).
 */
const plotElements: Array<HTMLElement | null> = []
const svgElements: Array<SVGSVGElement | null> = []
function noeudDe(el: Element | { $el?: Element } | null): Element | null {
  if (el instanceof Element) return el
  return el?.$el instanceof Element ? el.$el : null
}
function setPlotElement(index: number, el: Element | { $el?: Element } | null): void {
  const node = noeudDe(el)
  plotElements[index] = node instanceof HTMLElement ? node : null
}
function setSvgElement(index: number, el: Element | { $el?: Element } | null): void {
  svgElements[index] = noeudDe(el) as SVGSVGElement | null
}
function rectValide(rect: DOMRect | null): DOMRect | null {
  return rect && rect.width > 0 && rect.height > 0 ? rect : null
}
function plotRect(index: number): DOMRect | null {
  const el = plotElements[index]
  return el ? rectValide(el.getBoundingClientRect()) : null
}
function svgRect(index: number): DOMRect | null {
  const el = svgElements[index]
  return el ? rectValide(el.getBoundingClientRect()) : null
}

function onPointerMove(event: PointerEvent, zone: Zone): void {
  const box = svgRect(zone.index)
  if (!box) return
  const point = svgPoint(event, box)
  const arc = arcAt(point.x, point.y, zone)
  if (!arc) return
  if (active.value !== arc.emphasisKey) active.value = arc.emphasisKey
  activeZone.value = zone.index
  const plot = plotRect(zone.index) ?? box
  anchor.value = anchorFromFractions(
    (event.clientX - plot.left) / Math.max(1, plot.width),
    (event.clientY - plot.top) / Math.max(1, plot.height),
    plot.width,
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
  const box = svgRect(zone.index)
  if (box) {
    const point = svgPoint(event, box)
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

/* ------------------------------------------ édition du nom d'un groupe (#1598) */
/** Le nom ne s'édite que quand le rendu de la page l'autorise (Modifier, jamais l'Aperçu ni la toile). */
const peutEditerNom = computed(() => props.editableLabels)
const edition = ref<{ index: number; zoneKey: string; texte: string } | null>(null)
const groupeEdite = computed(() => (edition.value ? props.groupes[edition.value.index] ?? null : null))
const root = ref<HTMLElement | null>(null)

function focusEdition(): void {
  void nextTick(() => {
    const champ = root.value?.querySelector<HTMLInputElement>('[data-edition-nom]')
    champ?.focus()
    champ?.select()
  })
}

function debuterEditionGroupe(zone: Zone): void {
  if (!peutEditerNom.value) return
  const groupe = props.groupes[zone.index]
  if (!groupe) return
  edition.value = { index: zone.index, zoneKey: zone.key, texte: groupe.label }
  focusEdition()
}

/** Un appui sur l'étiquette n'atteint pas le dessin : l'édition reste le seul geste. */
function onTickPointerDown(e: PointerEvent): void {
  if (peutEditerNom.value) e.stopPropagation()
}

function validerEdition(): void {
  const enCours = edition.value
  if (!enCours) return
  const texte = enCours.texte.trim()
  const groupe = props.groupes[enCours.index]
  const automatique = (groupe?.defaultLabel ?? groupe?.label ?? texte).trim()
  edition.value = null
  emit('editGroupLabel', enCours.zoneKey, !texte || texte === automatique ? null : texte)
}

function annulerEdition(): void {
  edition.value = null
}

function reinitialiserEdition(): void {
  const enCours = edition.value
  if (!enCours) return
  edition.value = null
  emit('editGroupLabel', enCours.zoneKey, null)
}
</script>

<template>
  <figure
    ref="root"
    class="cahier-donut"
    :style="{ '--cahier-donut-max-size': taille }"
  >
    <div class="cahier-donut__plots">
      <div
        v-for="zone in zones"
        :key="zone.key"
        class="cahier-donut__groupe-plot"
        :data-donut-zone="zone.key"
      >
        <div
          class="cahier-donut__plot"
          :ref="(el) => setPlotElement(zone.index, el)"
          :data-donut-plot-index="zone.index"
        >
          <svg
            :ref="(el) => setSvgElement(zone.index, el)"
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
              :r="zone.hitRadius"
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
        <p
          v-if="zone.label"
          class="cahier-donut__groupe-nom cahier-figure-tick-label"
          :class="{ 'cahier-donut__groupe-nom--editable': peutEditerNom }"
          :data-donut-groupe-nom="zone.key"
          :tabindex="peutEditerNom ? 0 : undefined"
          :role="peutEditerNom ? 'button' : undefined"
          :aria-label="peutEditerNom ? `${FIGURE_ANNEAU_MODIFIER_NOM_LABEL} : ${zone.label}` : zone.label"
          @pointerdown="onTickPointerDown"
          @click.stop="debuterEditionGroupe(zone)"
          @keydown.stop.enter.prevent="debuterEditionGroupe(zone)"
          @keydown.stop.space.prevent="debuterEditionGroupe(zone)"
        >{{ zone.label }}</p>
        <div
          v-if="peutEditerNom && edition && edition.zoneKey === zone.key"
          class="cahier-donut__edition"
          data-edition-nom-boite
        >
          <input
            v-model="edition.texte"
            data-edition-nom
            type="text"
            maxlength="120"
            :aria-label="`${FIGURE_ANNEAU_MODIFIER_NOM_LABEL} : ${groupeEdite?.defaultLabel ?? groupeEdite?.label ?? ''}`"
            @keydown.stop.enter.prevent="validerEdition"
            @keydown.stop.esc.prevent="annulerEdition"
            @blur="validerEdition"
          />
          <button
            v-if="groupeEdite?.customLabel"
            type="button"
            class="cahier-donut__edition-auto"
            data-edition-auto
            @pointerdown.prevent="reinitialiserEdition"
            @click.stop.prevent="reinitialiserEdition"
          >{{ FIGURE_ANNEAU_NOM_AUTO_LABEL }}</button>
        </div>
      </div>
    </div>
  </figure>
</template>

<style scoped>
.cahier-donut { display: grid; gap: var(--space-3); margin: 0; min-width: 0; }
.cahier-donut__plots { display: grid; gap: var(--space-4); min-width: 0; grid-template-columns: repeat(auto-fit, minmax(min(11rem, 100%), 1fr)); align-items: start; }
.cahier-donut__groupe-plot { position: relative; display: grid; gap: var(--space-1, 4px); min-width: 0; }
.cahier-donut__plot { position: relative; width: 100%; min-width: 0; }
.cahier-donut__svg { display: block; width: min(var(--cahier-donut-max-size), 100%); height: auto; margin-inline: auto; overflow: visible; }
.cahier-donut__groupe-nom { margin: 0; text-align: center; color: var(--cahier-default, var(--text-secondary)); }
.cahier-donut__groupe-nom--editable { cursor: text; }
.cahier-donut__groupe-nom--editable:hover { text-decoration: underline; }
.cahier-donut__edition {
  position: absolute; z-index: 3; bottom: 0; left: 50%; transform: translateX(-50%);
  display: flex; align-items: center; gap: 4px; max-width: 240px; padding: 3px;
  background: var(--paper, #fff); border: 1px solid var(--red, var(--accent-primary));
  box-shadow: 0 2px 10px color-mix(in srgb, var(--ink) 18%, transparent);
}
.cahier-donut__edition input {
  min-width: 0; width: 160px; min-height: 1.7rem; padding: 0.1rem 0.3rem;
  border: 1px solid color-mix(in srgb, var(--cahier-default) 35%, transparent);
  background: var(--paper, #fff); color: var(--ink, var(--cahier-default));
  font: 500 0.82rem/1.3 var(--font-body);
}
.cahier-donut__edition-auto {
  min-height: 1.7rem; padding: 0 0.45rem; border: 1px solid color-mix(in srgb, var(--cahier-default) 35%, transparent);
  background: transparent; color: var(--text-secondary); font: 500 0.75rem/1.2 var(--font-body); cursor: pointer; white-space: nowrap;
}
.cahier-donut__track { fill: color-mix(in srgb, var(--ink, var(--editorial-ink)) 8%, transparent); stroke: none; pointer-events: none; }
.cahier-donut__arc { stroke: none; pointer-events: none; }
.cahier-donut__arc:focus { outline: none; }
.cahier-donut__arc:focus-visible { stroke: var(--focus-ring-color, var(--ink, var(--editorial-ink))); stroke-width: 2; }
.cahier-donut__arc.is-selected { stroke: var(--ink, var(--editorial-ink)); stroke-width: 2; }
.cahier-donut__hit { fill: transparent; pointer-events: all; cursor: help; }
.cahier-donut__tooltip { width: min(320px, calc(100vw - 32px)); max-width: calc(100% - 16px); pointer-events: none; }
@media (max-width: 760px) {
  .cahier-donut__plots { grid-template-columns: minmax(0, 1fr); }
}
</style>
