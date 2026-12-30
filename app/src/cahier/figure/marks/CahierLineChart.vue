<script setup lang="ts">
/**
 * Le dessin d'une Figure Courbe (#1471), partagé par Modifier et Aperçu.
 *
 * Même cadre que le nuage et les barres : `CahierFigureFrame` pour la boîte,
 * `CahierFigureAxes` et `CahierFigureAxisLabels` pour les axes,
 * `CahierFigureTooltip` pour les valeurs, `RepereFigure` pour le repère.
 *
 * Une polyligne par trait CONTINU de série : un trou coupe le trait, jamais un
 * segment par-dessus une absence. Les points disponibles portent un marqueur ;
 * un point que ses voisins ne rejoignent pas est marqué comme isolé (anneau).
 * Une série sans aucun point reste dans la légende, « non disponible ».
 * Aucune règle de composition ici : le modèle est déjà composé.
 */
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'

import CahierFigureAxes from '@/fiche/prototype/CahierFigureAxes.vue'
import CahierFigureAxisLabels from '@/fiche/prototype/CahierFigureAxisLabels.vue'
import CahierFigureFrame from '@/fiche/prototype/CahierFigureFrame.vue'
import CahierFigureTooltip from '@/fiche/prototype/CahierFigureTooltip.vue'
import RepereFigure from '@/cahier/figure/repere/RepereFigure.vue'
import type { CahierFigureAxisTick, CahierFigureGeometry, CahierTooltipRow } from '@/fiche/cahierFigureGrammaire'
import { CAHIER_FIGURE_GEOMETRY } from '@/fiche/cahierFigureGrammaire'
import {
  CAHIER_FIGURE_STROKE, cahierFigureStrokeVars,
} from '@/fiche/prototype/cahierFigureNativeGeometry'
import {
  FIGURE_BARRES_NON_DISPONIBLE_LABEL, FIGURE_COURBE_AJOUTER_LABEL, FIGURE_RETENTER_LABEL, FIGURE_VALEURS_CHARGEMENT_TEXT,
  figureCourbeDescriptionLabel,
} from '@/cahier/content'
import type { FigureCourbeModel, FigureCourbeSerieModel } from '@/cahier/figure/courbe/types'
import { formaterEtiquetteAxe } from '@/cahier/figure/axesPresentation'
import { presentationAxeParDefaut, type FigureAxisPresentationResolue } from '@/cahier/figure/types'
import { formaterNombreFR } from '@/payload/selectors'
import { idParentModele } from '@/cahier/figure/core/generateur'
import type { HauteurFigure } from '@/cahier/document'
import { measureAxisTitle } from '@/cahier/figure/cahierAxisTitleMesure'
import { rotatedAxisTitleRail, wrapRotatedAxisTitle } from '@/cahier/figure/cahierAxisTitle'
import {
  CAHIER_SCATTER_HEIGHTS, nearestScatterPoint, pointerToViewBox, scatterTooltipAnchor, viewBoxTransform, type ScatterTitleBox,
} from './cahierScatterGeometry'
import {
  BASE_ETIQUETTE_BASSE, DESCENTE_ETIQUETTE, caracteresInclinesMax,
  extensionEtiquettesDroites, extensionEtiquettesInclinees,
  extensionTraitsAxe, margeBasseFigure, reserveMargeBasse,
} from '../margeBasse'
import { tronquerLibelle } from '@/cahier/figure/core/noms'
import { useCahierRenderedBox } from './useCahierRenderedBox'
import FlecheHorsEtendue from './FlecheHorsEtendue.vue'

const props = withDefaults(defineProps<{
  courbe: FigureCourbeModel
  title?: string
  height?: HauteurFigure
  /** Hauteur explicite en unités du viewBox (la toile de l'Atelier : un aperçu). */
  heightPx?: number
  /** « modele » : l'atelier (Modifier) ; « lecteur » : le Cahier du lecteur (Aperçu). */
  mode?: 'modele' | 'lecteur'
  loading?: boolean
  /** Le titre de l'axe tourné (le texte de Figure) : il réserve son rail à gauche. */
  yTitle?: string
  /** La toile de l'Atelier : séries cliquables et « + » sur l'axe. */
  interactive?: boolean
  /** La toile de sélection seule : seuls les clics de série parlent. */
  selectionSeule?: boolean
  /** La série choisie, nommée par son id stable. */
  selectedSerie?: string | null
  /**
   * Sélection multiple (#1488) : les séries choisies, par leur id stable —
   * prime sur `selectedSerie` quand la liste est fournie.
   */
  selectedSeries?: readonly string[] | null
  /** La toile : aucune infobulle (le panneau de la toile montre déjà la valeur). */
  toile?: boolean
  /** L'échec de lecture des valeurs (#1653 round 3) : affiché avec « Réessayer ». */
  errorText?: string
  onReessayer?: () => void
}>(), {
  title: '',
  height: 'normal',
  mode: 'lecteur',
  loading: false,
  errorText: '',
  yTitle: '',
  interactive: false,
  selectionSeule: false,
  selectedSerie: null,
  selectedSeries: null,
  toile: false,
})

