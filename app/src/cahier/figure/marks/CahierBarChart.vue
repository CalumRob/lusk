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
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'

import CahierFigureAxes from '@/fiche/prototype/CahierFigureAxes.vue'
import CahierFigureAxisLabels from '@/fiche/prototype/CahierFigureAxisLabels.vue'
import CahierFigureFrame from '@/fiche/prototype/CahierFigureFrame.vue'
import CahierFigureTooltip from '@/fiche/prototype/CahierFigureTooltip.vue'
import RepereFigure from '@/cahier/figure/repere/RepereFigure.vue'
import type { CahierFigureAxisTick, CahierFigureGeometry, CahierTooltipRow } from '@/fiche/cahierFigureGrammaire'
import { CAHIER_FIGURE_GEOMETRY } from '@/fiche/cahierFigureGrammaire'
import {
  FIGURE_BARRES_AJOUTER_LABEL, FIGURE_BARRES_MODIFIER_NOM_LABEL, FIGURE_BARRES_NOM_AUTO_LABEL,
  FIGURE_BARRES_NON_DISPONIBLE_LABEL, FIGURE_BARRES_TOTAL_LABEL, FIGURE_RETENTER_LABEL,
} from '@/cahier/content'
import { LONGUEUR_MAX_LIBELLE, nomGroupeAffiche, sansPrefixe, tronquerLibelle } from '@/cahier/figure/core/noms'
import { formaterEtiquetteAxe } from '@/cahier/figure/axesPresentation'
import { formaterNombreFR } from '@/payload/selectors'
import { presentationAxeParDefaut, type FigureAxisPresentationResolue } from '@/cahier/figure/types'
import { idParentModele } from '@/cahier/figure/core/generateur'
import { cleCibleSegment, parserCibleSegment } from '@/cahier/figure/core/territoireOnglet'
import {
  dispositionSousBarres, indexSousBarreDepuisPosition, type DispositionSousBarres,
} from '@/cahier/figure/barres/geometrieSousBarres'
import type {
  FigureBarDropGesture, FigureBarGroupModel, FigureBarModel, FigureBarsModel, FigureBarSegmentModel,
} from '@/cahier/figure/barres/types'
import type { HauteurFigure } from '@/cahier/document'
import { measureAxisTitle } from '@/cahier/figure/cahierAxisTitleMesure'
import { rotatedAxisTitleRail, wrapRotatedAxisTitle } from '@/cahier/figure/cahierAxisTitle'
import {
  hauteurDessinFigurePx, pointerToViewBox, scatterTooltipAnchor, type ScatterTitleBox,
} from './cahierScatterGeometry'
import {
  BASE_ETIQUETTE_BASSE, DECALAGE_ETIQUETTE_LIGNE, DESCENTE_ETIQUETTE, GARDE_SOUS_ETIQUETTE,
  INTERLIGNE_ETIQUETTE, caracteresInclinesMax,
  extensionEtiquettesDroites, extensionEtiquettesInclinees, extensionEtiquettesInclineesLignes,
  extensionEtiquettesSpanAxe, extensionEtiquettesVerticales, extensionTraitsAxe,
  margeBasseFigure, reserveMargeBasse,
} from '../margeBasse'
import { useCahierRenderedBox } from './useCahierRenderedBox'
import EditionNomEnPlace from './EditionNomEnPlace.vue'
import FlecheHorsEtendue from './FlecheHorsEtendue.vue'
import { elementDeclencheur, useEditionNomEnPlace } from './useEditionNomEnPlace'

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
  /**
   * Toile de sélection seule (#1453) : seuls les clics de barre parlent —
   * aucun glisser, aucune édition de nom, aucun « + » sur l'axe.
   */
  selectionSeule?: boolean
  /** La barre choisie, nommée par son id stable — jamais par sa place dessinée. */
  selectedBar?: string | null
  /**
   * Sélection multiple (#1453) : les barres choisies, par leur id stable —
   * prime sur `selectedBar` quand la liste est fournie (portée du filtre).
   */
  selectedBars?: readonly string[] | null
  /**
   * Toile de sélection des SEGMENTS (#1488) : un clic désigne le segment
   * cliqué dans la pile (id de barre + rang du segment), jamais la barre.
   */
  selectionSegments?: boolean
  /** Les segments choisis, par clé `barre::rang` (#1488). */
  selectedSegments?: readonly string[] | null
  /**
   * La toile de l'Atelier (#1452 revue) : aucune infobulle — le panneau de la
   * toile montre déjà les valeurs, l'infobulle ne ferait qu'y gêner la vue.
   * La page (Modifier, lecteur) garde l'infobulle comme avant.
   */
  toile?: boolean
  /** Les segments sont des éléments de sélection focusables au clavier (#1578). */
  segmentsSelectionnables?: boolean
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
  editableLabels: false,
  selectionSeule: false,
  selectedBar: null,
  selectedBars: null,
  selectionSegments: false,
  selectedSegments: null,
  toile: false,
  segmentsSelectionnables: false,
})

const emit = defineEmits<{
  selectBar: [barId: string]
  /** Un segment cliqué dans une pile (#1488, #1578), désigné par son id de barre et son rang. */
  selectSegment: [barId: string, segmentIndex: number, modifs?: { ctrl: boolean; shift: boolean }]
  /** Une touche de sélection sur un segment focusé (#1578). */
  toucheSegment: [barId: string, segmentIndex: number, touche: ' ' | 'Enter' | 'ArrowUp' | 'ArrowDown', modifs: { shift: boolean }]
  /** Un glisser déposé (#1452) : la géométrie du geste, la composition se décide dans le brouillon. */
  dropBar: [geste: FigureBarDropGesture]
  addBar: []
  editBarLabel: [barId: string, label: string | null]
  /** Le libellé d'un créneau multi-sous-barres (#1452), par l'id du groupe. */
  editGroupLabel: [groupeId: string, label: string | null]
  geometry: [box: ScatterTitleBox]
}>()

/**
 * Les créneaux dessinés (#1452 revue) : ceux du modèle composé — la couture
 * de composition garantit `groupes`, le rendu ne synthétise plus rien.
 */
const groupesDessines = computed<FigureBarGroupModel[]>(() => props.bars.groupes)

/** Les sous-barres dans l'ordre dessiné (créneau par créneau). */
const barresDessinees = computed(() => groupesDessines.value.flatMap((groupe) => groupe.barres))

/** La place plate (ordre dessiné) d'une sous-barre de créneau. */
function indexPlat(indexGroupe: number, indexSousBarre: number): number {
  let plat = 0
  for (let gi = 0; gi < indexGroupe; gi++) plat += groupesDessines.value[gi]?.barres.length ?? 0
  return plat + indexSousBarre
}

/** Le créneau et la place d'une sous-barre de l'ordre dessiné. */
function localisateur(plat: number): { indexGroupe: number; indexSousBarre: number } {
  let reste = plat
  for (let gi = 0; gi < groupesDessines.value.length; gi++) {
    const n = groupesDessines.value[gi]!.barres.length
    if (reste < n) return { indexGroupe: gi, indexSousBarre: reste }
    reste -= n
  }
  const dernier = groupesDessines.value.length - 1
  return { indexGroupe: Math.max(0, dernier), indexSousBarre: Math.max(0, (groupesDessines.value[dernier]?.barres.length ?? 1) - 1) }
}

/** L'id stable d'une sous-barre dessinée (repli : sa clé de modèle). */
function idDe(index: number): string {
  const barre = barresDessinees.value[index]
  return barre?.id ?? barre?.key ?? `barre-${index}`
}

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
/** Le dessin n'existe pas toujours (rien à tracer) : on mesure dès qu'il paraît. */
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

const horizontale = computed(() => props.bars.orientation === 'lignes')
const nombre = computed(() => barresDessinees.value.length)
const nombreGroupes = computed(() => groupesDessines.value.length)
const emplacements = computed(() => Math.max(1, nombreGroupes.value + (props.interactive && !props.selectionSeule && !props.selectionSegments ? 1 : 0)))
const hauteurTotale = computed(() => props.heightPx ?? hauteurDessinFigurePx(props.height))

/* ------------------------------------------------ géométrie : celle du nuage */
const MARGE = CAHIER_FIGURE_GEOMETRY.margin
const HAUT = 16
const LARGEUR_CARACTERE = 7.4
const INTERLIGNE = INTERLIGNE_ETIQUETTE

/** La part gauche des noms (Lignes) : de quoi enrouler, jamais une ellipse. */
const zoneNoms = computed(() => Math.min(180, Math.max(104, Math.round(largeur.value * 0.34))))

/** Élargissement pour les noms inclinés à 45° : la première étiquette file vers la gauche. */
function elargirMargeGaucheInclinees(gaucheDepart: number): number {
  let gauche = gaucheDepart
  const plafond = Math.max(gauche, Math.floor(largeur.value * 0.35))
  for (let passe = 0; passe < 2; passe++) {
    const creneauEstime = Math.max(1, largeur.value - gauche - MARGE.right) / emplacements.value
    gauche = Math.min(plafond, Math.max(gauche, Math.ceil(debordementIncline.value - creneauEstime / 2) + 8))
  }
  return gauche
}

