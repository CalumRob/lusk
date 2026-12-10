<script setup lang="ts">
/**
 * Le dessin d'une Figure de Barres (#1369), partagé par Modifier et Aperçu.
 *
 * Même cadre que le nuage : `CahierFigureFrame` pour la boîte, `CahierFigureAxes`
 * et `CahierFigureAxisLabels` pour les axes, `CahierFigureTooltip` pour les
 * valeurs. Le titre de l'axe des valeurs et la légende sont des textes de
 * Figure (nœuds du document), jamais redessinés ici.
 *
 * Barres verticales (Colonnes) ou horizontales (Lignes), piles ordonnées,
 * repère en pointillés, échelle 0–100 % sur fond pâle. Aucune valeur n'est
 * imprimée sur une barre : elle vit dans l'infobulle. Une barre sans valeur
 * garde sa place et son nom, marquée « non disponible » : jamais un zéro.
 *
 * La largeur est MESURÉE : le viewBox vaut la largeur réelle en pixels CSS,
 * donc les jetons de typographie du Cahier gardent leur taille et les noms
 * s'enroulent selon la place (jamais réduits à une ellipse).
 *
 * `interactive` en fait la toile de l'Atelier : chaque barre est un bouton
 * (sélection au clic/clavier, glisser pour réordonner) et « + » ferme l'axe.
 * Aucune règle de composition ici : le modèle est déjà composé.
 */
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'

import CahierFigureAxes from '@/fiche/prototype/CahierFigureAxes.vue'
import CahierFigureAxisLabels from '@/fiche/prototype/CahierFigureAxisLabels.vue'
import CahierFigureFrame from '@/fiche/prototype/CahierFigureFrame.vue'
import CahierFigureTooltip from '@/fiche/prototype/CahierFigureTooltip.vue'
import type { CahierFigureAxisTick, CahierFigureGeometry, CahierTooltipRow } from '@/fiche/cahierFigureGrammaire'
import { CAHIER_FIGURE_GEOMETRY } from '@/fiche/cahierFigureGrammaire'
import {
  FIGURE_BARRES_AJOUTER_LABEL, FIGURE_BARRES_MODIFIER_NOM_LABEL, FIGURE_BARRES_NOM_AUTO_LABEL,
  FIGURE_BARRES_NON_DISPONIBLE_LABEL, FIGURE_BARRES_TOTAL_LABEL,
} from '@/cahier/content'
import { sansPrefixe } from '@/cahier/figure/barres/modele'
import type { FigureBarsModel } from '@/cahier/figure/barres/types'
import type { HauteurFigure } from '@/cahier/document'
import { measureAxisTitle } from '@/cahier/figure/cahierAxisTitleMesure'
import { rotatedAxisTitleRail, wrapRotatedAxisTitle } from '@/cahier/figure/cahierAxisTitle'
import {
  CAHIER_SCATTER_HEIGHTS, scatterTooltipAnchor, type ScatterTitleBox,
} from './cahierScatterGeometry'

const props = withDefaults(defineProps<{
  bars: FigureBarsModel
  title?: string
  height?: HauteurFigure
  /** Hauteur explicite en unités du viewBox (la toile de l'Atelier : un aperçu, moitié de la figure). */
  heightPx?: number
  /** « modele » : l'atelier (Modèle) ; « lecteur » : le Cahier du lecteur. */
  mode?: 'modele' | 'lecteur'
  loading?: boolean
  /** Le titre de l'axe tourné (le texte de Figure) : il réserve son rail à gauche. */
  yTitle?: string
  /** La toile de l'Atelier : barres cliquables, réordonnables, « + » sur l'axe. */
  interactive?: boolean
  /** La figure de la page en Modifier : les noms de barres s'y éditent en place, comme les autres textes. */
  editableLabels?: boolean
  /** La barre choisie, nommée par son id stable — jamais par sa place dessinée. */
  selectedBar?: string | null
}>(), {
  title: '',
  height: 'normal',
  mode: 'lecteur',
  loading: false,
  yTitle: '',
  interactive: false,
  editableLabels: false,
  selectedBar: null,
})

