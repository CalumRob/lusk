<script setup lang="ts">
/**
 * Le dessin d'une Figure de Barres (#1369), partagé par Modifier et Aperçu.
 *
 * Barres verticales (Colonnes) ou horizontales (Lignes), piles ordonnées,
 * repère en pointillés, échelle 0–100 % sur fond pâle. Une barre sans valeur
 * garde sa place et son nom, marquée « non disponible » : jamais un zéro.
 *
 * La largeur est MESURÉE : le viewBox vaut la largeur réelle en pixels CSS,
 * donc les jetons de typographie du Cahier gardent leur taille et les libellés
 * s'enroulent selon la place (jamais réduits à une ellipse).
 *
 * `interactive` en fait la toile de l'Atelier : chaque barre est un bouton
 * (sélection au clic/clavier, glisser pour réordonner) et « + » ferme l'axe.
 * Aucune règle de composition ici : le modèle est déjà composé.
 */
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'

import { FIGURE_BARRES_AJOUTER_LABEL, FIGURE_BARRES_NON_DISPONIBLE_LABEL } from '@/cahier/content'
import type { FigureBarsModel } from '@/cahier/figure/barres/types'
import type { HauteurFigure } from '@/cahier/document'

const props = withDefaults(defineProps<{
  bars: FigureBarsModel
  title?: string
  height?: HauteurFigure
  /** « modele » : l'atelier (Modèle) ; « lecteur » : le Cahier du lecteur. */
  mode?: 'modele' | 'lecteur'
  loading?: boolean
  showLegend?: boolean
  /** La toile de l'Atelier : barres cliquables, réordonnables, « + » sur l'axe. */
  interactive?: boolean
  selectedBar?: number | null
}>(), {
  title: '',
  height: 'normal',
  mode: 'lecteur',
  loading: false,
  showLegend: true,
  interactive: false,
  selectedBar: null,
})

const emit = defineEmits<{
  selectBar: [index: number]
  reorder: [from: number, to: number]
  addBar: []
}>()

const HAUTEURS: Record<HauteurFigure, number> = { compact: 220, normal: 300, tall: 400 }

/* ------------------------------------------------ largeur mesurée */
const conteneur = ref<HTMLElement | null>(null)
const largeur = ref(640)
let observateur: ResizeObserver | null = null
onMounted(() => {
  const el = conteneur.value
  if (!el) return
  largeur.value = el.clientWidth || 640
  if (typeof ResizeObserver !== 'undefined') {
    observateur = new ResizeObserver(() => { largeur.value = conteneur.value?.clientWidth || 640 })
    observateur.observe(el)
  }
})
onBeforeUnmount(() => observateur?.disconnect())

const hauteur = computed(() => HAUTEURS[props.height])
const horizontale = computed(() => props.bars.orientation === 'lignes')
const nombre = computed(() => props.bars.bars.length)
const emplacements = computed(() => Math.max(1, nombre.value + (props.interactive ? 1 : 0)))
const etroite = computed(() => largeur.value < 480)

const basLabels = computed(() => {
  if (horizontale.value) return 22
  const gauche = etroite.value ? 34 : 50
  const droite = etroite.value ? 8 : 14
  const creneau = Math.max(1, largeur.value - gauche - droite) / emplacements.value
  return creneau < 52 ? 96 : 56
})
const marges = computed(() => {
  if (horizontale.value) {
    return { haut: 10, droite: 36, bas: 22, gauche: etroite.value ? Math.min(120, Math.round(largeur.value * 0.32)) : 140 }
  }
  return { haut: 14, droite: etroite.value ? 8 : 14, bas: basLabels.value, gauche: etroite.value ? 46 : 50 }
})
const zone = computed(() => ({
  largeur: Math.max(40, largeur.value - marges.value.gauche - marges.value.droite),
  hauteur: Math.max(40, hauteur.value - marges.value.haut - marges.value.bas),
}))
const creneau = computed(() => (horizontale.value ? zone.value.hauteur : zone.value.largeur) / emplacements.value)
const epaisseur = computed(() => Math.min(horizontale.value ? 22 : 40, Math.max(8, creneau.value * 0.55)))
const tourner = computed(() => !horizontale.value && creneau.value < 52)

/* ------------------------------------------------ échelle des valeurs */
const minimum = computed(() => props.bars.minimum)
const maximum = computed(() => Math.max(props.bars.maximum, minimum.value + 1e-9))

const nombreFr = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 })
function format(valeur: number): string { return nombreFr.format(valeur) }