/** Marge gauche d'un créneau de Colonnes : la base, ou celle qui accueille les noms inclinés à 45°. */
function margeGaucheColonnes(inclinee: boolean): number {
  const gauche = Math.max(MARGE.left, rotatedAxisTitleRail(titreTourne.value, MARGE.left))
  return inclinee ? elargirMargeGaucheInclinees(gauche) : gauche
}

/**
 * La même marge SANS le rail du titre d'axe Y (#1613 round 5) : la décision
 * de rotation et l'enroulement des noms se jouent sur cette place bien
 * fondée — aucun cycle titreTourne → basNoms → rotation → rail (valeur
 * périmée au premier rendu). Le rail réel ne sert qu'à la marge rendue.
 */
function margeGaucheBaseColonnes(inclinee: boolean): number {
  return inclinee ? elargirMargeGaucheInclinees(MARGE.left) : MARGE.left
}

/** Le créneau de Colonnes à marge gauche de base (sans l'élargissement des noms inclinés ni le rail du titre). */
const creneauColonnes = computed(() => Math.max(
  1,
  largeur.value - margeGaucheBaseColonnes(false) - MARGE.right,
) / emplacements.value)

/** Le créneau qu'aurait le même dessin avec des noms inclinés à 45°, marge élargie comprise (hors rail du titre). */
const creneauColonnesIncline = computed(() => Math.max(
  1,
  largeur.value - margeGaucheBaseColonnes(true) - MARGE.right,
) / emplacements.value)

const presentationValeur = computed<FigureAxisPresentationResolue>(() => props.bars.valueAxisPresentation ?? presentationAxeParDefaut())
const presentationCategorie = computed<FigureAxisPresentationResolue>(() => props.bars.categoryAxisPresentation ?? {
  ...presentationAxeParDefaut(), inclineLabels: props.bars.inclineLabels,
})

/**
 * Comment les noms de Colonnes sont posés : enroulés, inclinés à 45° ou
 * verticaux. En densité automatique, les étiquettes inclinées ne sont gardées
 * que si l'espacement perpendiculaire qu'elles auront VRAIMENT — marge gauche
 * élargie comprise, hors rail du titre d'axe Y (#1613 round 5 : décision sur
 * la place de base, acyclique) — suffit (≥ hauteur d'une ligne) ; sans cela
 * elles passent verticales, où tout l'espace horizontal du créneau sépare
 * les lignes : aucune étiquette n'est éclaircie silencieusement (#1564).
 */
type RotationNoms = 'aucune' | 'inclinee' | 'verticale'
const rotationColonnes = computed<RotationNoms>(() => {
  if (horizontale.value) return 'aucune'
  // Choix explicite de l'auteur : inclinées à 45°, jamais retournées.
  if (presentationCategorie.value.inclineLabels) return 'inclinee'
  if (creneauColonnes.value >= 52) return 'aucune'
  return creneauColonnesIncline.value >= INTERLIGNE * Math.SQRT2 ? 'inclinee' : 'verticale'
})
/** Les noms sont tournés (inclinés ou verticaux), pas enroulés horizontalement. */
const tourner = computed(() => rotationColonnes.value !== 'aucune' || (horizontale.value && presentationCategorie.value.inclineLabels))
const inclinees = computed(() => rotationColonnes.value === 'inclinee' || (horizontale.value && presentationCategorie.value.inclineLabels))
const verticales = computed(() => rotationColonnes.value === 'verticale')

const maxLignes = computed(() => (horizontale.value
  ? Math.max(6, Math.floor((zoneNoms.value - 16) / LARGEUR_CARACTERE))
  : Math.max(4, Math.floor((creneauColonnes.value - 12) / LARGEUR_CARACTERE))))

/** Enroule un nom ; au-delà du maximum, la dernière ligne est coupée. */
function envelopper(texte: string, maxChars: number, maxLignesNom = 3): string[] {
  const borne = Math.max(1, maxChars)
  const mots = texte.split(/\s+/).filter(Boolean)
  // Un mot plus long que la ligne est découpé pour ne jamais déborder du cadre.
  const morceaux: string[] = []
  for (const mot of mots) {
    if (mot.length <= borne) { morceaux.push(mot); continue }
    for (let i = 0; i < mot.length; i += borne) morceaux.push(mot.slice(i, i + borne))
  }
  const lignes: string[] = []
  let courant = ''
  for (const mot of morceaux) {
    const essai = courant ? `${courant} ${mot}` : mot
    if (essai.length <= borne || !courant) { courant = essai; continue }
    lignes.push(courant)
    courant = mot
  }
  if (courant) lignes.push(courant)
  if (!lignes.length) return ['']
  if (lignes.length <= maxLignesNom) return lignes
  const garde = lignes.slice(0, maxLignesNom - 1)
  garde.push(tronquerLibelle(lignes.slice(maxLignesNom - 1).join(' '), borne))
  return garde
}

/**
 * La place d'une étiquette inclinée à 45° : la marge du bas (et celle de
 * gauche) grandit de la projection du plus long libellé, dans la limite de la
 * Figure ; au-delà, l'étiquette est tronquée pour rester dans son cadre.
 */
const nomsAffichesDefaut = computed(() => props.bars.namesVisible !== false)

/** Le libellé d'un créneau est-il dessiné (#1564, étiquettes d'axe #1611) ? */
function nomVisible(indexGroupe: number): boolean {
  if (!presentationCategorie.value.labelsVisible) return false
  const groupe = groupesDessines.value[indexGroupe]
  return groupe ? nomGroupeAffiche(groupe, nomsAffichesDefaut.value) : false
}

const plusLongNom = computed(() => groupesDessines.value.reduce(
  (maximum, groupe, index) => (nomVisible(index)
    ? Math.max(maximum, Math.min(groupe.name.length, LONGUEUR_MAX_LIBELLE))
    : maximum),
  0,
))
const debordementIncline = computed(() => plusLongNom.value * LARGEUR_CARACTERE * Math.SQRT1_2)

/** Longueur maximale d'une étiquette inclinée qui reste dans la boîte de la Figure. */
function longueurMaxIncline(indexGroupe: number): number {
  const y = yNom(indexGroupe)
  const x = xNom(indexGroupe)
  const parBas = Math.max(0, hauteurTotale.value - y - 2)
  const parGauche = Math.max(0, x - 2)
  const caracteres = Math.floor(Math.min(parBas, parGauche) / (LARGEUR_CARACTERE * Math.SQRT1_2))
  return Math.max(1, Math.min(LONGUEUR_MAX_LIBELLE, caracteres))
}

/**
 * La place maximale réservée aux noms sous le tracé : le bas de la Figure peut
 * grandir jusqu'à cette limite, jamais écraser le tracé.
 */
const reserveNoms = computed(() => reserveMargeBasse(hauteurTotale.value, HAUT))

/**
 * Longueur d'un nom vertical : la hauteur du bas de Figure disponible, plafonnée
 * par la longueur maximale d'un libellé affiché (#1564).
 */
const longueurMaxVerticale = computed(() => Math.max(
  1,
  Math.min(
    LONGUEUR_MAX_LIBELLE,
    Math.floor(
      (reserveNoms.value - (BASE_ETIQUETTE_BASSE + DESCENTE_ETIQUETTE + GARDE_SOUS_ETIQUETTE)) / LARGEUR_CARACTERE,
    ),
  ),
))

/**
 * Les noms inclinés en Lignes sont tronqués à ce qui tient dans la réserve
 * (#1613 round 4) : leur projection descend sous le dernier créneau, la
 * marge basse doit la contenir sans jamais plafonner dessous.
 */
const caracteresInclineMaxLignes = computed(() => Math.min(
  LONGUEUR_MAX_LIBELLE,
  caracteresInclinesMax(
    reserveNoms.value, DECALAGE_ETIQUETTE_LIGNE + DESCENTE_ETIQUETTE, LARGEUR_CARACTERE,
  ),
))

const debordementLignesInclinees = computed(() => {
  if (!horizontale.value || !inclinees.value) return 0
  const maximum = groupesDessines.value.reduce(
    (max, groupe, i) => (nomVisible(i)
      ? Math.max(max, tronquerLibelle(groupe.name, caracteresInclineMaxLignes.value).length)
      : max),
    0,
  )
  return maximum * LARGEUR_CARACTERE * Math.SQRT1_2
})

function lignesNom(indexGroupe: number): string[] {
  const nom = groupesDessines.value[indexGroupe]?.name ?? ''
  if (horizontale.value) {
    return inclinees.value
      ? [tronquerLibelle(nom, caracteresInclineMaxLignes.value)]
      : envelopper(tronquerLibelle(nom), maxLignes.value, 3)
  }
  if (verticales.value) return [tronquerLibelle(nom, longueurMaxVerticale.value)]
  if (inclinees.value) return [tronquerLibelle(nom, longueurMaxIncline(indexGroupe))]
  return envelopper(tronquerLibelle(nom), maxLignes.value, 3)
}

/**
 * La marge basse (#1613 round 3) : elle épouse l'extension réelle des
 * étiquettes sous le tracé plus la garde partagée — plus d'espace mort
 * fixe, l'écart étiquettes → légende vient de la loi de densité.
 */