const emit = defineEmits<{
  selectBar: [barId: string]
  reorder: [fromId: string, toId: string]
  addBar: []
  editBarLabel: [barId: string, label: string | null]
  geometry: [box: ScatterTitleBox]
}>()

/** L'id stable d'une barre dessinée (repli : sa clé de modèle). */
function idDe(index: number): string {
  const barre = props.bars.bars[index]
  return barre?.id ?? barre?.key ?? `barre-${index}`
}

/* ------------------------------------------------ largeur mesurée */
const trace = ref<HTMLElement | null>(null)
const largeur = ref(640)
let observateur: ResizeObserver | null = null
/** Le dessin n'existe pas toujours (rien à tracer) : on mesure dès qu'il paraît. */
watch(trace, (el) => {
  observateur?.disconnect()
  observateur = null
  if (!el) return
  largeur.value = el.clientWidth || 640
  if (typeof ResizeObserver !== 'undefined') {
    observateur = new ResizeObserver(() => { largeur.value = trace.value?.clientWidth || 640 })
    observateur.observe(el)
  }
}, { flush: 'post' })
onMounted(() => {
  if (trace.value) largeur.value = trace.value.clientWidth || 640
})
onBeforeUnmount(() => observateur?.disconnect())

const horizontale = computed(() => props.bars.orientation === 'lignes')
const nombre = computed(() => props.bars.bars.length)
const emplacements = computed(() => Math.max(1, nombre.value + (props.interactive ? 1 : 0)))
const hauteurTotale = computed(() => props.heightPx ?? CAHIER_SCATTER_HEIGHTS[props.height])

/* ------------------------------------------------ géométrie : celle du nuage */
const MARGE = CAHIER_FIGURE_GEOMETRY.margin
const HAUT = 16
const LARGEUR_CARACTERE = 7.4
const INTERLIGNE = 13

const titreTourne = computed(() => wrapRotatedAxisTitle(
  props.yTitle, Math.max(1, hauteurTotale.value - HAUT - MARGE.bottom - 12), measureAxisTitle,
))

/** La part gauche des noms (Lignes) : de quoi enrouler, jamais une ellipse. */
const zoneNoms = computed(() => Math.min(180, Math.max(104, Math.round(largeur.value * 0.34))))

const creneauColonnes = computed(() => {
  const gauche = Math.max(MARGE.left, rotatedAxisTitleRail(titreTourne.value, MARGE.left))
  return Math.max(1, largeur.value - gauche - MARGE.right) / emplacements.value
})
const tourner = computed(() => !horizontale.value && (props.bars.inclineLabels || creneauColonnes.value < 52))

const maxLignes = computed(() => (horizontale.value
  ? Math.max(6, Math.floor((zoneNoms.value - 16) / LARGEUR_CARACTERE))
  : Math.max(4, Math.floor((creneauColonnes.value - 12) / LARGEUR_CARACTERE))))

function couper(texte: string, max: number): string {
  if (texte.length <= max) return texte
  return `${texte.slice(0, Math.max(1, max - 1)).trimEnd()}…`
}

/** Enroule un nom ; au-delà du maximum, la dernière ligne est coupée. */
function envelopper(texte: string, maxChars: number, maxLignesNom = 3): string[] {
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
  if (lignes.length <= maxLignesNom) return lignes
  const garde = lignes.slice(0, maxLignesNom - 1)
  garde.push(couper(lignes.slice(maxLignesNom - 1).join(' '), maxChars))
  return garde
}

/**
 * Inclinées à 45°, les étiquettes se montrent ENTIÈRES (#1369) : ni ellipse ni
 * coupe — la marge du bas (et celle de gauche pour la première barre) grandit
 * de la projection du plus long libellé, dans la Figure.
 */
const plusLongNom = computed(() => props.bars.bars.reduce((maximum, barre) => Math.max(maximum, barre.name.length), 0))
const debordementIncline = computed(() => plusLongNom.value * LARGEUR_CARACTERE * Math.SQRT1_2)