function pos(valeur: number): number {
  const t = Math.max(0, Math.min(1, (valeur - minimum.value) / (maximum.value - minimum.value)))
  return horizontale.value
    ? marges.value.gauche + t * zone.value.largeur
    : marges.value.haut + (1 - t) * zone.value.hauteur
}
const base = computed(() => pos(Math.max(0, minimum.value)))

function centre(i: number): number {
  return (horizontale.value ? marges.value.haut : marges.value.gauche) + creneau.value * (i + 0.5)
}

/* ------------------------------------------------ rectangles d'une barre */
interface Rectangle { key: string; x: number; y: number; width: number; height: number; fill: string }

function rectangles(index: number): Rectangle[] {
  const barre = props.bars.bars[index]
  if (!barre) return []
  const c = centre(index)
  let cumul = 0
  const out: Rectangle[] = []
  for (const segment of barre.segments) {
    if (segment.value === null) continue
    const bas = pos(cumul)
    cumul += segment.value
    const haut = pos(cumul)
    if (horizontale.value) {
      out.push({ key: segment.key, x: Math.min(bas, haut), y: c - epaisseur.value / 2, width: Math.abs(haut - bas), height: epaisseur.value, fill: segment.fill })
    } else {
      out.push({ key: segment.key, x: c - epaisseur.value / 2, y: Math.min(bas, haut), width: epaisseur.value, height: Math.abs(bas - haut), fill: segment.fill })
    }
  }
  return out
}

/* ------------------------------------------------ textes */
function couper(texte: string, max: number): string {
  if (texte.length <= max) return texte
  return `${texte.slice(0, Math.max(1, max - 1)).trimEnd()}…`
}

/** Enroule un libellé ; au-delà du maximum, la dernière ligne est coupée. */
function envelopper(texte: string, maxChars: number, maxLignes = 3): string[] {
  const mots = texte.split(/\s+/).filter(Boolean)
  const lignes: string[] = []
  let courant = ''
  for (const mot of mots) {
    const essai = courant ? `${courant} ${mot}` : mot
    if (essai.length <= maxChars || !courant) { courant = essai; continue }
    lignes.push(courant)
    courant = mot
  }
  if (courant) lignes.push(courant)
  if (lignes.length <= maxLignes) return lignes
  const garde = lignes.slice(0, maxLignes - 1)
  garde.push(couper(lignes.slice(maxLignes - 1).join(' '), maxChars))
  return garde
}

const largeurCaractere = 7
const maxLignes = computed(() => (horizontale.value ? Math.max(6, Math.floor((marges.value.gauche - 10) / largeurCaractere)) : Math.max(4, Math.floor(creneau.value / largeurCaractere))))
function lignesNom(index: number): string[] {
  const nom = props.bars.bars[index]?.name ?? ''
  if (horizontale.value) return envelopper(nom, maxLignes.value, 2)
  if (tourner.value) return [couper(nom, 34)]
  return envelopper(nom, maxLignes.value, 3)
}
function yNom(index: number): number {
  if (horizontale.value) return centre(index) + 4
  return marges.value.haut + zone.value.hauteur + 14
}

/* ------------------------------------------------ interaction (toile) */
const svg = ref<SVGSVGElement | null>(null)
const glissee = ref<number | null>(null)
const survolee = ref<number | null>(null)

function indexDepuisPointeur(e: PointerEvent): number | null {
  const el = svg.value
  if (!el || !nombre.value) return null
  const rect = el.getBoundingClientRect()
  if (!rect.width || !rect.height) return null
  const echelle = rect.width / largeur.value
  const position = horizontale.value ? (e.clientY - rect.top) / echelle : (e.clientX - rect.left) / echelle
  const depart = horizontale.value ? marges.value.haut : marges.value.gauche
  const index = Math.floor((position - depart) / creneau.value)
  return Math.max(0, Math.min(nombre.value - 1, index))
}
function onPointerDown(index: number, e: PointerEvent): void {
  if (!props.interactive || props.bars.sort !== 'manuel') return
  glissee.value = index
  survolee.value = index
  ;(e.currentTarget as Element).setPointerCapture?.(e.pointerId)
  e.preventDefault()
}
function onPointerMove(e: PointerEvent): void {
  if (glissee.value !== null) survolee.value = indexDepuisPointeur(e)
}
function onPointerUp(): void {
  const de = glissee.value
  const vers = survolee.value
  glissee.value = null
  survolee.value = null
  if (de !== null && vers !== null && de !== vers) emit('reorder', de, vers)
}
function selectionner(index: number): void {
  if (props.interactive) emit('selectBar', index)
}