const basNoms = computed(() => {
  if (horizontale.value) {
    // Lignes : les graduations de valeur vivent en spans HTML sous l'axe ;
    // les noms de catégories explicitement inclinés descendent aussi sous
    // le dernier créneau — la marge basse les compte tous (#1613 round 4).
    const extensionSpans = presentationValeur.value.labelsVisible
      ? extensionEtiquettesSpanAxe()
      : extensionTraitsAxe()
    const extensionInclinees = debordementLignesInclinees.value > 0
      ? extensionEtiquettesInclineesLignes(debordementLignesInclinees.value)
      : 0
    return margeBasseFigure(Math.max(extensionSpans, extensionInclinees), reserveNoms.value)
  }
  if (!groupesDessines.value.some((_, i) => nomVisible(i))) {
    return margeBasseFigure(extensionTraitsAxe())
  }
  if (verticales.value) {
    return margeBasseFigure(
      extensionEtiquettesVerticales(longueurMaxVerticale.value * LARGEUR_CARACTERE),
      reserveNoms.value,
    )
  }
  if (inclinees.value) {
    return margeBasseFigure(extensionEtiquettesInclinees(debordementIncline.value), reserveNoms.value)
  }
  const lignes = Math.max(0, ...groupesDessines.value.map((_, i) => (nomVisible(i) ? lignesNom(i).length : 0)))
  return margeBasseFigure(extensionEtiquettesDroites(lignes))
})

/**
 * Le titre d'axe Y se replie sur la hauteur réelle du tracé (#1613 round 4 :
 * marge basse émise, plus le 36 fixe partagé) — même loi que le nuage.
 */
const titreTourne = computed(() => wrapRotatedAxisTitle(
  props.yTitle, Math.max(1, hauteurTotale.value - HAUT - basNoms.value - 12), measureAxisTitle,
))