function lignesNom(index: number): string[] {
  const nom = props.bars.bars[index]?.name ?? ''
  if (horizontale.value) return envelopper(nom, maxLignes.value, 3)
  if (tourner.value) return [nom]
  return envelopper(nom, maxLignes.value, 3)
}

const basNoms = computed(() => {
  if (horizontale.value) return MARGE.bottom
  if (tourner.value) {
    const reserve = Math.max(96, hauteurTotale.value - HAUT - 64)
    return Math.min(Math.max(96, Math.ceil(debordementIncline.value) + 30), reserve)
  }
  const lignes = Math.max(1, ...props.bars.bars.map((_, i) => lignesNom(i).length))
  return Math.max(MARGE.bottom, 26 + lignes * INTERLIGNE)
})

const marges = computed<CahierFigureGeometry['margin']>(() => {
  if (horizontale.value) {
    const rail = rotatedAxisTitleRail(titreTourne.value, 0)
    return { top: HAUT, right: MARGE.right, bottom: MARGE.bottom, left: zoneNoms.value + rail }
  }
  let gauche = Math.max(MARGE.left, rotatedAxisTitleRail(titreTourne.value, MARGE.left))
  if (tourner.value) {
    // La première étiquette inclinée file vers la gauche : sa marge lui laisse
    // la place de s'étendre entière dans la Figure.
    const plafond = Math.max(gauche, Math.floor(largeur.value * 0.35))
    for (let passe = 0; passe < 2; passe++) {
      const creneauEstime = Math.max(1, largeur.value - gauche - MARGE.right) / emplacements.value
      gauche = Math.min(plafond, Math.max(gauche, Math.ceil(debordementIncline.value - creneauEstime / 2) + 8))
    }
  }
  return {
    top: HAUT,
    right: MARGE.right,
    bottom: basNoms.value,
    left: gauche,
  }
})
const geometrie = computed<CahierFigureGeometry>(() => ({
  width: largeur.value,
  height: hauteurTotale.value,
  margin: marges.value,
}))
const zone = computed(() => ({
  largeur: Math.max(40, largeur.value - marges.value.left - marges.value.right),
  hauteur: Math.max(40, hauteurTotale.value - marges.value.top - marges.value.bottom),
}))
const creneau = computed(() => (horizontale.value ? zone.value.hauteur : zone.value.largeur) / emplacements.value)
const epaisseur = computed(() => Math.min(horizontale.value ? 26 : 44, Math.max(8, creneau.value * 0.55)))

/** La boîte du titre tourné : celle de la géométrie réelle (le texte la suit par CSS). */
const boite = computed<ScatterTitleBox>(() => ({
  plotHeight: zone.value.hauteur,
  bottomMargin: marges.value.bottom,
  centreFromTop: marges.value.top + zone.value.hauteur / 2,
}))
watch(boite, (b) => emit('geometry', b), { flush: 'post' })
onMounted(() => emit('geometry', boite.value))

/* ------------------------------------------------ échelle des valeurs */
const minimum = computed(() => props.bars.minimum)
const maximum = computed(() => Math.max(props.bars.maximum, minimum.value + 1e-9))

const nombreFr = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 })
function format(valeur: number): string { return nombreFr.format(valeur) }
function valeurAvecUnite(valeur: number): string {
  return props.bars.unit ? `${format(valeur)} ${props.bars.unit}` : format(valeur)
}

function pos(valeur: number): number {
  const t = Math.max(0, Math.min(1, (valeur - minimum.value) / (maximum.value - minimum.value)))
  return horizontale.value
    ? marges.value.left + t * zone.value.largeur
    : marges.value.top + (1 - t) * zone.value.hauteur
}
const base = computed(() => pos(Math.max(0, minimum.value)))

function centre(i: number): number {
  return (horizontale.value ? marges.value.top : marges.value.left) + creneau.value * (i + 0.5)
}