const emit = defineEmits<{
  selectSerie: [serieId: string]
  addSerie: []
  geometry: [box: ScatterTitleBox]
}>()

/* ------------------------------------------------ largeur mesurée */
const trace = ref<HTMLElement | null>(null)
const svg = ref<SVGSVGElement | null>(null)
const largeur = ref(640)
/** Boîte rendue du SVG et `preserveAspectRatio` : source unique du pointage et de l'infobulle (#1482). */
const boiteSvg = useCahierRenderedBox(svg)
let observateur: ResizeObserver | null = null
function mesurerLargeur(): void {
  largeur.value = trace.value?.clientWidth || 640
}
watch(trace, (el) => {
  observateur?.disconnect()
  observateur = null
  if (!el) return
  mesurerLargeur()
  if (typeof ResizeObserver !== 'undefined') {
    observateur = new ResizeObserver(() => mesurerLargeur())
    observateur.observe(el)
  }
}, { flush: 'post' })
onMounted(() => {
  if (trace.value) mesurerLargeur()
})
onBeforeUnmount(() => observateur?.disconnect())

const hauteurTotale = computed(() => props.heightPx ?? CAHIER_SCATTER_HEIGHTS[props.height])

/* ------------------------------------------------ géométrie : celle du nuage */
const MARGE = CAHIER_FIGURE_GEOMETRY.margin
const HAUT = 16
const LARGEUR_CARACTERE = 7.4
/** Les jetons de trait partagés (#1024) : largeur, extrémités, grille, axe (#1471). */
const figureStrokeStyle = cahierFigureStrokeVars(CAHIER_FIGURE_STROKE)

const gaucheBase = computed(() => Math.max(MARGE.left, rotatedAxisTitleRail(titreTourne.value, MARGE.left)))
const nombreValeurs = computed(() => Math.max(1, props.courbe.axisValues.length))
/**
 * Le créneau de décision de la rotation (#1613 round 5) : la place des
 * étiquettes AVANT le rail du titre d'axe Y. Décider la rotation depuis ce
 * quantum bien fondé casse le cycle titreTourne → basNoms → tourner →
 * gaucheBase → titreTourne (valeur périmée au premier rendu) : le rail se
 * résout ensuite, depuis le titre déjà replié sur la marge basse résolue.
 */
const creneauDecision = computed<number>(() => Math.max(1, largeur.value - MARGE.left - MARGE.right) / nombreValeurs.value)
const presentationValeur = computed<FigureAxisPresentationResolue>(() => props.courbe.valueAxisPresentation ?? presentationAxeParDefaut())
const presentationCategorie = computed<FigureAxisPresentationResolue>(() => props.courbe.categoryAxisPresentation ?? {
  ...presentationAxeParDefaut(), inclineLabels: props.courbe.inclineLabels,
})
const etiquettesCategorieVisibles = computed(() => presentationCategorie.value.labelsVisible)
const tourner = computed<boolean>(() => etiquettesCategorieVisibles.value
  && (presentationCategorie.value.inclineLabels || creneauDecision.value < 52))

const reserveEtiquettes = computed<number>(() => reserveMargeBasse(hauteurTotale.value, HAUT))

/**
 * Les libellés inclinés sont tronqués à ce qui tient dans la réserve
 * (#1613 round 4) : la marge basse ne plafonne plus jamais sous l'extension
 * réelle — plus de débordement dans la légende, comme les Barres qui
 * tronquent déjà selon leur place disponible.
 */