const marges = computed<CahierFigureGeometry['margin']>(() => {
  if (horizontale.value) {
    const rail = rotatedAxisTitleRail(titreTourne.value, 0)
    return { top: HAUT, right: MARGE.right, bottom: basNoms.value, left: zoneNoms.value + rail }
  }
  return {
    top: HAUT,
    right: MARGE.right,
    bottom: basNoms.value,
    left: margeGaucheColonnes(inclinees.value),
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
/** La largeur d'un CRÉNEAU (l'emplacement d'un groupe) sur l'axe des catégories. */
const creneau = computed(() => (horizontale.value ? zone.value.hauteur : zone.value.largeur) / emplacements.value)

/**
 * Quand les étiquettes ne tiennent pas toutes sans se chevaucher, on en dessine
 * un pas régulier qui tient — la première et la dernière comprises quand la
 * place le permet (#1564). Un seul algorithme pour Colonnes et Lignes.
 */
function indicesEtiquettesDessinees(
  visibles: readonly number[],
  espacement: number,
  requis: number,
): Set<number> {
  if (!visibles.length) return new Set()
  if (visibles.length === 1 || requis <= 0) return new Set(visibles)
  const pas = Math.max(1, Math.ceil(requis / Math.max(espacement, 1e-9)))
  if (pas <= 1) return new Set(visibles)
  const premier = visibles[0]!
  const dernier = visibles[visibles.length - 1]!
  const intervalles = Math.floor((dernier - premier) / pas)
  if (intervalles <= 0) return new Set([premier])
  const choisis = new Set<number>()
  for (let j = 0; j <= intervalles; j += 1) {
    const cible = premier + Math.round((j * (dernier - premier)) / intervalles)
    let meilleur = premier
    let ecart = Infinity
    for (const indice of visibles) {
      const distance = Math.abs(indice - cible)
      if (distance < ecart) { ecart = distance; meilleur = indice }
    }
    choisis.add(meilleur)
  }
  const out = new Set<number>()
  let precedent: number | null = null
  for (const indice of [...choisis].sort((a, b) => a - b)) {
    if (precedent === null || indice - precedent >= pas) {
      out.add(indice)
      precedent = indice
    }
  }
  return out
}

/**
 * Les créneaux dont le nom est réellement dessiné : tous les visibles, sauf en
 * Lignes ou en Colonnes si l'espacement ne suffit pas même à une police de
 * labellisation (11 px) ; un éclaircissement régulier garde alors les premiers,
 * les derniers et un pas qui ne se chevauche pas. En Colonnes, le mode
 * automatique choisit la rotation qui permet de tout dessiner (`verticales`
 * quand 45° ne tient pas) ; l'éclaircissement n'y est qu'un dernier recours
 * quand même les noms verticaux sont plus serrés que la police (#1564).
 */
const indicesDessines = computed<Set<number>>(() => {
  const visibles = groupesDessines.value.flatMap((_, index) => (nomVisible(index) ? [index] : []))
  if (!visibles.length) return new Set<number>()
  if (horizontale.value) {
    const hauteur = Math.max(...visibles.map((index) => lignesNom(index).length * INTERLIGNE))
    return indicesEtiquettesDessinees(visibles, creneau.value, hauteur)
  }
  if (verticales.value) {
    return indicesEtiquettesDessinees(visibles, creneau.value, INTERLIGNE)
  }
  if (inclinees.value) {
    return indicesEtiquettesDessinees(visibles, creneau.value, INTERLIGNE * Math.SQRT2)
  }
  return new Set(visibles)
})

function etiquetteDessinee(indexGroupe: number): boolean {
  return indicesDessines.value.has(indexGroupe)
}
/**
 * La disposition des sous-barres de chaque créneau (#1452, #1482) : rectangles
 * dessinés, zones de survol étendues et découpage pointeur dérivés de la même
 * géométrie (`geometrieSousBarres`).
 */
const dispositions = computed<readonly DispositionSousBarres[]>(() => groupesDessines.value.map((groupe, indexGroupe) =>
  dispositionSousBarres(
    centre(indexGroupe),
    creneau.value,
    Math.max(1, groupe.barres.length),
    props.bars.barWidth,
    horizontale.value,
  )))

/** L'épaisseur d'une sous-barre du créneau. */
function epaisseurGroupe(indexGroupe: number): number {
  return dispositions.value[indexGroupe]?.epaisseur ?? 4
}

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

function format(valeur: number): string { return formaterNombreFR(valeur, 1) }
function formatEtiquette(valeur: number): string {
  return formaterEtiquetteAxe(valeur, presentationValeur.value.format)
}
function valeurAvecUnite(valeur: number): string {
  return props.bars.unit ? `${format(valeur)} ${props.bars.unit}` : format(valeur)
}

/** Le libellé lecteur d'un segment de modèle, avec sa valeur ou sa raison d'absence (#1578). */
function libelleSegment(segment: FigureBarSegmentModel): string {
  const valeur = segment.value === null
    ? `${FIGURE_BARRES_NON_DISPONIBLE_LABEL}${segment.reason ? ` : ${segment.reason}` : ''}`
    : valeurAvecUnite(segment.value)
  return `${segment.cellLabel} : ${valeur}`
}
function libelleSegmentDe(barre: FigureBarModel, index: number): string {
  const segment = barre.segments[index]
  return segment ? libelleSegment(segment) : `${FIGURE_BARRES_NON_DISPONIBLE_LABEL}`
}
/** Le nom accessible d'une barre : son nom et la raison des segments absents (#1578). */
function libelleBarreAccessible(barre: FigureBarModel): string {
  const base = `${barre.name}${barre.missing ? ` : ${FIGURE_BARRES_NON_DISPONIBLE_LABEL}` : ''}`
  if (barre.missing) return base
  const absents = barre.segments
    .filter((segment) => segment.value === null)
    .map((segment) => libelleSegment(segment))
  return absents.length ? `${base} · ${absents.join(' · ')}` : base
}
function surToucheSegment(
  e: KeyboardEvent,
  barre: { id?: string; key?: string },
  segmentIndex: number,
): void {
  if (!props.segmentsSelectionnables) return
  const touche = e.key === 'Spacebar' ? ' ' : e.key
  if (touche !== ' ' && touche !== 'Enter' && !(e.shiftKey && (touche === 'ArrowUp' || touche === 'ArrowDown'))) {
    return
  }
  e.preventDefault()
  e.stopPropagation()
  emit('toucheSegment', barre.id ?? barre.key ?? '', segmentIndex, touche, { shift: e.shiftKey })
}

function pos(valeur: number): number {
  const t = Math.max(0, Math.min(1, (valeur - minimum.value) / (maximum.value - minimum.value)))
  return horizontale.value
    ? marges.value.left + t * zone.value.largeur
    : marges.value.top + (1 - t) * zone.value.hauteur
}
const base = computed(() => pos(Math.max(0, minimum.value)))

function departCategorie(): number {
  return horizontale.value ? marges.value.top : marges.value.left
}

/** Le centre d'un créneau sur l'axe des catégories. */
function centre(i: number): number {
  return departCategorie() + creneau.value * (i + 0.5)
}

/**
 * Le centre d'une sous-barre (#1452) : les sous-barres d'un créneau forment un
 * groupe serré au centre du créneau — en singleton, le centre du créneau,
 * comme avant les groupes.
 */
function centreSousBarre(indexGroupe: number, indexSousBarre: number): number {
  return dispositions.value[indexGroupe]?.sousBarres[indexSousBarre]?.centre ?? centre(indexGroupe)
}

/** La zone de survol d'une sous-barre : son rectangle étendu aux bords du créneau (#1482). */
function zoneSousBarre(indexGroupe: number, indexSousBarre: number): { x: number; y: number; width: number; height: number } {
  const sous = dispositions.value[indexGroupe]?.sousBarres[indexSousBarre]
  const debut = sous?.debutZone ?? departCategorie() + creneau.value * indexGroupe
  const fin = sous?.finZone ?? debut + creneau.value
  const largeur = Math.max(0, fin - debut)
  return horizontale.value
    ? { x: marges.value.left, y: debut, width: zone.value.largeur, height: largeur }
    : { x: debut, y: marges.value.top, width: largeur, height: zone.value.hauteur }
}

/** Les graduations de valeur (étiquetées) et de catégorie (traits seuls) : celles du cadre partagé. */
const graduationsValeur = computed<CahierFigureAxisTick[]>(() => props.bars.ticks.map((tick) => ({
  key: `v-${tick}`, position: pos(tick), label: formatEtiquette(tick),
})))
const graduationsCategorie = computed<CahierFigureAxisTick[]>(() => groupesDessines.value.map((groupe, i) => ({
  key: `c-${groupe.id}`, position: centre(i), label: null,
})))
const ticksValeur = computed(() => (presentationValeur.value.ticksVisible ? graduationsValeur.value : []))
const xTicks = computed(() => (horizontale.value ? ticksValeur.value : graduationsCategorie.value))
const yTicks = computed(() => (horizontale.value ? graduationsCategorie.value : ticksValeur.value))
const etiquettesX = computed(() => (
  horizontale.value && presentationValeur.value.labelsVisible ? graduationsValeur.value : []
))
const etiquettesY = computed(() => (
  !horizontale.value && presentationValeur.value.labelsVisible ? graduationsValeur.value : []
))

/* ------------------------------------------------ rectangles d'une barre */
interface Rectangle { key: string; segmentIndex: number; x: number; y: number; width: number; height: number; fill: string; alpha?: number }

/**
 * Une barre dont le TOTAL tombe hors du domaine dessiné n'est pas dessinée
 * du tout (#1612 retour) : ni segment tronqué au bord — confondable avec une
 * barre valant exactement la borne — ni pile partielle. Le modèle décide
 * (`horsEtendue` de la barre, même loi que le compte `bars.horsEtendue` et
 * la flèche) : le tracé ne recalcule rien.
 */
function barreHorsEtendue(barre: FigureBarModel): boolean {
  return barre.horsEtendue === true
}

function rectangles(indexGroupe: number, indexSousBarre: number): Rectangle[] {
  const barre = groupesDessines.value[indexGroupe]?.barres[indexSousBarre]
  if (!barre || barreHorsEtendue(barre)) return []
  const c = centreSousBarre(indexGroupe, indexSousBarre)
  const epaisseur = epaisseurGroupe(indexGroupe)
  let cumul = 0
  const out: Rectangle[] = []
  barre.segments.forEach((segment, segmentIndex) => {
    if (segment.value === null) return
    const bas = pos(cumul)
    cumul += segment.value
    const haut = pos(cumul)
    const alpha = segment.alpha !== undefined ? { alpha: segment.alpha } : {}
    if (horizontale.value) {
      out.push({ key: segment.key, segmentIndex, x: Math.min(bas, haut), y: c - epaisseur / 2, width: Math.abs(haut - bas), height: epaisseur, fill: segment.fill, ...alpha })
    } else {
      out.push({ key: segment.key, segmentIndex, x: c - epaisseur / 2, y: Math.min(bas, haut), width: epaisseur, height: Math.abs(bas - haut), fill: segment.fill, ...alpha })
    }
  })
  return out
}

/** Le repère dans le cadre : trait et valeur toujours lisibles ; le libellé, vide par défaut, ne paraît que s'il est écrit. */
const repere = computed(() => props.bars.repere)

function yNom(indexGroupe: number): number {
  if (horizontale.value) return centre(indexGroupe) + DECALAGE_ETIQUETTE_LIGNE - (lignesNom(indexGroupe).length - 1) * (INTERLIGNE / 2)
  // Même resserrement que les graduations X du cadre partagé (#1391 retour) :
  // la baseline de départ de la marge basse partagée (#1613 round 3).
  return marges.value.top + zone.value.hauteur + BASE_ETIQUETTE_BASSE
}
function xNom(indexGroupe: number): number {
  return horizontale.value ? marges.value.left - 14 : centre(indexGroupe)
}
/** Rotation d'un nom de Colonne : -45° incliné (vers la gauche), -90° vertical (vers le bas). */
function transformNom(indexGroupe: number): string | undefined {
  if (!tourner.value) return undefined
  if (horizontale.value) {
    return `rotate(-45 ${xNom(indexGroupe)} ${yNom(indexGroupe)})`
  }
  return `${inclinees.value ? 'rotate(-45' : 'rotate(-90'} ${xNom(indexGroupe)} ${yNom(indexGroupe)})`
}

/** Le crochet d'un créneau multi-sous-barres (#1452) : sous le tracé (Colonnes) ou à gauche des noms (Lignes). */
function crochet(indexGroupe: number): string {
  const debut = departCategorie() + creneau.value * indexGroupe
  const fin = debut + creneau.value
  if (horizontale.value) {
    const x = marges.value.left - 6
    return `M ${x} ${debut + 2} L ${x + 5} ${debut + 2} M ${x} ${debut + 2} L ${x} ${fin - 2} L ${x + 5} ${fin - 2}`
  }
  const y = marges.value.top + zone.value.hauteur + 4
  return `M ${debut + 2} ${y} L ${debut + 2} ${y + 5} M ${debut + 2} ${y} L ${fin - 2} ${y} L ${fin - 2} ${y + 5}`
}

/* ------------------------------------------------ infobulle (le mécanisme partagé) */
const actif = ref<number | null>(null)
const tooltipId = `cahier-barres-tooltip-${Math.random().toString(36).slice(2, 9)}`

const contenu = computed<{ title: string; subtitle?: string; rows: CahierTooltipRow[] } | null>(() => {
  const barre = actif.value === null ? null : barresDessinees.value[actif.value]
  // Une barre cachée par l'Étendue n'a pas d'infobulle (#1612 retour).
  if (!barre || barreHorsEtendue(barre)) return null
  const rows: CahierTooltipRow[] = barre.segments.map((segment) => ({
    label: sansPrefixe(segment.cellLabel, props.bars.sharedName),
    value: segment.value === null ? FIGURE_BARRES_NON_DISPONIBLE_LABEL : valeurAvecUnite(segment.value),
    tone: 'neutral',
    markerColor: segment.fill,
  }))
  if (barre.segments.length > 1 && barre.total !== null) {
    rows.push({ label: FIGURE_BARRES_TOTAL_LABEL, value: valeurAvecUnite(barre.total), tone: 'neutral' })
  }
  // Dans un créneau à plusieurs sous-barres, le sous-titre porte aussi le nom du créneau (#1452).
  const lieu = actif.value === null ? null : localisateur(actif.value)
  const groupe = lieu ? groupesDessines.value[lieu.indexGroupe] : null
  const parties = [...new Set([
    groupe && groupe.barres.length > 1 ? groupe.name : null,
    barre.territory?.nom ?? null,
  ].filter((partie): partie is string => Boolean(partie)))]
  const sousTitre = parties.join(' · ')
  return {
    title: barre.name,
    subtitle: sousTitre && sousTitre !== barre.name ? sousTitre : undefined,
    rows,
  }
})

const ancre = computed(() => {
  const index = actif.value
  const barre = index === null ? null : barresDessinees.value[index]
  if (index === null || !barre) return { x: '50%', y: '8px', above: false }
  const lieu = localisateur(index)
  const fin = pos(barre.total ?? 0)
  const c = centreSousBarre(lieu.indexGroupe, lieu.indexSousBarre)
  const point = horizontale.value ? { x: fin, y: c } : { x: c, y: fin }
  const boite = boiteSvg.lireBoite()
  return scatterTooltipAnchor(point, geometrie.value, largeur.value, 0, {
    width: boite?.width,
    height: boite?.height,
    preserveAspectRatio: boiteSvg.preserveAspectRatio(),
  })
})

/* ------------------------------------------------ interaction */
const glissee = ref<number | null>(null)
const survolee = ref<number | null>(null)

/** L'aperçu local d'un glisser en cours (#1452) : refs locales pendant le geste, rien n'est écrit avant le dépôt. */
interface ApercuGlisser {
  zone: FigureBarDropGesture['zone']
  indexGroupe: number
  indexSousBarre: number
  cote: 'avant' | 'apres' | null
}
const apercuGlisser = ref<ApercuGlisser | null>(null)

/**
 * Le geste visé par le pointeur (#1452) : centre d'un créneau (grouper, ou
 * réordonner dans le sien), bord d'un créneau (avant/après), ou hors de la
 * figure (avant/après) — les bords gardent les 20 % extrêmes du créneau,
 * SAUF sur le créneau même de la barre glissée (#1452 revue) : là, tout
 * dépôt sur une sous-barre est un réordonnancement (moitié gauche = avant,
 * moitié droite = après), y compris vers la première ou la dernière place.
 */
function gesteDepuisPointeur(e: PointerEvent): ApercuGlisser | null {
  if (!nombreGroupes.value) return null
  const boite = boiteSvg.lireBoite()
  if (!boite) return null
  const point = pointerToViewBox(
    e,
    boite,
    { width: largeur.value, height: hauteurTotale.value },
    boiteSvg.preserveAspectRatio(),
  )
  if (!point) return null
  // Lignes : l'axe des catégories est Y ; Colonnes : X. Le viewBox donne l'unité commune aux deux axes.
  const position = horizontale.value ? point.y : point.x
  const relatif = (position - departCategorie()) / creneau.value
  if (relatif < 0) return { zone: 'hors-avant', indexGroupe: -1, indexSousBarre: 0, cote: null }
  const indexGroupe = Math.floor(relatif)
  if (indexGroupe >= nombreGroupes.value) return { zone: 'hors-apres', indexGroupe: nombreGroupes.value, indexSousBarre: 0, cote: null }
  const fraction = relatif - indexGroupe
  const n = Math.max(1, groupesDessines.value[indexGroupe]!.barres.length)
  const disposition = dispositions.value[indexGroupe]
  // La sous-barre visée vient des rectangles dessinés (mêmes zones que le clic) ;
  // le côté se lit par rapport au centre du rectangle de cette sous-barre.
  const indexSousBarre = disposition ? indexSousBarreDepuisPosition(position, disposition) : 0
  const centreCible = disposition?.sousBarres[indexSousBarre]?.centre ?? centre(indexGroupe)
  const cote = position < centreCible ? 'avant' as const : 'apres' as const
  const lieuGlissee = glissee.value === null ? null : localisateur(glissee.value)
  if (lieuGlissee && lieuGlissee.indexGroupe === indexGroupe && n > 1) {
    return { zone: 'centre', indexGroupe, indexSousBarre, cote }
  }
  if (fraction < 0.2) return { zone: 'avant', indexGroupe, indexSousBarre, cote: null }
  if (fraction > 0.8) return { zone: 'apres', indexGroupe, indexSousBarre, cote: null }
  return { zone: 'centre', indexGroupe, indexSousBarre, cote }
}

/**
 * L'index plat de la sous-barre sous une position de l'axe des catégories
 * (unités viewBox) : les zones de survol = rectangles dessinés étendus aux
 * bords du créneau, frontières aux milieux des écarts (#1482).
 */
function indexBarreDepuisPosition(position: number): number | null {
  const relatif = (position - departCategorie()) / creneau.value
  if (!(relatif >= 0) || relatif >= nombreGroupes.value) return null
  const indexGroupe = Math.floor(relatif)
  const disposition = dispositions.value[indexGroupe]
  if (!disposition) return null
  return indexPlat(indexGroupe, indexSousBarreDepuisPosition(position, disposition))
}
/** L'index plat désigné par un pointeur, via la boîte rendue partagée du SVG, ou null. */
function indexBarreDepuisEvenement(e: MouseEvent): number | null {
  if (!Number.isFinite(e.clientX) || !Number.isFinite(e.clientY)) return null
  const boite = boiteSvg.lireBoite()
  if (!boite) return null
  const point = pointerToViewBox(
    e,
    boite,
    { width: largeur.value, height: hauteurTotale.value },
    boiteSvg.preserveAspectRatio(),
  )
  if (!point) return null
  const perpendiculaire = horizontale.value ? point.x : point.y
  const dansPlot = horizontale.value
    ? perpendiculaire >= marges.value.left && perpendiculaire <= marges.value.left + zone.value.largeur
    : perpendiculaire >= marges.value.top && perpendiculaire <= marges.value.top + zone.value.hauteur
  if (!dansPlot) return null
  return indexBarreDepuisPosition(horizontale.value ? point.y : point.x)
}
/**
 * Un clic sur le dessin (#1482) : l'index vient du pointeur converti en unités
 * viewBox (même boîte rendue que le glisser et l'infobulle), avec repli sur le
 * `<g>` cliqué quand aucun pointeur géométrique n'est disponible (tests DOM
 * sans rect, clic synthétique clavier).
 */
function surClicBarre(e: MouseEvent): void {
  // Toile Territoire(s) (#1488) : seuls les segments sont cliquables, jamais la barre.
  if (props.selectionSegments) return
  const cible = (e.target as Element | null)?.closest?.('.cahier-barres__barre')
  const indexCible = cible ? Number(cible.getAttribute('data-barre')) : Number.NaN
  const index = indexBarreDepuisEvenement(e) ?? (Number.isInteger(indexCible) ? indexCible : null)
  if (index === null || index < 0 || index >= nombre.value) return
  // Un clic dans le créneau vide d'une barre cachée ne sélectionne rien.
  const barreCliquee = barresDessinees.value[index]
  if (barreCliquee && barreHorsEtendue(barreCliquee)) return
  selectionner(index)
  toucher(index)
}
/**
 * Le seuil de glisser (#1452 revue) : tant que le pointeur n'a pas parcouru
 * 4 px depuis l'appui, le geste reste un clic (sélection) — aucun aperçu,
 * aucun dépôt. Au-delà, le glisser s'arme et se comporte comme avant.
 */
const SEUIL_GLISSER_PX = 4
const departGlisser = ref<{ x: number; y: number; pointerId: number; element: Element } | null>(null)
const glisserArme = ref(false)
/**
 * Un glisser armé se termine souvent par un clic synthétique sur la barre
 * source (capture du pointeur) : ce clic ne doit PAS re-sélectionner/basculer
 * la barre que le dépôt vient de choisir. On consomme exactement le clic qui
 * suit un `pointerup` armé ; un nouveau `pointerdown` remet le drapeau à zéro.
 */
let ignorerProchainClic = false

/**
 * La fin d'un appui abandonné (#1663 revue round 9) : sans capture avant le
 * seuil, un `pointerup` hors du SVG n'arrive jamais ici — l'appui resterait
 * armé et un survol ultérieur sans bouton déclencherait un glisser fantôme.
 * Deux chemins de réinitialisation, nettoyés à chaque fin : la sortie du SVG
 * avant armement (`pointerleave`) et l'écoute fenêtre `pointerup`/`pointercancel`
 * posée à l'appui.
 */
let ecouteursAppuiPoses = false
function reinitialiserAppui(): void {
  glissee.value = null
  survolee.value = null
  apercuGlisser.value = null
  departGlisser.value = null
  glisserArme.value = false
}
function retirerEcouteursAppui(): void {
  if (!ecouteursAppuiPoses) return
  ecouteursAppuiPoses = false
  window.removeEventListener('pointerup', surFenetrePointerUp)
  window.removeEventListener('pointercancel', surFenetrePointerUp)
}
function surFenetrePointerUp(): void {
  // Armé, le SVG reçoit l'événement par la capture et finit le geste lui-même ;
  // non armé, l'appui est abandonné silencieusement.
  if (!glisserArme.value) reinitialiserAppui()
  retirerEcouteursAppui()
}
function surSortieDessin(): void {
  if (glissee.value === null || glisserArme.value) return
  reinitialiserAppui()
  retirerEcouteursAppui()
}
onBeforeUnmount(retirerEcouteursAppui)

function onPointerDown(index: number, e: PointerEvent): void {
  // Le glisser vaut sous tout tri : la toile passe alors en « Ordre manuel »
  // en gardant l'ordre dessiné (voir `appliquerGlisserBarre` au dépôt).
  if (!props.interactive || props.selectionSeule || props.selectionSegments) return
  ignorerProchainClic = false
  glissee.value = index
  survolee.value = index
  departGlisser.value = { x: e.clientX, y: e.clientY, pointerId: e.pointerId, element: e.currentTarget as Element }
  glisserArme.value = false
  apercuGlisser.value = null
  if (!ecouteursAppuiPoses) {
    ecouteursAppuiPoses = true
    window.addEventListener('pointerup', surFenetrePointerUp)
    window.addEventListener('pointercancel', surFenetrePointerUp)
  }
  // PAS de capture ici (#1663 revue round 8) : capturer dès l'appui reciblerait
  // le clic qui suit sur ce <g>, et le @click du rectangle de segment — la
  // sélection au pointeur réel — ne recevrait jamais l'événement. La capture
  // ne s'arme qu'au franchissement du seuil de glisser (onPointerMove).
  e.preventDefault()
}
function onPointerMove(e: PointerEvent): void {
  if (glissee.value === null) return
  if (!glisserArme.value) {
    const depart = departGlisser.value
    if (!depart || Math.hypot(e.clientX - depart.x, e.clientY - depart.y) < SEUIL_GLISSER_PX) return
    glisserArme.value = true
    // Le geste est un glisser : la capture suit le pointeur hors de la barre.
    depart.element.setPointerCapture?.(depart.pointerId)
  }
  survolee.value = indexDepuisPointeur(e)
  apercuGlisser.value = gesteDepuisPointeur(e)
}
function indexDepuisPointeur(e: PointerEvent): number | null {
  const apercu = gesteDepuisPointeur(e)
  if (!apercu || apercu.indexGroupe < 0 || apercu.indexGroupe >= nombreGroupes.value) return survolee.value
  return indexPlat(apercu.indexGroupe, apercu.indexSousBarre)
}
function onPointerUp(e?: PointerEvent): void {
  retirerEcouteursAppui()
  const de = glissee.value
  const arme = glisserArme.value
  const apercu = arme ? (apercuGlisser.value ?? (e ? gesteDepuisPointeur(e) : null)) : null
  const etaitArme = glissee.value !== null && glisserArme.value
  glissee.value = null
  survolee.value = null
  apercuGlisser.value = null
  departGlisser.value = null
  glisserArme.value = false
  if (etaitArme) ignorerProchainClic = true
  if (de === null || !arme || !apercu) return
  const groupeCible = apercu.indexGroupe >= 0 && apercu.indexGroupe < nombreGroupes.value
    ? groupesDessines.value[apercu.indexGroupe]!
    : null
  const barreCible = groupeCible?.barres[apercu.indexSousBarre] ?? null
  emit('dropBar', {
    barId: idDe(de),
    groupeCibleId: groupeCible?.id ?? null,
    barreCibleId: barreCible ? (barreCible.id ?? barreCible.key) : null,
    zone: apercu.zone,
    cote: apercu.cote,
  })
}
function selectionner(index: number): void {
  if (ignorerProchainClic) {
    ignorerProchainClic = false
    return
  }
  if (props.interactive && !props.selectionSegments) emit('selectBar', idDe(index))
}
/** La barre est-elle choisie : liste multiple si fournie, sinon la barre unique. */
function estSelectionnee(barre: { id?: string; key?: string }): boolean {
  const id = barre.id ?? barre.key ?? ''
  const parentId = idParentModele(props.bars.bars, id)
  const ids = parentId === id ? [id] : [id, parentId]
  if (props.selectedBars !== null && props.selectedBars !== undefined) {
    return ids.some((candidat) => props.selectedBars!.includes(candidat))
  }
  return props.selectedBar !== null && ids.includes(props.selectedBar)
}
/** Une clé désigne-t-elle un segment d'une barre réellement dessinée (barre résiduelle) ? */
function cleDeSegmentDessine(cle: string): boolean {
  return props.bars.bars.some((barre) => {
    const id = barre.id ?? barre.key ?? ''
    return barre.segments.some((_, segmentIndex) => cleCibleSegment(id, segmentIndex) === cle)
  })
}
/** Le segment est-il choisi (toile Territoire(s) #1488, ou sélection de la toile #1578) : clé `barre::rang`. */
function estSegmentSelectionne(barre: { id?: string; key?: string }, segmentIndex: number): boolean {
  if (!props.selectedSegments) return false
  const id = barre.id ?? barre.key ?? ''
  if (props.selectedSegments.includes(cleCibleSegment(id, segmentIndex))) return true
  // Un segment généré appartient à sa barre écrite parente (#1488) : la clé
  // écrite `parent::rang` sélectionne tous ses segments membres.
  const parentId = idParentModele(props.bars.bars, id)
  if (parentId === id) return false
  return props.selectedSegments.some((cle) => {
    const cible = parserCibleSegment(cle)
    if (!cible || cible.barId !== parentId) return false
    // Une clé qui désigne un segment dessiné (barre résiduelle) ne sélectionne
    // jamais les membres générés.
    return !cleDeSegmentDessine(cle)
  })
}
/**
 * Un clic sur le rectangle d'un segment désigne CE segment, jamais la barre.
 * En toile Territoire(s) (#1488) le clic bascule ; en toile d'édition (#1578)
 * les modificateurs (Ctrl/Cmd, Maj) remontent au modèle de sélection des parties.
 */
function selectionnerSegment(
  barre: { id?: string; key?: string },
  segmentIndex: number,
  e?: MouseEvent,
): void {
  if (!props.interactive) return
  if (props.selectionSegments) {
    emit('selectSegment', barre.id ?? barre.key ?? '', segmentIndex)
    return
  }
  emit('selectSegment', barre.id ?? barre.key ?? '', segmentIndex, {
    ctrl: Boolean(e?.ctrlKey || e?.metaKey),
    shift: Boolean(e?.shiftKey),
  })
}
function survol(index: number | null): void {
  if (glissee.value !== null) return
  // Aucune infobulle pour une barre que l'Étendue cache (#1612 retour).
  if (index !== null && barresDessinees.value[index] && barreHorsEtendue(barresDessinees.value[index]!)) return
  actif.value = index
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
const peutEditerNom = computed(() => !props.selectionSeule && !props.selectionSegments && (props.interactive || props.editableLabels))
/**
 * L'édition d'un libellé (#1452) : une sous-barre (créneau singleton, comme
 * avant) ou le créneau entier (plusieurs sous-barres) — par id stable. La
 * machine d'édition et la boîte sont partagées avec l'Anneau (#1598).
 */
const {
  edition, ouvrir, valider: validerEdition, annuler: annulerEdition, reinitialiser: reinitialiserEdition,
} = useEditionNomEnPlace<'barre' | 'groupe'>({
  peutEditer: () => peutEditerNom.value,
  racine: trace,
  nomAutomatique: ({ kind }): string | undefined => (kind === 'groupe'
    ? (groupeEdite.value?.defaultName ?? groupeEdite.value?.name)
    : (barreEditee.value?.defaultName ?? barreEditee.value?.name)),
  commettre: ({ kind, id }, libelle) => {
    if (kind === 'groupe') emit('editGroupLabel', id, libelle)
    else emit('editBarLabel', id, libelle)
  },
})
const barreEditee = computed<FigureBarModel | null>(() => (edition.value?.kind === 'barre'
  ? barresDessinees.value.find((barre) => (barre.id ?? barre.key) === edition.value!.id) ?? null
  : null))
const groupeEdite = computed<FigureBarGroupModel | null>(() => (edition.value?.kind === 'groupe'
  ? groupesDessines.value.find((groupe) => groupe.id === edition.value!.id) ?? null
  : null))
const indexGroupeEdite = computed(() => {
  if (!edition.value) return -1
  if (edition.value.kind === 'groupe') return groupesDessines.value.findIndex((groupe) => groupe.id === edition.value!.id)
  const plat = barresDessinees.value.findIndex((barre) => (barre.id ?? barre.key) === edition.value!.id)
  return plat < 0 ? -1 : localisateur(plat).indexGroupe
})
const editionStyle = computed(() => {
  const i = indexGroupeEdite.value
  if (i < 0) return {}
  const x = horizontale.value ? Math.max(0, xNom(i) - 180) : xNom(i)
  return {
    left: `${Math.min(100, Math.max(0, (x / Math.max(1, largeur.value)) * 100))}%`,
    top: `${Math.min(100, Math.max(0, (yNom(i) / Math.max(1, geometrie.value.height)) * 100))}%`,
    transform: horizontale.value ? 'translate(0, -50%)' : tourner.value ? 'translate(-50%, -130%)' : 'translate(-50%, -150%)',
  }
})
function debuterEdition(index: number, evenement?: Event): void {
  if (!peutEditerNom.value) return
  const barre = barresDessinees.value[index]
  if (!barre) return
  const id = idDe(index)
  ouvrir({ kind: 'barre', id }, barre.name, elementDeclencheur(evenement))
  if (props.interactive) emit('selectBar', id)
}
/**
 * Le libellé d'un créneau : singleton sans libellé de créneau = sa barre
 * (comportement historique) ; créneau multi-sous-barres ou singleton portant
 * un libellé (#1452 revue : sinon ce libellé serait inchangeable) = le
 * créneau, par l'id du groupe.
 */
function debuterEditionGroupe(indexGroupe: number, evenement?: Event): void {
  if (!peutEditerNom.value) return
  const groupe = groupesDessines.value[indexGroupe]
  if (!groupe) return
  if (groupe.barres.length === 1 && !groupe.customLabel) {
    debuterEdition(indexPlat(indexGroupe, 0), evenement)
    return
  }
  ouvrir({ kind: 'groupe', id: groupe.id }, groupe.name, elementDeclencheur(evenement))
  if (props.interactive) emit('selectBar', groupe.barres[0]!.id ?? groupe.barres[0]!.key)
}
/**
 * Un appui sur l'étiquette ne démarre jamais le glisser de la barre : sans ce
 * garde, la capture du pointeur par la barre avale le clic de l'étiquette et
 * le nom ne s'édite jamais (vérifié au clic réel, #1369 r7).
 */
function onTickPointerDown(e: PointerEvent): void {
  if (peutEditerNom.value) e.stopPropagation()
}
function onKeydown(e: KeyboardEvent): void {
  if (e.key === 'Escape') { actif.value = null; return }
  if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft' && e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
  if (!nombre.value) return
  e.preventDefault()
  const delta = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : -1
  // Le cycle clavier ne visite que les barres dessinées (#1612 retour).
  const dessinees = barresDessinees.value.flatMap((barre, index) => (barreHorsEtendue(barre) ? [] : [index]))
  if (!dessinees.length) return
  const courant = dessinees.indexOf(actif.value ?? -1)
  const depart = courant >= 0 ? courant : (delta > 0 ? -1 : 0)
  actif.value = dessinees[(depart + delta + dessinees.length) % dessinees.length]!
}
watch(() => props.bars, () => { actif.value = null })

/* ------------------------------------------------ états */
const dessinerSvg = computed(() => props.interactive || (barresDessinees.value.length > 0 && !props.bars.toutesIndisponibles))
const montrerMessage = computed(() => !props.interactive &&
  (barresDessinees.value.length === 0 || props.bars.toutesIndisponibles) &&
  (props.mode === 'lecteur' || Boolean(props.errorText)))
const absentAuModele = computed(() => barresDessinees.value.length === 0 && props.mode === 'modele' && !props.interactive && !props.loading && !props.errorText)

/** L'aperçu du geste en cours (#1452) : crochet du créneau visé contre trait d'insertion aux bords. */
const apercuDiese = computed(() => {
  const apercu = apercuGlisser.value
  if (glissee.value === null || !apercu) return null
  const lieuGlissee = localisateur(glissee.value)
  return {
    ...apercu,
    propreGroupe: apercu.indexGroupe === lieuGlissee.indexGroupe,
    propreSousBarre: apercu.indexGroupe === lieuGlissee.indexGroupe && apercu.indexSousBarre === lieuGlissee.indexSousBarre,
  }
})
/** La frontière d'insertion DANS le créneau même (#1452 revue) : au bord de la sous-barre visée, selon le côté. */
function frontiereSousBarre(): number {
  const apercu = apercuDiese.value
  if (!apercu) return departCategorie()
  const centre = centreSousBarre(apercu.indexGroupe, apercu.indexSousBarre)
  const demi = epaisseurGroupe(apercu.indexGroupe) / 2
  return apercu.cote === 'apres' ? centre + demi : centre - demi
}
function frontiereApercu(): number {
  const apercu = apercuDiese.value
  if (!apercu) return departCategorie()
  if (apercu.zone === 'hors-avant') return departCategorie()
  if (apercu.zone === 'hors-apres') return departCategorie() + creneau.value * nombreGroupes.value
  return departCategorie() + creneau.value * (apercu.indexGroupe + (apercu.zone === 'apres' ? 1 : 0))
}

const description = computed(() => {
  const parties = [props.title || 'Figure', `${nombre.value} barre${nombre.value > 1 ? 's' : ''}`]
  if (nombreGroupes.value !== nombre.value) {
    parties.splice(1, 0, `${nombreGroupes.value} créneau${nombreGroupes.value > 1 ? 'x' : ''}`)
  }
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
    :data-interactive="interactive || editableLabels ? '' : undefined"
    :data-selection-segments="selectionSegments ? '' : undefined"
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
            @pointerleave="surSortieDessin"
            @keydown="onKeydown"
            @blur="survol(null)"
            @click="surClicBarre"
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

            <g v-if="presentationValeur.ticksVisible" class="cahier-barres__grille" aria-hidden="true">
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

            <g
              v-for="(groupe, indexGroupe) in groupesDessines"
              :key="groupe.id"
              class="cahier-barres__groupe"
              :data-groupe="groupe.id"
              :data-groupe-index="indexGroupe"
              :aria-label="groupe.name"
            >
              <title v-if="!etiquetteDessinee(indexGroupe)">{{ groupe.name }}</title>
              <!-- Aucun crochet statique dans la figure rendue (#1452 revue) : il ne paraît que
                   comme aperçu du geste de regroupement dans la toile, sur le créneau visé au centre. -->
              <path
                v-if="toile && apercuDiese && apercuDiese.zone === 'centre' && !apercuDiese.propreGroupe && apercuDiese.indexGroupe === indexGroupe"
                class="cahier-barres__crochet"
                :data-crochet-groupe="groupe.id"
                :d="crochet(indexGroupe)"
                aria-hidden="true"
              />
              <g
                v-for="(barre, indexSousBarre) in groupe.barres"
                :key="barre.key"
                class="cahier-barres__barre"
                :class="{ 'cahier-barres__barre--choisie': interactive && estSelectionnee(barre), 'cahier-barres__barre--glissee': interactive && glisserArme && glissee === indexPlat(indexGroupe, indexSousBarre), 'cahier-barres__barre--active': actif === indexPlat(indexGroupe, indexSousBarre) }"
                :data-barre="indexPlat(indexGroupe, indexSousBarre)"
                :data-barre-id="barre.id ?? barre.key"
                :data-sous-barre="indexSousBarre"
                :data-nom="barre.name"
                :data-total="barre.total ?? 'absent'"
                :data-indisponible="barre.missing ? '' : undefined"
                :tabindex="interactive && !barreHorsEtendue(barre) ? 0 : undefined"
                :role="interactive && !barreHorsEtendue(barre) ? 'button' : undefined"
                :aria-label="libelleBarreAccessible(barre)"
                :aria-pressed="interactive && !barreHorsEtendue(barre) ? estSelectionnee(barre) : undefined"
                @keydown.enter.prevent="selectionner(indexPlat(indexGroupe, indexSousBarre))"
                @keydown.space.prevent="selectionner(indexPlat(indexGroupe, indexSousBarre))"
                @pointerdown="pointeurPose($event); onPointerDown(indexPlat(indexGroupe, indexSousBarre), $event)"
                @pointerenter="$event.pointerType === 'mouse' && survol(indexPlat(indexGroupe, indexSousBarre))"
                @pointerleave="quitter($event)"
                @focus="survol(indexPlat(indexGroupe, indexSousBarre))"
                @blur="survol(null)"
              >
                <!-- Toute la zone de la sous-barre dessinée se survole : son rectangle étendu aux bords du créneau (#1482). Une barre cachée par l'Étendue n'a ni zone ni infobulle (#1612 retour). -->
                <rect
                  v-if="!barreHorsEtendue(barre)"
                  class="cahier-barres__zone"
                  :x="zoneSousBarre(indexGroupe, indexSousBarre).x"
                  :y="zoneSousBarre(indexGroupe, indexSousBarre).y"
                  :width="zoneSousBarre(indexGroupe, indexSousBarre).width"
                  :height="zoneSousBarre(indexGroupe, indexSousBarre).height"
                />
                <rect
                  v-if="interactive && estSelectionnee(barre) && !barreHorsEtendue(barre)"
                  class="cahier-barres__choix"
                  :x="horizontale ? marges.left : centreSousBarre(indexGroupe, indexSousBarre) - epaisseurGroupe(indexGroupe) / 2 - 4"
                  :y="horizontale ? centreSousBarre(indexGroupe, indexSousBarre) - epaisseurGroupe(indexGroupe) / 2 - 4 : marges.top"
                  :width="horizontale ? zone.largeur : epaisseurGroupe(indexGroupe) + 8"
                  :height="horizontale ? epaisseurGroupe(indexGroupe) + 8 : zone.hauteur"
                />
                <template v-if="!barre.missing">
                  <rect
                    v-for="rect in rectangles(indexGroupe, indexSousBarre)"
                    :key="rect.key"
                    class="cahier-barres__segment"
                    :class="{ 'cahier-barres__segment--choisi': estSegmentSelectionne(barre, rect.segmentIndex) }"
                    :data-segment="rect.key"
                    :data-segment-index="rect.segmentIndex"
                    :data-segment-choisi="estSegmentSelectionne(barre, rect.segmentIndex) ? '' : undefined"
                    :data-alpha="rect.alpha !== undefined ? String(rect.alpha) : undefined"
                    :x="rect.x" :y="rect.y" :width="rect.width" :height="rect.height"
                    :fill="rect.fill"
                    :tabindex="segmentsSelectionnables ? 0 : undefined"
                    :role="segmentsSelectionnables ? 'button' : undefined"
                    :aria-label="segmentsSelectionnables ? libelleSegmentDe(barre, rect.segmentIndex) : undefined"
                    :aria-pressed="segmentsSelectionnables ? estSegmentSelectionne(barre, rect.segmentIndex) : undefined"
                    @click.stop="selectionnerSegment(barre, rect.segmentIndex, $event)"
                    @keydown="surToucheSegment($event, barre, rect.segmentIndex)"
                  />
                </template>
                <text
                  v-else
                  class="cahier-barres__indisponible"
                  :x="horizontale ? base + 6 : centreSousBarre(indexGroupe, indexSousBarre)"
                  :y="horizontale ? centreSousBarre(indexGroupe, indexSousBarre) + 4 : base - 6"
                  :text-anchor="horizontale ? 'start' : 'middle'"
                  data-etat="indisponible"
                >{{ loading ? '…' : FIGURE_BARRES_NON_DISPONIBLE_LABEL }}</text>
              </g>

              <text
                v-if="etiquetteDessinee(indexGroupe)"
                class="cahier-barres__nom cahier-figure-tick-label"
                :class="{ 'cahier-barres__nom--editable': peutEditerNom }"
                :data-nom-barre="groupe.barres.length === 1 && !groupe.customLabel ? (groupe.barres[0]!.id ?? groupe.barres[0]!.key) : undefined"
                :data-nom-groupe="groupe.barres.length > 1 || groupe.customLabel ? groupe.id : undefined"
                :tabindex="peutEditerNom ? 0 : undefined"
                :role="peutEditerNom ? 'button' : undefined"
                :aria-label="peutEditerNom ? `${FIGURE_BARRES_MODIFIER_NOM_LABEL} : ${groupe.name}` : groupe.name"
                :x="xNom(indexGroupe)"
                :y="yNom(indexGroupe)"
                :text-anchor="horizontale ? 'end' : tourner ? 'end' : 'middle'"
                :transform="transformNom(indexGroupe)"
                @pointerdown="onTickPointerDown"
                @click.stop="debuterEditionGroupe(indexGroupe, $event)"
                @keydown.stop.enter.prevent="debuterEditionGroupe(indexGroupe, $event)"
                @keydown.stop.space.prevent="debuterEditionGroupe(indexGroupe, $event)"
              >
                <tspan
                  v-for="(ligne, i) in lignesNom(indexGroupe)"
                  :key="i"
                  :x="xNom(indexGroupe)"
                  :dy="i === 0 ? 0 : INTERLIGNE"
                >{{ ligne }}</tspan>
                <title>{{ groupe.name }}</title>
              </text>
            </g>

            <!-- Aperçu du glisser en cours (#1452) : crochet du créneau visé au centre,
                 trait d'insertion aux bords — jamais écrit avant le dépôt. -->
            <template v-if="apercuDiese">
              <rect
                v-if="apercuDiese.zone === 'centre' && !apercuDiese.propreGroupe"
                class="cahier-barres__apercu-groupe"
                data-apercu="groupe"
                :x="horizontale ? marges.left : centre(apercuDiese.indexGroupe) - creneau / 2 + 2"
                :y="horizontale ? centre(apercuDiese.indexGroupe) - creneau / 2 + 2 : marges.top + 2"
                :width="horizontale ? zone.largeur : creneau - 4"
                :height="horizontale ? creneau - 4 : zone.hauteur - 4"
              />
              <!-- Dans son propre créneau : la frontière d'insertion exacte (avant la première,
                   entre les sous-barres, après la dernière) plutôt qu'un contour général (#1452 revue). -->
              <line
                v-else-if="apercuDiese.zone === 'centre'"
                class="cahier-barres__apercu-insertion"
                data-apercu="insertion-sous-barre"
                :x1="horizontale ? marges.left : frontiereSousBarre()"
                :y1="horizontale ? frontiereSousBarre() : marges.top"
                :x2="horizontale ? marges.left + zone.largeur : frontiereSousBarre()"
                :y2="horizontale ? frontiereSousBarre() : marges.top + zone.hauteur"
              />
              <line
                v-else
                class="cahier-barres__apercu-insertion"
                data-apercu="insertion"
                :x1="horizontale ? marges.left : frontiereApercu()"
                :y1="horizontale ? frontiereApercu() : marges.top"
                :x2="horizontale ? marges.left + zone.largeur : frontiereApercu()"
                :y2="horizontale ? frontiereApercu() : marges.top + zone.hauteur"
              />
            </template>

            <!-- Flèches d'Étendue (#1612 retour) : la barre cachée ne dit rien
                 d'elle-même — la flèche, lue du compte du modèle, signale les
                 totaux au-delà. -->
            <template v-if="bars.horsEtendue">
              <FlecheHorsEtendue
                v-if="bars.horsEtendue.bas"
                :axe="horizontale ? 'x' : 'y'"
                cote="min"
                :x="horizontale ? marges.left : marges.left + zone.largeur / 2"
                :y="horizontale ? marges.top + zone.hauteur / 2 : marges.top + zone.hauteur"
                :direction="horizontale ? 'gauche' : 'bas'"
              />
              <FlecheHorsEtendue
                v-if="bars.horsEtendue.haut"
                :axe="horizontale ? 'x' : 'y'"
                cote="max"
                :x="horizontale ? marges.left + zone.largeur : marges.left + zone.largeur / 2"
                :y="horizontale ? marges.top + zone.hauteur / 2 : marges.top"
                :direction="horizontale ? 'droite' : 'haut'"
              />
            </template>

            <!-- Repère partagé (#1369) : APRÈS les barres et leurs piles, avant
                 la couche d'infobulle — jamais caché sous les données.
                 Hors de l'étendue dessinée, il ne se plaque pas au bord (#1612). -->
            <RepereFigure
              v-if="repere && repere.value >= minimum && repere.value <= maximum"
              :axis="repere.axis"
              :at="pos(repere.value)"
              :label="repere.label"
              :plot="{ left: marges.left, top: marges.top, right: marges.left + zone.largeur, bottom: marges.top + zone.hauteur }"
            />

            <!-- « + » au bout de l'axe : après la dernière barre, ou sous la dernière ligne. -->
            <g
              v-if="interactive && !selectionSeule && !selectionSegments"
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
                :cx="horizontale ? marges.left : centre(nombreGroupes)"
                :cy="horizontale ? centre(nombreGroupes) : base"
                r="9"
              />
              <text
                :x="horizontale ? marges.left : centre(nombreGroupes)"
                :y="horizontale ? centre(nombreGroupes) + 4 : base + 4"
                text-anchor="middle"
                aria-hidden="true"
              >+</text>
            </g>
          </svg>
          <EditionNomEnPlace
            v-if="peutEditerNom && edition && (barreEditee || groupeEdite)"
            v-model:texte="edition.texte"
            :style="editionStyle"
            :etiquette-aria="`${FIGURE_BARRES_MODIFIER_NOM_LABEL} : ${edition.kind === 'groupe' ? (groupeEdite?.defaultName ?? groupeEdite?.name ?? '') : (barreEditee?.defaultName ?? barreEditee?.name ?? '')}`"
            :a-auto="Boolean(edition.kind === 'groupe' ? groupeEdite?.customLabel : barreEditee?.customLabel)"
            :libelle-auto="FIGURE_BARRES_NOM_AUTO_LABEL"
            @valider="validerEdition"
            @annuler="annulerEdition"
            @reinitialiser="reinitialiserEdition"
          />
          <CahierFigureAxisLabels :geometry="geometrie" :x-ticks="etiquettesX" :y-ticks="etiquettesY" />
          <CahierFigureTooltip
            v-if="contenu && !toile"
            :id="tooltipId"
            class="cahier-figure-tooltip--chart cahier-barres__infobulle"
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

    <p v-if="montrerMessage" class="cahier-barres__vide" :role="errorText && !loading ? 'alert' : 'status'">
      {{ loading ? 'Chargement des valeurs…' : ((errorText || bars.emptyText) ?? FIGURE_BARRES_NON_DISPONIBLE_LABEL) }}
      <button v-if="errorText && !loading && onReessayer" type="button" class="bouton-reessayer" @click="onReessayer()">{{ FIGURE_RETENTER_LABEL }}</button>
    </p>
  </div>
</template>

<style scoped>
.cahier-barres { min-width: 0; width: 100%; }
.cahier-barres__trace { position: relative; width: 100%; -webkit-tap-highlight-color: transparent; }
.cahier-barres__svg { display: block; width: 100%; height: 100%; overflow: visible; user-select: none; }
.cahier-barres__svg:focus-visible { outline: var(--focus-ring); outline-offset: -2px; }
.cahier-barres__vide { margin: 0; color: var(--cahier-default, var(--editorial-muted)); font: var(--type-figure-legend); }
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
.cahier-barres__grille line { stroke: color-mix(in srgb, var(--cahier-theme, var(--cahier-default)) 17%, transparent); stroke-width: var(--cahier-figure-stroke-grid-width, 1); }
.cahier-barres__zone { fill: transparent; }
.cahier-barres__segment { shape-rendering: crispEdges; fill-opacity: 0.86; }
.cahier-barres__barre--active .cahier-barres__segment { fill-opacity: 1; }
.cahier-barres__barre--choisie .cahier-barres__segment { fill-opacity: 1; }
.cahier-barres[data-selection-segments] .cahier-barres__segment { cursor: pointer; }
.cahier-barres__segment--choisi { stroke: var(--ink); stroke-width: 2px; fill-opacity: 1; }
.cahier-barres__nom { font-size: var(--type-figure-tick-size); letter-spacing: var(--type-figure-label-tracking); }
.cahier-barres__nom--editable { cursor: text; }
.cahier-barres__nom--editable:hover { text-decoration: underline; }
.cahier-barres__indisponible { fill: var(--cahier-default, var(--editorial-muted)); font: var(--type-figure-label); font-size: var(--type-figure-tick-size); font-style: italic; }
.cahier-barres__piste { fill: color-mix(in srgb, var(--cahier-theme, var(--cahier-default)) 7%, transparent); }
.cahier-barres__choix { fill: color-mix(in srgb, var(--red, var(--accent-primary)) 8%, transparent); stroke: color-mix(in srgb, var(--red, var(--accent-primary)) 45%, transparent); stroke-width: 1; }
.cahier-barres__barre[role="button"] { cursor: pointer; outline: none; }
/* Surface interactive (toile + Modifier) : le pointeur partout, jamais le curseur texte hérité du contenu éditable (#1452 revue) — seuls les libellés éditables gardent leur curseur texte. */
.cahier-barres[data-interactive] .cahier-barres__svg { cursor: pointer; }
.cahier-barres__barre[role="button"]:focus-visible .cahier-barres__choix { stroke-width: 2; }
.cahier-barres__barre--glissee { opacity: 0.55; }
.cahier-barres__crochet { fill: none; stroke: color-mix(in srgb, var(--cahier-theme, var(--cahier-default)) 55%, transparent); stroke-width: 1.5; }
.cahier-barres__apercu-groupe { fill: color-mix(in srgb, var(--red, var(--accent-primary)) 8%, transparent); stroke: color-mix(in srgb, var(--red, var(--accent-primary)) 65%, transparent); stroke-width: 2; stroke-dasharray: 5 3; pointer-events: none; }
.cahier-barres__apercu-insertion { stroke: var(--red, var(--accent-primary)); stroke-width: 3; pointer-events: none; }
.cahier-barres__ajout { cursor: pointer; }
.cahier-barres__ajout circle { fill: transparent; stroke: var(--red, var(--accent-primary)); stroke-dasharray: 3 2; }
.cahier-barres__ajout text { fill: var(--red, var(--accent-primary)); font: 600 0.75rem/1 var(--font-figure-label, var(--font-body)); }
.cahier-barres__ajout:focus-visible circle { stroke-width: 2; }
.cahier-barres__infobulle.is-above { transform: translate(-50%, -100%); }
</style>