/* ------------------------------------------------ états */
const dessinerSvg = computed(() => props.interactive || (props.bars.bars.length > 0 && !props.bars.toutesIndisponibles))
const montrerMessage = computed(() => !props.interactive &&
  (props.bars.bars.length === 0 || props.bars.toutesIndisponibles) && props.mode === 'lecteur')
const absentAuModele = computed(() => props.bars.bars.length === 0 && props.mode === 'modele' && !props.interactive && !props.loading)

const description = computed(() => {
  const parties = [props.title || 'Figure', `${nombre.value} barre${nombre.value > 1 ? 's' : ''}`]
  if (props.bars.unit) parties.push(`unité ${props.bars.unit}`)
  if (props.bars.toutesIndisponibles) parties.push(FIGURE_BARRES_NON_DISPONIBLE_LABEL)
  return parties.join(' · ')
})

const legende = computed(() => props.bars.legend)
</script>

<template>
  <div
    v-if="!absentAuModele"
    ref="conteneur"
    class="cahier-barres"
    :data-orientation="bars.orientation"
    :data-echelle-pourcent="bars.percentScale ? '' : undefined"
    :data-chargement="loading ? '' : undefined"
    :data-interactive="interactive ? '' : undefined"
  >
    <svg
      v-if="dessinerSvg"
      ref="svg"
      class="cahier-barres__svg"
      :viewBox="`0 0 ${largeur} ${hauteur}`"
      preserveAspectRatio="xMidYMid meet"
      :role="interactive ? 'group' : 'img'"
      :aria-label="description"
      @pointermove="onPointerMove"
      @pointerup="onPointerUp"
      @pointercancel="onPointerUp"
    >
      <!-- Échelle 0–100 % : le fond pâle porte l'étendue complète. -->
      <rect
        v-if="bars.percentScale"
        class="cahier-barres__piste"
        data-piste="100"
        :x="horizontale ? pos(0) : marges.gauche"
        :y="horizontale ? marges.haut : pos(100)"
        :width="horizontale ? pos(100) - pos(0) : zone.largeur"
        :height="horizontale ? zone.hauteur : pos(0) - pos(100)"
      />

      <g class="cahier-barres__grille" aria-hidden="true">
        <template v-for="tick in bars.ticks" :key="`t-${tick}`">
          <line
            v-if="horizontale"
            :x1="pos(tick)" :x2="pos(tick)" :y1="marges.haut" :y2="marges.haut + zone.hauteur"
          />
          <line
            v-else
            :x1="marges.gauche" :x2="marges.gauche + zone.largeur" :y1="pos(tick)" :y2="pos(tick)"
          />
          <text
            v-if="horizontale"
            class="cahier-barres__tick"
            :x="pos(tick)"
            :y="marges.haut + zone.hauteur + 16"
            text-anchor="middle"
          >{{ format(tick) }}</text>
          <text
            v-else
            class="cahier-barres__tick"
            :x="marges.gauche - 6"
            :y="pos(tick) + 3.5"
            text-anchor="end"
          >{{ format(tick) }}</text>
        </template>
        <line
          class="cahier-barres__axe"
          v-if="horizontale"
          :x1="base" :x2="base" :y1="marges.haut" :y2="marges.haut + zone.hauteur"
        />
        <line
          class="cahier-barres__axe"
          v-else
          :x1="marges.gauche" :x2="marges.gauche + zone.largeur" :y1="base" :y2="base"
        />
      </g>

      <!-- Repère : une ligne en pointillés, son libellé toujours DANS le cadre. -->
      <g v-if="bars.repere" class="cahier-barres__repere" aria-hidden="true">
        <line
          v-if="horizontale"
          :x1="pos(bars.repere.value)" :x2="pos(bars.repere.value)"
          :y1="marges.haut" :y2="marges.haut + zone.hauteur"
        />
        <line
          v-else
          :x1="marges.gauche" :x2="marges.gauche + zone.largeur"
          :y1="pos(bars.repere.value)" :y2="pos(bars.repere.value)"
        />
        <text
          v-if="horizontale"
          :x="Math.min(pos(bars.repere.value) + 4, largeur - 4)"
          :y="marges.haut + 9"
          :text-anchor="pos(bars.repere.value) > marges.gauche + zone.largeur / 2 ? 'end' : 'start'"
        >{{ bars.repere.label || format(bars.repere.value) }}</text>
        <text
          v-else
          :x="marges.gauche + zone.largeur - 2"
          :y="pos(bars.repere.value) - 4 < marges.haut + 9 ? pos(bars.repere.value) + 12 : pos(bars.repere.value) - 4"
          text-anchor="end"
        >{{ bars.repere.label || format(bars.repere.value) }}</text>
      </g>

      <g
        v-for="(barre, index) in bars.bars"
        :key="barre.key"
        class="cahier-barres__barre"
        :class="{ 'cahier-barres__barre--choisie': interactive && selectedBar === index, 'cahier-barres__barre--glissee': interactive && glissee === index }"
        :data-barre="index"
        :data-nom="barre.name"
        :data-total="barre.total ?? 'absent'"
        :data-indisponible="barre.missing ? '' : undefined"
        :tabindex="interactive ? 0 : undefined"
        :role="interactive ? 'button' : undefined"
        :aria-label="interactive ? `${barre.name}${barre.missing ? ` : ${FIGURE_BARRES_NON_DISPONIBLE_LABEL}` : ''}` : undefined"
        :aria-pressed="interactive ? selectedBar === index : undefined"
        @click="selectionner(index)"
        @keydown.enter.prevent="selectionner(index)"
        @keydown.space.prevent="selectionner(index)"
        @pointerdown="onPointerDown(index, $event)"
      >
        <rect
          v-if="interactive && selectedBar === index"
          class="cahier-barres__choix"
          :x="horizontale ? marges.gauche : centre(index) - epaisseur / 2 - 4"
          :y="horizontale ? centre(index) - epaisseur / 2 - 4 : marges.haut"
          :width="horizontale ? zone.largeur : epaisseur + 8"
          :height="horizontale ? epaisseur + 8 : zone.hauteur"
        />
        <template v-if="!barre.missing">
          <rect
            v-for="rect in rectangles(index)"
            :key="rect.key"
            class="cahier-barres__segment"
            :data-segment="rect.key"
            :x="rect.x" :y="rect.y" :width="rect.width" :height="rect.height"
            :fill="rect.fill"
          />
          <text
            v-if="barre.total !== null"
            class="cahier-barres__valeur"
            :x="horizontale ? pos(barre.total) + 4 : centre(index)"
            :y="horizontale ? centre(index) + 3.5 : pos(barre.total) - 4"
            :text-anchor="horizontale ? 'start' : 'middle'"
          >{{ format(barre.total) }}</text>
        </template>
        <text
          v-else
          class="cahier-barres__indisponible"
          :x="horizontale ? base + 4 : centre(index)"
          :y="horizontale ? centre(index) + 3.5 : base - 4"
          :text-anchor="horizontale ? 'start' : 'middle'"
          data-etat="indisponible"
        >{{ loading ? '…' : FIGURE_BARRES_NON_DISPONIBLE_LABEL }}</text>

        <text
          class="cahier-barres__nom"
          :x="horizontale ? marges.gauche - 8 : centre(index)"
          :y="yNom(index)"
          :text-anchor="horizontale ? 'end' : tourner ? 'end' : 'middle'"
          :transform="!horizontale && tourner ? `rotate(-40 ${centre(index)} ${yNom(index)})` : undefined"
        >
          <tspan
            v-for="(ligne, i) in lignesNom(index)"
            :key="i"
            :x="horizontale ? marges.gauche - 8 : centre(index)"
            :dy="i === 0 ? 0 : 13"
          >{{ ligne }}</tspan>
          <title>{{ barre.name }}</title>
        </text>
      </g>

      <!-- « + » au bout de l'axe : après la dernière barre, ou sous la dernière ligne. -->
      <g
        v-if="interactive"
        class="cahier-barres__ajout"
        role="button"
        tabindex="0"
        :aria-label="FIGURE_BARRES_AJOUTER_LABEL"
        data-ajouter-axe
        @click="emit('addBar')"
        @keydown.enter.prevent="emit('addBar')"
        @keydown.space.prevent="emit('addBar')"
      >
        <circle
          :cx="horizontale ? marges.gauche : centre(nombre)"
          :cy="horizontale ? centre(nombre) : base"
          r="9"
        />
        <text
          :x="horizontale ? marges.gauche : centre(nombre)"
          :y="horizontale ? centre(nombre) + 4 : base + 4"
          text-anchor="middle"
          aria-hidden="true"
        >+</text>
      </g>
    </svg>

    <p v-if="montrerMessage" class="cahier-barres__vide" role="status">
      {{ loading ? 'Chargement des valeurs…' : (bars.emptyText ?? FIGURE_BARRES_NON_DISPONIBLE_LABEL) }}
    </p>

    <ul v-if="showLegend && legende.length" class="cahier-barres__legende">
      <li
        v-for="entree in legende"
        :key="entree.key"
        class="cahier-barres__legende-entree"
        :data-indisponible="entree.missing ? '' : undefined"
      >
        <span class="cahier-barres__pastille" :style="{ background: entree.color }" aria-hidden="true" />
        <span>{{ entree.label }}<template v-if="entree.missing"> · {{ FIGURE_BARRES_NON_DISPONIBLE_LABEL }}</template></span>
      </li>
    </ul>
  </div>