/** Les graduations de valeur (étiquetées) et de catégorie (traits seuls) : celles du cadre partagé. */
const graduationsValeur = computed<CahierFigureAxisTick[]>(() => props.bars.ticks.map((tick) => ({
  key: `v-${tick}`, position: pos(tick), label: format(tick),
})))
const graduationsCategorie = computed<CahierFigureAxisTick[]>(() => props.bars.bars.map((barre, i) => ({
  key: `c-${barre.key}`, position: centre(i), label: null,
})))
const xTicks = computed(() => (horizontale.value ? graduationsValeur.value : graduationsCategorie.value))
const yTicks = computed(() => (horizontale.value ? graduationsCategorie.value : graduationsValeur.value))
const etiquettesX = computed(() => (horizontale.value ? graduationsValeur.value : []))
const etiquettesY = computed(() => (horizontale.value ? [] : graduationsValeur.value))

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

/** Le repère dans le cadre : « Objectif » (ou la valeur) toujours lisible. */
const repere = computed(() => props.bars.repere)

function yNom(index: number): number {
  if (horizontale.value) return centre(index) + 4 - (lignesNom(index).length - 1) * (INTERLIGNE / 2)
  return marges.value.top + zone.value.hauteur + 22
}
function xNom(index: number): number {
  return horizontale.value ? marges.value.left - 14 : centre(index)
}

/* ------------------------------------------------ infobulle (le mécanisme partagé) */
const actif = ref<number | null>(null)
const tooltipId = `cahier-barres-tooltip-${Math.random().toString(36).slice(2, 9)}`

const contenu = computed<{ title: string; subtitle?: string; rows: CahierTooltipRow[] } | null>(() => {
  const barre = actif.value === null ? null : props.bars.bars[actif.value]
  if (!barre) return null
  const rows: CahierTooltipRow[] = barre.segments.map((segment) => ({
    label: sansPrefixe(segment.cellLabel, props.bars.sharedName),
    value: segment.value === null ? FIGURE_BARRES_NON_DISPONIBLE_LABEL : valeurAvecUnite(segment.value),
    tone: 'neutral',
    markerColor: segment.fill,
  }))
  if (barre.segments.length > 1 && barre.total !== null) {
    rows.push({ label: FIGURE_BARRES_TOTAL_LABEL, value: valeurAvecUnite(barre.total), tone: 'neutral' })
  }
  return { title: barre.name, subtitle: barre.territory?.nom, rows }
})

const ancre = computed(() => {
  const index = actif.value
  const barre = index === null ? null : props.bars.bars[index]
  if (index === null || !barre) return { x: '50%', y: '8px', above: false }
  const fin = pos(barre.total ?? 0)
  const point = horizontale.value ? { x: fin, y: centre(index) } : { x: centre(index), y: fin }
  return scatterTooltipAnchor(point, geometrie.value, largeur.value, 0)
})

/* ------------------------------------------------ interaction */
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
  const depart = horizontale.value ? marges.value.top : marges.value.left
  const index = Math.floor((position - depart) / creneau.value)
  return Math.max(0, Math.min(nombre.value - 1, index))
}
function onPointerDown(index: number, e: PointerEvent): void {
  // Le glisser vaut sous tout tri : la toile passe alors en « Ordre manuel »
  // en gardant l'ordre dessiné (voir `deplacerBarreParIds`).
  if (!props.interactive) return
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
  if (de !== null && vers !== null && de !== vers) emit('reorder', idDe(de), idDe(vers))
}
function selectionner(index: number): void {
  if (props.interactive) emit('selectBar', idDe(index))
}
function survol(index: number | null): void {
  if (glissee.value === null) actif.value = index
}
/** Au toucher, l'infobulle reste après le doigt : un second appui la ferme. */
let typePointeur = 'mouse'
function pointeurPose(e: PointerEvent): void { typePointeur = e.pointerType }
function quitter(e: PointerEvent): void { if (e.pointerType === 'mouse') survol(null) }
function toucher(index: number): void {
  if (props.interactive || typePointeur === 'mouse') return
  actif.value = actif.value === index ? null : index
}
/* ------------------------------------------------ édition du nom d'une barre */
const peutEditerNom = computed(() => props.interactive || props.editableLabels)
const edition = ref<{ barId: string; texte: string } | null>(null)
const barreEditee = computed(() => (edition.value
  ? props.bars.bars.find((barre) => (barre.id ?? barre.key) === edition.value!.barId) ?? null
  : null))