const caracteresInclinesMaxCourbe = computed<number>(() => caracteresInclinesMax(
  reserveEtiquettes.value, BASE_ETIQUETTE_BASSE + DESCENTE_ETIQUETTE, LARGEUR_CARACTERE,
))
const libellesAffiches = computed<string[]>(() => props.courbe.axisLabels.map((label) => (
  tourner.value ? tronquerLibelle(label, caracteresInclinesMaxCourbe.value) : label
)))
const plusLongLibelle = computed<number>(() => libellesAffiches.value.reduce((maximum, label) => Math.max(maximum, label.length), 0))
const debordementIncline = computed<number>(() => (tourner.value ? plusLongLibelle.value * LARGEUR_CARACTERE * Math.SQRT1_2 : 0))

/** La marge basse partagée (#1613 round 3) : extension réelle des étiquettes + garde. */
const basNoms = computed<number>(() => {
  if (!etiquettesCategorieVisibles.value) return margeBasseFigure(extensionTraitsAxe())
  if (tourner.value) {
    return margeBasseFigure(
      extensionEtiquettesInclinees(debordementIncline.value),
      reserveEtiquettes.value,
    )
  }
  return margeBasseFigure(extensionEtiquettesDroites(1))
})

/**
 * Le titre d'axe Y se replie sur la hauteur réelle du tracé (#1613 round 4 :
 * marge basse émise, plus le 36 fixe partagé) — même loi que le nuage.
 */
const titreTourne = computed(() => wrapRotatedAxisTitle(
  props.yTitle, Math.max(1, hauteurTotale.value - HAUT - basNoms.value - 12), measureAxisTitle,
))