</template>

<style scoped>
.cahier-barres { display: grid; gap: var(--space-2, 8px); min-width: 0; width: 100%; }
.cahier-barres__svg { display: block; width: 100%; height: auto; overflow: visible; }
.cahier-barres__vide { margin: 0; color: var(--cahier-default, var(--editorial-muted)); font: var(--type-figure-legend); }
.cahier-barres__grille line { stroke: color-mix(in srgb, var(--cahier-theme, var(--cahier-default)) 17%, transparent); stroke-width: var(--cahier-figure-stroke-grid-width, 1); }
.cahier-barres__grille .cahier-barres__axe { stroke: var(--cahier-theme-strong, var(--cahier-default)); stroke-width: var(--cahier-figure-stroke-axis-width, 1.2); }
.cahier-barres__tick { fill: var(--cahier-default, var(--editorial-muted)); font: var(--type-figure-label); font-size: var(--type-figure-tick-size); letter-spacing: var(--type-figure-label-tracking); font-variant-numeric: tabular-nums; }
.cahier-barres__segment { shape-rendering: crispEdges; fill-opacity: 0.86; }
.cahier-barres__valeur { fill: var(--cahier-default, var(--editorial-muted)); font: var(--type-figure-comparison); font-variant-numeric: tabular-nums; }
.cahier-barres__nom { fill: var(--cahier-default, var(--editorial-muted)); font: var(--type-figure-label); font-size: var(--type-figure-tick-size); letter-spacing: var(--type-figure-label-tracking); }
.cahier-barres__indisponible { fill: var(--cahier-default, var(--editorial-muted)); font: var(--type-figure-label); font-size: var(--type-figure-tick-size); font-style: italic; }
.cahier-barres__repere line { stroke: var(--cahier-default, var(--editorial-muted)); stroke-width: 1.2; stroke-dasharray: 5 4; opacity: 0.8; }
.cahier-barres__repere text { fill: var(--cahier-default, var(--editorial-muted)); font: var(--type-figure-label); font-size: var(--type-figure-tick-size); }
.cahier-barres__piste { fill: color-mix(in srgb, var(--cahier-theme, var(--cahier-default)) 7%, transparent); }
.cahier-barres__choix { fill: color-mix(in srgb, var(--red, var(--accent-primary)) 8%, transparent); stroke: color-mix(in srgb, var(--red, var(--accent-primary)) 45%, transparent); stroke-width: 1; }
.cahier-barres__barre[role="button"] { cursor: pointer; outline: none; }
.cahier-barres__barre[role="button"]:focus-visible .cahier-barres__choix { stroke-width: 2; }
.cahier-barres__barre--glissee { opacity: 0.55; }
.cahier-barres__ajout { cursor: pointer; }
.cahier-barres__ajout circle { fill: transparent; stroke: var(--red, var(--accent-primary)); stroke-dasharray: 3 2; }
.cahier-barres__ajout text { fill: var(--red, var(--accent-primary)); font: 600 0.75rem/1 var(--font-figure-label, var(--font-body)); }
.cahier-barres__ajout:focus-visible circle { stroke-width: 2; }
.cahier-barres__legende { list-style: none; margin: 0; padding: 0; display: flex; flex-wrap: wrap; gap: 4px 14px; }
.cahier-barres__legende-entree { display: inline-flex; align-items: center; gap: 6px; color: var(--cahier-default, var(--editorial-muted)); font: var(--type-figure-legend); min-width: 0; overflow-wrap: anywhere; }
.cahier-barres__legende-entree[data-indisponible] { font-style: italic; }
.cahier-barres__pastille { inline-size: 0.62rem; block-size: 0.62rem; flex: none; border-radius: 2px; }
</style>