const indexEdite = computed(() => (edition.value
  ? props.bars.bars.findIndex((barre) => (barre.id ?? barre.key) === edition.value!.barId)
  : -1))
const editionStyle = computed(() => {
  const i = indexEdite.value
  if (i < 0) return {}
  const x = horizontale.value ? Math.max(0, xNom(i) - 180) : xNom(i)
  return {
    left: `${Math.min(100, Math.max(0, (x / Math.max(1, largeur.value)) * 100))}%`,
    top: `${Math.min(100, Math.max(0, (yNom(i) / Math.max(1, geometrie.value.height)) * 100))}%`,
    transform: horizontale.value ? 'translate(0, -50%)' : tourner.value ? 'translate(-50%, -130%)' : 'translate(-50%, -150%)',
  }
})
function debuterEdition(index: number): void {
  if (!peutEditerNom.value) return
  const barre = props.bars.bars[index]
  if (!barre) return
  edition.value = { barId: idDe(index), texte: barre.name }
  if (props.interactive) emit('selectBar', idDe(index))
  void nextTick(() => {
    const champ = trace.value?.querySelector<HTMLInputElement>('[data-edition-nom]')
    champ?.focus()
    champ?.select()
  })
}
/**
 * Un appui sur l'étiquette ne démarre jamais le glisser de la barre : sans ce
 * garde, la capture du pointeur par la barre avale le clic de l'étiquette et
 * le nom ne s'édite jamais (vérifié au clic réel, #1369 r7).
 */
function onTickPointerDown(e: PointerEvent): void {
  if (peutEditerNom.value) e.stopPropagation()
}
function validerEdition(): void {
  const enCours = edition.value
  if (!enCours) return
  const barre = barreEditee.value
  edition.value = null
  const texte = enCours.texte.trim()
  const automatique = barre?.defaultName ?? barre?.name ?? texte
  emit('editBarLabel', enCours.barId, !texte || texte === automatique ? null : texte)
}
function annulerEdition(): void { edition.value = null }
function reinitialiserEdition(): void {
  const enCours = edition.value
  if (!enCours) return
  edition.value = null
  emit('editBarLabel', enCours.barId, null)
}
function onKeydown(e: KeyboardEvent): void {
  if (e.key === 'Escape') { actif.value = null; return }
  if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft' && e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
  if (!nombre.value) return
  e.preventDefault()
  const delta = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : -1
  actif.value = ((actif.value ?? (delta > 0 ? -1 : 0)) + delta + nombre.value) % nombre.value
}
watch(() => props.bars, () => { actif.value = null })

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
</script>