const marges = computed<CahierFigureGeometry['margin']>(() => {
  let gauche = gaucheBase.value
  if (tourner.value && etiquettesCategorieVisibles.value) {
    const plafond = Math.max(gauche, Math.floor(largeur.value * 0.35))
    for (let passe = 0; passe < 2; passe++) {
      // Le premier point touche le bord gauche de la zone : toute la projection
      // de l'étiquette inclinée doit tenir dans la marge, pas la moitié.
      gauche = Math.min(plafond, Math.max(gauche, Math.ceil(debordementIncline.value) + 8))
    }
  }
  return { top: HAUT, right: MARGE.right, bottom: basNoms.value, left: gauche }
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

const boite = computed<ScatterTitleBox>(() => ({
  plotHeight: zone.value.hauteur,
  bottomMargin: marges.value.bottom,
  centreFromTop: marges.value.top + zone.value.hauteur / 2,
}))
watch(boite, (b) => emit('geometry', b), { flush: 'post' })
onMounted(() => emit('geometry', boite.value))

/* ------------------------------------------------ échelle des valeurs */
const minimum = computed(() => props.courbe.minimum)
const maximum = computed(() => Math.max(props.courbe.maximum, minimum.value + 1e-9))

function format(valeur: number): string { return formaterNombreFR(valeur, 1) }
function formatEtiquette(valeur: number): string {
  return formaterEtiquetteAxe(valeur, presentationValeur.value.format)
}
function valeurAvecUnite(valeur: number): string {
  return props.courbe.unit ? `${format(valeur)} ${props.courbe.unit}` : format(valeur)
}

function pos(valeur: number): number {
  const t = Math.max(0, Math.min(1, (valeur - minimum.value) / (maximum.value - minimum.value)))
  return marges.value.top + (1 - t) * zone.value.hauteur
}

/**
 * L'abscisse d'une valeur d'axe : le premier point AU BORD gauche de la zone,
 * le dernier AU BORD droit — aucune marge ajoutée aux extrémités (#1471).
 * Une seule valeur reste centrée.
 */
function abscisse(index: number): number {
  if (nombreValeurs.value <= 1) return marges.value.left + zone.value.largeur / 2
  return marges.value.left + (zone.value.largeur * index) / (nombreValeurs.value - 1)
}

const graduationsValeur = computed<CahierFigureAxisTick[]>(() => props.courbe.ticks.map((tick) => ({
  key: `v-${tick}`, position: pos(tick), label: formatEtiquette(tick),
})))
const graduationsCategorie = computed<CahierFigureAxisTick[]>(() => props.courbe.axisValues.map((valeur, i) => ({
  key: `c-${valeur}`, position: abscisse(i), label: null,
})))
const xTicks = computed(() => graduationsCategorie.value)
const yTicks = computed(() => (presentationValeur.value.ticksVisible ? graduationsValeur.value : []))
const etiquettesX = computed(() => (etiquettesCategorieVisibles.value
  ? libellesAffiches.value.map((label, i) => ({
    key: `c-${props.courbe.axisValues[i] ?? i}`, position: abscisse(i), label,
  }))
  : []))
const etiquettesY = computed(() => (presentationValeur.value.labelsVisible ? graduationsValeur.value : []))

const xNom = (index: number): number => abscisse(index)
function yNom(): number {
  return marges.value.top + zone.value.hauteur + BASE_ETIQUETTE_BASSE
}

/* ------------------------------------------------ traits, points et zones */
interface PointRendu {
  serie: FigureCourbeSerieModel
  index: number
  x: number
  y: number | null
  fille: boolean
  /** Le point est-il DANS l'étendue dessinée (#1612) ? Dehors, il n'est pas marqué. */
  visible: boolean
  /** La clé du point dans la Figure : série + valeur d'axe. */
  key: string
  axisValue: string
  value: number | null
}

interface SerieRendue {
  serie: FigureCourbeSerieModel
  polylignes: string[]
  points: PointRendu[]
}

/**
 * La portion d'un segment DANS l'étendue dessinée (#1612), bornes interpolées
 * au franchissement : le trait est coupé au bord, jamais prolongé le long du
 * bord comme le ferait une simple saturation des coordonnées.
 */
function tronquerSegment(
  a: { x: number; v: number },
  b: { x: number; v: number },
): [{ x: number; v: number }, { x: number; v: number }] | null {
  const delta = b.v - a.v
  if (delta === 0) {
    return a.v >= minimum.value && a.v <= maximum.value ? [a, b] : null
  }
  const tBas = (minimum.value - a.v) / delta
  const tHaut = (maximum.value - a.v) / delta
  const t0 = Math.max(0, Math.min(tBas, tHaut))
  const t1 = Math.min(1, Math.max(tBas, tHaut))
  if (t1 < t0) return null
  const aT = (t: number): { x: number; v: number } => ({ x: a.x + (b.x - a.x) * t, v: a.v + delta * t })
  return [aT(t0), aT(t1)]
}

const seriesRendues = computed<SerieRendue[]>(() => props.courbe.series.map((serie) => {
  const points: PointRendu[] = serie.points.map((point, index) => ({
    serie,
    index,
    x: abscisse(index),
    y: point.value === null ? null : pos(point.value),
    fille: serie.isoles.includes(index),
    visible: point.value !== null && point.value >= minimum.value && point.value <= maximum.value,
    key: `${serie.id}|${point.axisValue}`,
    axisValue: point.axisValue,
    value: point.value,
  }))
  const polylignes: string[] = []
  for (const segment of serie.segments) {
    let courante: Array<{ x: number; v: number }> = []
    const fermer = (): void => {
      if (courante.length > 1) {
        polylignes.push(courante.map((pt) => `${pt.x},${pos(pt.v)}`).join(' '))
      }
      courante = []
    }
    for (let i = 0; i + 1 < segment.length; i++) {
      const a = points[segment[i]!]
      const b = points[segment[i + 1]!]
      if (!a || !b || a.value === null || b.value === null) { fermer(); continue }
      const tronque = tronquerSegment({ x: a.x, v: a.value }, { x: b.x, v: b.value })
      if (!tronque) { fermer(); continue }
      const [c0, c1] = tronque
      const dernier = courante[courante.length - 1]
      if (!dernier) courante = [c0, c1]
      else if (Math.abs(dernier.x - c0.x) < 1e-9 && Math.abs(dernier.v - c0.v) < 1e-9) courante.push(c1)
      else { fermer(); courante = [c0, c1] }
    }
    fermer()
  }
  return { serie, polylignes, points }
}))

const pointsRendus = computed<PointRendu[]>(() => seriesRendues.value.flatMap((entree) => entree.points))

/* ------------------------------------------------ infobulle (le mécanisme partagé) */
const actif = ref<number | null>(null)
const tooltipId = `cahier-courbe-tooltip-${Math.random().toString(36).slice(2, 9)}`

const contenu = computed<{ title: string; subtitle?: string; rows: CahierTooltipRow[] } | null>(() => {
  const point = actif.value === null ? null : pointsRendus.value[actif.value]
  // Un point hors étendue n'est pas dessiné : aucune infobulle pour lui (#1612 retour).
  if (!point || (point.value !== null && !point.visible)) return null
  const modele = point.serie.points[point.index]
  if (!modele) return null
  const parties = [point.serie.territory?.nom ?? null].filter(Boolean)
  return {
    title: point.serie.name,
    subtitle: [modele.axisLabel, ...parties].join(' · '),
    rows: [{
      label: modele.axisLabel,
      value: modele.value === null ? FIGURE_BARRES_NON_DISPONIBLE_LABEL : valeurAvecUnite(modele.value),
      tone: 'neutral',
      markerColor: point.serie.color,
    }],
  }
})

const ancre = computed(() => {
  const point = actif.value === null ? null : pointsRendus.value[actif.value]
  if (!point || point.y === null) return { x: '50%', y: '8px', above: false }
  const boite = boiteSvg.lireBoite()
  return scatterTooltipAnchor({ x: point.x, y: point.y }, geometrie.value, largeur.value, 0, {
    width: boite?.width,
    height: boite?.height,
    preserveAspectRatio: boiteSvg.preserveAspectRatio(),
  })
})

/* ------------------------------------------------ interaction */
function estSelectionnee(serie: FigureCourbeSerieModel): boolean {
  // Une série générée appartient à sa série écrite parente (#1488) : la
  // sélection du parent teinte toutes ses lignes générées.
  const parentId = idParentModele(props.courbe.series, serie.id)
  const ids = parentId === serie.id ? [serie.id] : [serie.id, parentId]
  if (props.selectedSeries !== null && props.selectedSeries !== undefined) {
    return ids.some((candidat) => props.selectedSeries!.includes(candidat))
  }
  return props.selectedSerie !== null && props.selectedSerie !== undefined && ids.includes(props.selectedSerie)
}
function selectionner(serie: FigureCourbeSerieModel): void {
  if (props.interactive) emit('selectSerie', serie.id)
}
/**
 * Un clic sur le dessin (#1482) : le point le plus proche du pointeur dans les
 * unités viewBox (tolérance 12 px CSS, comme la zone de survol) nomme sa série ;
 * un clic sur un trait loin d'un point garde la série du `<g>` cliqué.
 */
function surClicSurface(e: MouseEvent): void {
  if (!props.interactive) return
  const origine = e.target as Element | null
  if (origine?.closest?.('[data-ajouter-serie]')) return
  const cible = origine?.closest?.('[data-serie-id]')
  const idCible = cible?.getAttribute('data-serie-id') ?? null
  const serieCible = idCible === null
    ? null
    : seriesRendues.value.find((entree) => entree.serie.id === idCible)?.serie ?? null
  let seriePointeur: FigureCourbeSerieModel | null = null
  if (Number.isFinite(e.clientX) && Number.isFinite(e.clientY)) {
    const boite = boiteSvg.lireBoite()
    if (boite) {
      const par = boiteSvg.preserveAspectRatio()
      const viewBox = { width: largeur.value, height: hauteurTotale.value }
      const point = pointerToViewBox(e, boite, viewBox, par)
      if (point) {
        const transform = viewBoxTransform(boite, viewBox, par)
        const tolerance = 12 / Math.max(transform.scaleX, transform.scaleY)
        // Seuls les points dessinés sont des candidats au clic : un point hors
        // étendue, plaqué au bord par `pos()`, ne désigne rien (#1612 retour).
        const candidats = pointsRendus.value
          .filter((candidat): candidat is PointRendu & { y: number } => candidat.visible && candidat.y !== null)
          .map((candidat) => ({ x: candidat.x, y: candidat.y, serie: candidat.serie }))
        seriePointeur = nearestScatterPoint(candidats, point.x, point.y, tolerance)?.serie ?? null
      }
    }
  }
  const serie = seriePointeur ?? serieCible
  if (serie) selectionner(serie)
}
function survol(index: number | null): void {
  // Aucune infobulle pour un point non dessiné (#1612 retour) ; le point
  // absent gardant sa zone, son infobulle d'absence reste possible.
  const point = index === null ? null : pointsRendus.value[index]
  if (point && point.value !== null && !point.visible) return
  actif.value = index
}
const indexDePoint = (serieId: string, index: number): number =>
  pointsRendus.value.findIndex((candidat) => candidat.serie.id === serieId && candidat.index === index)

function onKeydown(e: KeyboardEvent): void {
  if (e.key === 'Escape') { actif.value = null; return }
  if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft' && e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
  // Le cycle clavier ne visite que les points dessinés (et les absents, dont
  // l'infobulle dit honnêtement l'absence) — jamais un point hors étendue.
  const eligibles = pointsRendus.value.flatMap((point, index) => (
    point.visible || point.value === null ? [index] : []
  ))
  if (!eligibles.length) return
  e.preventDefault()
  const delta = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : -1
  const courant = eligibles.indexOf(actif.value ?? -1)
  const depart = courant >= 0 ? courant : (delta > 0 ? -1 : 0)
  actif.value = eligibles[(depart + delta + eligibles.length) % eligibles.length]!
}
watch(() => props.courbe, () => { actif.value = null })

/** Le « + » de la toile : au bout de l'axe, dans la marge droite (jamais dans la zone tracée). */
function positionAjout(): { x: number; y: number } {
  const x = Math.min(largeur.value - 10, marges.value.left + zone.value.largeur + Math.min(16, Math.max(10, marges.value.right - 10)))
  return { x, y: marges.value.top + zone.value.hauteur }
}

/* ------------------------------------------------ états */
const seriesPresentes = computed(() => props.courbe.series.length)
// Interactif (la toile d'édition), le cadre se dessine toujours — même loi que
// les Barres (#1663 revue round 5) : une Courbe vide montre ses axes.
const dessinerSvg = computed(() =>
  props.interactive || (seriesPresentes.value > 0 && !props.courbe.toutesIndisponibles))
const montrerMessage = computed(() => !dessinerSvg.value && (props.mode === 'lecteur' || Boolean(props.errorText)))
const absentAuModele = computed(() => seriesPresentes.value === 0 && props.mode === 'modele' && !props.interactive && !props.loading && !props.errorText)

const description = computed(() => figureCourbeDescriptionLabel(
  props.title,
  seriesPresentes.value,
  props.courbe.unit,
  props.courbe.toutesIndisponibles,
))
</script>

<template>
  <div
    v-if="!absentAuModele"
    class="cahier-courbe"
    :style="figureStrokeStyle"
    :data-chargement="loading ? '' : undefined"
    :data-interactive="interactive ? '' : undefined"
  >
    <CahierFigureFrame v-if="dessinerSvg" size="wide" :geometry="geometrie" class="cahier-courbe__cadre">
      <template #plot>
        <div ref="trace" class="cahier-courbe__trace" :style="{ aspectRatio: `${geometrie.width} / ${geometrie.height}` }">
          <svg
            ref="svg"
            class="cahier-courbe__svg"
            :viewBox="`0 0 ${geometrie.width} ${geometrie.height}`"
            :role="interactive ? 'group' : 'img'"
            :tabindex="interactive ? undefined : 0"
            :aria-label="description"
            :aria-describedby="actif !== null && !interactive ? tooltipId : undefined"
            @keydown="onKeydown"
            @blur="survol(null)"
            @click="surClicSurface"
          >
            <g class="cahier-courbe__grille" aria-hidden="true">
              <template v-if="presentationValeur.ticksVisible">
                <line
                  v-for="tick in courbe.ticks"
                  :key="`t-${tick}`"
                  data-grille-y
                  :x1="marges.left" :x2="marges.left + zone.largeur"
                  :y1="pos(tick)" :y2="pos(tick)"
                />
              </template>
              <template v-for="(valeur, indexValeur) in courbe.axisValues" :key="`g-${valeur}`">
                <line
                  data-grille-x
                  :x1="abscisse(indexValeur)" :x2="abscisse(indexValeur)"
                  :y1="marges.top" :y2="marges.top + zone.hauteur"
                />
              </template>
            </g>

            <CahierFigureAxes :geometry="geometrie" :x-ticks="xTicks" :y-ticks="yTicks" :show-labels="false" />

            <g
              v-for="entree in seriesRendues"
              :key="entree.serie.id"
              class="cahier-courbe__serie"
              :class="{ 'cahier-courbe__serie--choisie': interactive && estSelectionnee(entree.serie) }"
              :data-serie-id="entree.serie.id"
              :data-nom="entree.serie.name"
              :data-indisponible="entree.serie.missing ? '' : undefined"
              :data-alpha="entree.serie.alpha !== undefined ? String(entree.serie.alpha) : undefined"
              :data-traits-count="entree.polylignes.length"
              :tabindex="interactive ? 0 : undefined"
              :role="interactive ? 'button' : undefined"
              :aria-label="interactive ? `${entree.serie.name}${entree.serie.missing ? ` : ${FIGURE_BARRES_NON_DISPONIBLE_LABEL}` : ''}` : undefined"
              :aria-pressed="interactive ? estSelectionnee(entree.serie) : undefined"
              @keydown.enter.prevent="selectionner(entree.serie)"
              @keydown.space.prevent="selectionner(entree.serie)"
            >
              <polyline
                v-for="(points, indexTrait) in entree.polylignes"
                :key="indexTrait"
                class="cahier-courbe__trait"
                data-trait
                :points="points"
                :stroke="entree.serie.color"
                fill="none"
              />
              <template v-for="point in entree.points" :key="point.key">
                <!-- Marqueurs de points : option `display.points`, sauf un point
                     isolé qui reste un point visible même quand ils sont masqués. -->
                <circle
                  v-if="point.visible && point.y !== null && (courbe.points || point.fille)"
                  class="cahier-courbe__point"
                  :class="{ 'cahier-courbe__point--isole': point.fille }"
                  data-point
                  :data-point-key="point.key"
                  :data-isole="point.fille ? '' : undefined"
                  :data-valeur="point.value ?? 'absent'"
                  :cx="point.x"
                  :cy="point.y"
                  r="3.6"
                  :stroke="entree.serie.color"
                />
                <circle
                  v-if="point.visible && point.y !== null && point.fille"
                  class="cahier-courbe__isole"
                  data-point-isole
                  :cx="point.x"
                  :cy="point.y"
                  r="7.4"
                  fill="none"
                  :stroke="entree.serie.color"
                />
                <!-- Zone de survol (point absent compris : l'infobulle dit l'absence honnêtement).
                     Un point hors étendue n'a AUCUNE zone : pas d'infobulle pour un point non dessiné. -->
                <circle
                  v-if="point.visible || point.value === null"
                  class="cahier-courbe__zone"
                  :data-zone-point="point.key"
                  :data-etat="point.value === null ? 'indisponible' : 'disponible'"
                  :cx="point.x"
                  :cy="point.y ?? pos(minimum)"
                  r="12"
                  fill="transparent"
                  @pointerenter="$event.pointerType === 'mouse' && survol(indexDePoint(point.serie.id, point.index))"
                  @pointerleave="$event.pointerType === 'mouse' && survol(null)"
                  @focus="survol(indexDePoint(point.serie.id, point.index))"
                  @blur="survol(null)"
                />
              </template>
            </g>

            <!-- Les étiquettes de l'axe des valeurs : les libellés DÉCLARÉS des valeurs d'axe. -->
            <g aria-hidden="true">
              <text
                v-for="(tick, indexTick) in etiquettesX"
                :key="`l-${tick.key}`"
                class="cahier-courbe__valeur cahier-figure-tick-label"
                :x="xNom(indexTick)"
                :y="yNom()"
                :text-anchor="tourner ? 'end' : 'middle'"
                :transform="tourner ? `rotate(-45 ${xNom(indexTick)} ${yNom()})` : undefined"
              >{{ tick.label }}</text>
            </g>

            <!-- Flèches d'Étendue (#1612) : le trait coupé au bord ne suffit pas
                 à le dire — la flèche signale les points au-delà. -->
            <template v-if="courbe.horsEtendue">
              <FlecheHorsEtendue
                v-if="courbe.horsEtendue.bas"
                axe="y"
                cote="min"
                :x="marges.left + zone.largeur / 2"
                :y="marges.top + zone.hauteur"
                direction="bas"
              />
              <FlecheHorsEtendue
                v-if="courbe.horsEtendue.haut"
                axe="y"
                cote="max"
                :x="marges.left + zone.largeur / 2"
                :y="marges.top"
                direction="haut"
              />
            </template>

            <!-- Repère partagé (#1369) : axe de mesure seulement ; hors de
                 l'étendue dessinée, il ne se plaque pas au bord (#1612). -->
            <RepereFigure
              v-if="courbe.repere && courbe.repere.value >= minimum && courbe.repere.value <= maximum"
              :axis="courbe.repere.axis"
              :at="pos(courbe.repere.value)"
              :label="courbe.repere.label"
              :plot="{ left: marges.left, top: marges.top, right: marges.left + zone.largeur, bottom: marges.top + zone.hauteur }"
            />

            <!-- « + » au bout de l'axe : une série de plus. -->
            <g
              v-if="interactive && !selectionSeule"
              class="cahier-courbe__ajout"
              role="button"
              tabindex="0"
              :aria-label="FIGURE_COURBE_AJOUTER_LABEL"
              data-ajouter-serie
              @click="emit('addSerie')"
              @keydown.enter.prevent="emit('addSerie')"
              @keydown.space.prevent="emit('addSerie')"
            >
              <circle :cx="positionAjout().x" :cy="positionAjout().y" r="9" />
              <text :x="positionAjout().x" :y="positionAjout().y + 4" text-anchor="middle" aria-hidden="true">+</text>
            </g>
          </svg>
          <CahierFigureAxisLabels :geometry="geometrie" :x-ticks="[]" :y-ticks="etiquettesY" />
          <CahierFigureTooltip
            v-if="contenu && !toile"
            :id="tooltipId"
            class="cahier-figure-tooltip--chart cahier-courbe__infobulle"
            :class="{ 'is-above': ancre.above }"
            :style="{ pointerEvents: 'none' }"
            :title="contenu.title"
            :subtitle="contenu.subtitle"
            :anchor="{ x: ancre.x, y: ancre.y, above: ancre.above }"
            aria-live="polite"
            :rows="contenu.rows"
          />
        </div>
      </template>
    </CahierFigureFrame>

    <p v-if="montrerMessage" class="cahier-courbe__vide" :role="errorText && !loading ? 'alert' : 'status'">
      {{ loading ? FIGURE_VALEURS_CHARGEMENT_TEXT : ((errorText || courbe.emptyText) ?? FIGURE_BARRES_NON_DISPONIBLE_LABEL) }}
      <button v-if="errorText && !loading && onReessayer" type="button" class="bouton-reessayer" @click="onReessayer()">{{ FIGURE_RETENTER_LABEL }}</button>
    </p>
  </div>
</template>

<style scoped>
.cahier-courbe { min-width: 0; width: 100%; }
.cahier-courbe__trace { position: relative; width: 100%; -webkit-tap-highlight-color: transparent; }
.cahier-courbe__svg { display: block; width: 100%; height: 100%; overflow: visible; user-select: none; }
.cahier-courbe__svg:focus-visible { outline: var(--focus-ring); outline-offset: -2px; }
.cahier-courbe__vide { margin: 0; color: var(--cahier-default, var(--editorial-muted)); font: var(--type-figure-legend); }
.bouton-reessayer {
  border: 0;
  background: transparent;
  padding: 0;
  color: var(--accent-primary);
  font: inherit;
  text-decoration: underline;
  cursor: pointer;
}
.bouton-reessayer:hover { color: var(--accent-hover); }
.bouton-reessayer:focus-visible { outline: 2px solid var(--accent-primary); outline-offset: 2px; }
.cahier-courbe__grille line { stroke: color-mix(in srgb, var(--cahier-theme, var(--cahier-default)) 17%, transparent); stroke-width: var(--cahier-figure-stroke-grid-width, 1); }
.cahier-courbe__trait {
  fill: none;
  stroke-width: var(--cahier-figure-stroke-series-width, 2.5px);
  stroke-linecap: var(--cahier-figure-stroke-series-cap, round);
  stroke-linejoin: var(--cahier-figure-stroke-series-join, round);
}
.cahier-courbe__point { fill: var(--cahier-figure-surface, var(--paper, #fff)); stroke-width: 2; }
.cahier-courbe__isole { stroke-width: 1.4; stroke-dasharray: 2.4 2.4; }
.cahier-courbe__zone { cursor: default; }
.cahier-courbe__serie[role="button"] { cursor: pointer; outline: none; }
.cahier-courbe[data-interactive] .cahier-courbe__svg { cursor: pointer; }
.cahier-courbe__serie--choisie .cahier-courbe__trait { stroke-width: calc(var(--cahier-figure-stroke-series-width, 2.5px) + 0.7px); }
.cahier-courbe__serie--choisie .cahier-courbe__point { stroke-width: 3; }
.cahier-courbe__valeur { fill: var(--cahier-default, var(--editorial-muted)); font: var(--type-figure-label); font-size: var(--type-figure-tick-size); letter-spacing: var(--type-figure-label-tracking); }
.cahier-courbe__ajout { cursor: pointer; }
.cahier-courbe__ajout circle { fill: transparent; stroke: var(--red, var(--accent-primary)); stroke-dasharray: 3 2; }
.cahier-courbe__ajout text { fill: var(--red, var(--accent-primary)); font: 600 0.75rem/1 var(--font-figure-label, var(--font-body)); }
</style>