<template>
  <div
    v-if="!absentAuModele"
    class="cahier-barres"
    :data-orientation="bars.orientation"
    :data-echelle-pourcent="bars.percentScale ? '' : undefined"
    :data-chargement="loading ? '' : undefined"
    :data-interactive="interactive ? '' : undefined"
  >
    <CahierFigureFrame v-if="dessinerSvg" size="wide" :geometry="geometrie" class="cahier-barres__cadre">
      <template #plot>
        <div ref="trace" class="cahier-barres__trace" :style="{ aspectRatio: `${geometrie.width} / ${geometrie.height}` }">
          <svg
            ref="svg"
            class="cahier-barres__svg"
            :viewBox="`0 0 ${geometrie.width} ${geometrie.height}`"
            :role="interactive ? 'group' : 'img'"
            :tabindex="interactive ? undefined : 0"
            :aria-label="description"
            :aria-describedby="actif !== null && !interactive ? tooltipId : undefined"
            @pointermove="onPointerMove"
            @pointerup="onPointerUp"
            @pointercancel="onPointerUp"
            @keydown="onKeydown"
            @blur="survol(null)"
          >
            <!-- Échelle 0–100 % : le fond pâle porte l'étendue complète. -->
            <rect
              v-if="bars.percentScale"
              class="cahier-barres__piste"
              data-piste="100"
              :x="horizontale ? pos(0) : marges.left"
              :y="horizontale ? marges.top : pos(100)"
              :width="horizontale ? pos(100) - pos(0) : zone.largeur"
              :height="horizontale ? zone.hauteur : pos(0) - pos(100)"
            />

            <g class="cahier-barres__grille" aria-hidden="true">
              <template v-for="tick in bars.ticks" :key="`t-${tick}`">
                <line
                  v-if="horizontale"
                  :x1="pos(tick)" :x2="pos(tick)" :y1="marges.top" :y2="marges.top + zone.hauteur"
                />
                <line
                  v-else
                  :x1="marges.left" :x2="marges.left + zone.largeur" :y1="pos(tick)" :y2="pos(tick)"
                />
              </template>
            </g>

            <!-- Les axes et leurs graduations : ceux du cadre partagé, comme le nuage. -->
            <CahierFigureAxes :geometry="geometrie" :x-ticks="xTicks" :y-ticks="yTicks" :show-labels="false" />

            <!-- Repère : une ligne en pointillés, son libellé toujours DANS le cadre. -->
            <g v-if="repere" class="cahier-barres__repere" data-repere aria-hidden="true">
              <line
                v-if="horizontale"
                :x1="pos(repere.value)" :x2="pos(repere.value)"
                :y1="marges.top" :y2="marges.top + zone.hauteur"
              />
              <line
                v-else
                :x1="marges.left" :x2="marges.left + zone.largeur"
                :y1="pos(repere.value)" :y2="pos(repere.value)"
              />
              <text
                v-if="horizontale"
                :x="Math.min(pos(repere.value) + 4, largeur - 4)"
                :y="marges.top + 10"
                :text-anchor="pos(repere.value) > marges.left + zone.largeur / 2 ? 'end' : 'start'"
              >{{ repere.label || format(repere.value) }}</text>
              <text
                v-else
                :x="marges.left + zone.largeur - 2"
                :y="pos(repere.value) - 4 < marges.top + 10 ? pos(repere.value) + 13 : pos(repere.value) - 4"
                text-anchor="end"
              >{{ repere.label || format(repere.value) }}</text>
            </g>

            <g
              v-for="(barre, index) in bars.bars"
              :key="barre.key"
              class="cahier-barres__barre"
              :class="{ 'cahier-barres__barre--choisie': interactive && selectedBar === idDe(index), 'cahier-barres__barre--glissee': interactive && glissee === index, 'cahier-barres__barre--active': actif === index }"
              :data-barre="index"
              :data-barre-id="idDe(index)"
              :data-nom="barre.name"
              :data-total="barre.total ?? 'absent'"
              :data-indisponible="barre.missing ? '' : undefined"
              :tabindex="interactive ? 0 : undefined"
              :role="interactive ? 'button' : undefined"
              :aria-label="interactive ? `${barre.name}${barre.missing ? ` : ${FIGURE_BARRES_NON_DISPONIBLE_LABEL}` : ''}` : undefined"
              :aria-pressed="interactive ? selectedBar === idDe(index) : undefined"
              @click="selectionner(index); toucher(index)"
              @keydown.enter.prevent="selectionner(index)"
              @keydown.space.prevent="selectionner(index)"
              @pointerdown="pointeurPose($event); onPointerDown(index, $event)"
              @pointerenter="$event.pointerType === 'mouse' && survol(index)"
              @pointerleave="quitter($event)"
              @focus="survol(index)"
              @blur="survol(null)"
            >
              <!-- Toute la tranche de la barre se survole, pas seulement son trait. -->
              <rect
                class="cahier-barres__zone"
                :x="horizontale ? marges.left : centre(index) - creneau / 2"
                :y="horizontale ? centre(index) - creneau / 2 : marges.top"
                :width="horizontale ? zone.largeur : creneau"
                :height="horizontale ? creneau : zone.hauteur"
              />
              <rect
                v-if="interactive && selectedBar === idDe(index)"
                class="cahier-barres__choix"
                :x="horizontale ? marges.left : centre(index) - epaisseur / 2 - 4"
                :y="horizontale ? centre(index) - epaisseur / 2 - 4 : marges.top"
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
              </template>
              <text
                v-else
                class="cahier-barres__indisponible"
                :x="horizontale ? base + 6 : centre(index)"
                :y="horizontale ? centre(index) + 4 : base - 6"
                :text-anchor="horizontale ? 'start' : 'middle'"
                data-etat="indisponible"
              >{{ loading ? '…' : FIGURE_BARRES_NON_DISPONIBLE_LABEL }}</text>

              <text
                class="cahier-barres__nom cahier-figure-tick-label"
                :class="{ 'cahier-barres__nom--editable': peutEditerNom }"
                :data-nom-barre="idDe(index)"
                :tabindex="peutEditerNom ? 0 : undefined"
                :role="peutEditerNom ? 'button' : undefined"
                :aria-label="peutEditerNom ? `${FIGURE_BARRES_MODIFIER_NOM_LABEL} : ${barre.name}` : undefined"
                :x="xNom(index)"
                :y="yNom(index)"
                :text-anchor="horizontale ? 'end' : tourner ? 'end' : 'middle'"
                :transform="!horizontale && tourner ? `rotate(-45 ${centre(index)} ${yNom(index)})` : undefined"
                @pointerdown="onTickPointerDown"
                @click.stop="debuterEdition(index)"
                @keydown.stop.enter.prevent="debuterEdition(index)"
                @keydown.stop.space.prevent="debuterEdition(index)"
              >
                <tspan
                  v-for="(ligne, i) in lignesNom(index)"
                  :key="i"
                  :x="xNom(index)"
                  :dy="i === 0 ? 0 : INTERLIGNE"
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
                :cx="horizontale ? marges.left : centre(nombre)"
                :cy="horizontale ? centre(nombre) : base"
                r="9"
              />
              <text
                :x="horizontale ? marges.left : centre(nombre)"
                :y="horizontale ? centre(nombre) + 4 : base + 4"
                text-anchor="middle"
                aria-hidden="true"
              >+</text>
            </g>
          </svg>
          <div
            v-if="peutEditerNom && edition && barreEditee"
            class="cahier-barres__edition"
            data-edition-nom-boite
            :style="editionStyle"
          >
            <input
              v-model="edition.texte"
              data-edition-nom
              type="text"
              maxlength="120"
              :aria-label="`${FIGURE_BARRES_MODIFIER_NOM_LABEL} : ${barreEditee.defaultName ?? barreEditee.name}`"
              @keydown.stop.enter.prevent="validerEdition"
              @keydown.stop.esc.prevent="annulerEdition"
              @blur="validerEdition"
            />
            <button
              v-if="barreEditee.customLabel"
              type="button"
              class="cahier-barres__edition-auto"
              data-edition-auto
              @pointerdown.prevent="reinitialiserEdition"
              @click.stop.prevent="reinitialiserEdition"
            >{{ FIGURE_BARRES_NOM_AUTO_LABEL }}</button>
          </div>
          <CahierFigureAxisLabels :geometry="geometrie" :x-ticks="etiquettesX" :y-ticks="etiquettesY" />
          <CahierFigureTooltip
            v-if="contenu"
            :id="tooltipId"
            class="cahier-figure-tooltip--chart cahier-barres__infobulle"
            :class="{ 'is-above': ancre.above }"
            :style="{ pointerEvents: 'none', maxWidth: `${Math.max(0, largeur - 24)}px` }"
            :title="contenu.title"
            :subtitle="contenu.subtitle"
            :anchor="{ x: ancre.x, y: ancre.y }"
            aria-live="polite"
            :rows="contenu.rows"
          />
        </div>
      </template>
    </CahierFigureFrame>

    <p v-if="montrerMessage" class="cahier-barres__vide" role="status">
      {{ loading ? 'Chargement des valeurs…' : (bars.emptyText ?? FIGURE_BARRES_NON_DISPONIBLE_LABEL) }}
    </p>
  </div>
</template>

<style scoped>
.cahier-barres { min-width: 0; width: 100%; }
.cahier-barres__trace { position: relative; width: 100%; -webkit-tap-highlight-color: transparent; }
.cahier-barres__svg { display: block; width: 100%; height: 100%; overflow: visible; user-select: none; }
.cahier-barres__svg:focus-visible { outline: var(--focus-ring); outline-offset: -2px; }
.cahier-barres__vide { margin: 0; color: var(--cahier-default, var(--editorial-muted)); font: var(--type-figure-legend); }
.cahier-barres__grille line { stroke: color-mix(in srgb, var(--cahier-theme, var(--cahier-default)) 17%, transparent); stroke-width: var(--cahier-figure-stroke-grid-width, 1); }
.cahier-barres__zone { fill: transparent; }
.cahier-barres__segment { shape-rendering: crispEdges; fill-opacity: 0.86; }
.cahier-barres__barre--active .cahier-barres__segment { fill-opacity: 1; }
.cahier-barres__nom { font-size: var(--type-figure-tick-size); letter-spacing: var(--type-figure-label-tracking); }
.cahier-barres__nom--editable { cursor: text; }
.cahier-barres__nom--editable:hover { text-decoration: underline; }
.cahier-barres__edition {
  position: absolute; z-index: 3; display: flex; align-items: center; gap: 4px;
  max-width: 240px; padding: 3px; background: var(--paper, #fff);
  border: 1px solid var(--red, var(--accent-primary)); box-shadow: 0 2px 10px color-mix(in srgb, var(--ink) 18%, transparent);
}
.cahier-barres__edition input {
  min-width: 0; width: 160px; min-height: 1.7rem; padding: 0.1rem 0.3rem;
  border: 1px solid color-mix(in srgb, var(--cahier-default) 35%, transparent);
  background: var(--paper, #fff); color: var(--ink, var(--cahier-default));
  font: 500 0.82rem/1.3 var(--font-body);
}
.cahier-barres__edition-auto {
  min-height: 1.7rem; padding: 0 0.45rem; border: 1px solid color-mix(in srgb, var(--cahier-default) 35%, transparent);
  background: transparent; color: var(--text-secondary); font: 500 0.75rem/1.2 var(--font-body); cursor: pointer; white-space: nowrap;
}
.cahier-barres__indisponible { fill: var(--cahier-default, var(--editorial-muted)); font: var(--type-figure-label); font-size: var(--type-figure-tick-size); font-style: italic; }
.cahier-barres__repere line { stroke: var(--ink, var(--cahier-default)); stroke-width: 1.8; stroke-dasharray: 7 5; opacity: 0.85; }
.cahier-barres__repere text { fill: var(--ink, var(--cahier-default)); stroke: var(--paper, #fff); stroke-width: 3px; paint-order: stroke; font: var(--type-figure-label); font-size: var(--type-figure-tick-size); }
.cahier-barres__piste { fill: color-mix(in srgb, var(--cahier-theme, var(--cahier-default)) 7%, transparent); }
.cahier-barres__choix { fill: color-mix(in srgb, var(--red, var(--accent-primary)) 8%, transparent); stroke: color-mix(in srgb, var(--red, var(--accent-primary)) 45%, transparent); stroke-width: 1; }
.cahier-barres__barre[role="button"] { cursor: pointer; outline: none; }
.cahier-barres__barre[role="button"]:focus-visible .cahier-barres__choix { stroke-width: 2; }
.cahier-barres__barre--glissee { opacity: 0.55; }
.cahier-barres__ajout { cursor: pointer; }
.cahier-barres__ajout circle { fill: transparent; stroke: var(--red, var(--accent-primary)); stroke-dasharray: 3 2; }
.cahier-barres__ajout text { fill: var(--red, var(--accent-primary)); font: 600 0.75rem/1 var(--font-figure-label, var(--font-body)); }
.cahier-barres__ajout:focus-visible circle { stroke-width: 2; }
.cahier-barres__infobulle.is-above { transform: translate(-50%, -100%); }
</style>
