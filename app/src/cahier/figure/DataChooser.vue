<script setup lang="ts">
/**
 * Choix des données d'une Figure (#1327).
 *
 * Un seul choix pour toute la figure : type, puis un encodage à la fois.
 * La liste des indicateurs se parcourt par Thème (ordre canonique) puis par
 * nom ; la recherche filtre la même liste sur les noms et les valeurs de
 * détail, sans classement par score. Le choix n'entre dans le document qu'au
 * « Valider ».
 */
import { computed, nextTick, ref, watch } from 'vue'

import { celluleCoordinateLabel, celluleCoordinateName, celluleLabel } from '@/atelier/celluleLabels'
import { acquireCelluleRefs } from '@/cellules'
import { compterMembresGenerateur, sourceDeBinding } from '@/cahier/figure/core/generateur'
import { planifierLecturesFigures } from '@/atelier/figureReadPlan'
import type { AdmittedCohort } from '@/atelier/types'
import type { Territoire } from '@/payload/types'
import {
  ANNULER_LABEL, FIGURE_AUCUN_INDICATEUR_TEXT,
  FIGURE_CHOISIR_LABEL, FIGURE_DETAILS_LABEL, FIGURE_ENCODING_COURT_LABELS,
  FIGURE_INDICATEUR_LABEL, FIGURE_INDICATEURS_LABEL, FIGURE_NIVEAU_LABEL, FIGURE_RECHERCHER_INDICATEUR_LABEL,
  FIGURE_CHARGEMENT_COURT_TEXT,

  FIGURE_RESULTAT_LABEL, FIGURE_RETENTER_LABEL, FIGURE_RETIRER_VARIABLE_LABEL, FIGURE_REFERENCES_LABEL, FIGURE_REPERE_CHOISIR_VARIABLE_LABEL,
  FIGURE_COULEUR_COORDONNEES_INCOMPLETES_LABEL,
  FIGURE_SECTION_DONNEES_LABEL, FIGURE_THEME_AUTRES_LABEL, FIGURE_TYPE_LABEL,
  FIGURE_SANS_UNITE_TEXT,
  FIGURE_SUIVANT_LABEL, FIGURE_VALIDER_LABEL, figureManqueLabel,
  figureReferenceIndisponiblePourNiveauxText,
  FIGURE_AJOUTER_LABEL, FIGURE_BARRES_AJOUTER_DANS_GROUPE_LABEL, FIGURE_BARRES_EMPILER_LABEL,
  FIGURE_COULEUR_PAR_TERRITOIRE_LABEL, FIGURE_COULEUR_PAR_INDICATEUR_LABEL,
  FIGURE_COURBE_AXE_AIDE_TEXT, FIGURE_COURBE_CHOISIR_AXE_LABEL, FIGURE_COURBE_MULTI_VALEURS_AIDE_TEXT,
  FIGURE_COURBE_REMPLACER_LABEL,
  figureCourbeAjouterSeriesLabel, figureCourbeAxeLabel, figureCourbeSeriesCountLabel,
  FIGURE_FILTRE_AUCUN_LABEL, FIGURE_FILTRE_EXPRESSION_MAX_LENGTH, FIGURE_FILTRE_PORTEE_AIDE_TEXT,
  FIGURE_FILTRE_PORTEE_FIGURE_LABEL, FIGURE_FILTRE_PORTEE_LABEL, FIGURE_SECTION_BARRES_LABEL,
  FIGURE_SECTION_COURBE_LABEL,
  FIGURE_SECTION_FILTRE_LABEL, FIGURE_SECTION_TERRITOIRE_LABEL, figureTerritoireSegmentsCountLabel,
} from '@/cahier/content'
import { NOMS_THEMES } from '@/fiche/onglets'
import { THEMES_CANONIQUES } from '@/payload/types'
import { NOMS_TYPES } from '@/fiche/onglets'
import { matchesText } from './search'
import { niveauAutorise, type FigureDiscoveryResource } from './discovery'
import { FIGURE_PREREGLAGES, type FigurePrereglage } from './prereglages'
import type { CahierFigureSpec, FigureBarsSpec, FigureCell, FigureColourSource, FigureEncoding, FigureLevel } from './types'
import { FIGURE_ENCODINGS, FIGURE_LEVELS } from './types'
import { ATTRIBUTS_REFERENCE, attributDisponiblePourNiveaux, attributPorteParReference, attributReference } from './referencesCouleur'
import { descripteurMarqueOptionnel } from './operations/registreMarques'
import PanneauNuage from './nuage/PanneauNuage.vue'
import PanneauBarres from './barres/PanneauBarres.vue'
import PanneauCourbe from './courbe/PanneauCourbe.vue'
import { appliquerFiltreSegmentsBarres, changerPrereglage, definirEncodage, definirFiltreFigure, definirNiveau, definirPartieBarres, definirPartieCourbe, reporterVersMarque, retirerEncodage as retirerEncodageSpec } from './operations'
import { composeFigure, type FigureModel } from './grammar'
import BarresCanvas from './barres/BarresCanvas.vue'
import CourbeCanvas from './courbe/CourbeCanvas.vue'
import CahierBarChart from './marks/CahierBarChart.vue'
import FiltreEditor from './filtre/FiltreEditor.vue'
import OngletsDonnees, { type OngletDonnee } from './OngletsDonnees.vue'
import OngletTerritoire from './territoire/OngletTerritoire.vue'
import {
  resoudreFiltre, texteAppercuFiltre, verbaliserFiltre, type FiltreSpecData,
} from './core/filtre'
import {
  ajouterBarre, ajouterBarreDansGroupe, assurerIdsBarres, barresVides, empilerSegment,
  raisonUniteDifferente, segmentDe, uniteIndicateur, uniteVerrouillee,
} from './barres/brouillon'
import { cleCibleSegment, idBarre, parserCibleSegment, sousBarres, type FigureTerritoryBinding } from './barres/types'
import { cibleModeleDepuisSegment, selectionModeleDepuisSegments } from './core/territoireOnglet'
import { regionDeLaReference } from './barres/modele'
import {
  ajouterSerie, assurerIdsCourbe, axeVerrouille, courbeVide, definirCelluleSerie, libelleAxe, raisonAxeDifferent,
  serieDe, uniteCourbeVerrouillee,
} from './courbe/brouillon'
import type { FigureCourbeSpec } from './courbe/types'

const props = withDefaults(defineProps<{
  open: boolean
  discovery: readonly FigureDiscoveryResource[]
  loading: boolean
  error: string | null
  /** Niveau courant de la figure (ou niveau par défaut à l'insertion). */
  level: FigureLevel
  /** Spec existante en édition ; null à l'insertion. */
  spec?: CahierFigureSpec | null
  /** Encodage à ouvrir en premier (clic sur une rangée) ; « filtre » ouvre l'onglet Filtre. */
  targetEncoding?: FigureEncoding | 'filtre' | null
  /**
   * Mode variable unique (#1369 r18) : aucun type ni bande d'encodages — le
   * dialogue ne choisit qu'UNE Cellule, rendue directement par l'événement
   * `choisirVariable`, pour un repère variable. Défaut = dialogue de Figure.
   */
  mode?: 'figure' | 'variable'
  /** La Cellule déjà choisie en mode variable, rouverte dans le détail. */
  initiale?: FigureCell | null
  prereglages?: readonly FigurePrereglage[]
  /** La référence des territoires : libellés et territoire fixé des barres. */
  reference?: readonly Territoire[]
  /** Le territoire du Cahier : défaut des barres et niveau de lecture. */
  territoire?: Territoire | null
}>(), { spec: null, targetEncoding: null, mode: 'figure', initiale: null, prereglages: () => FIGURE_PREREGLAGES, reference: () => [], territoire: null })

const emit = defineEmits<{
  save: [spec: CahierFigureSpec]
  /** Mode variable : la Cellule choisie, rendue directement (jamais une Figure). */
  choisirVariable: [cellule: FigureCell]
  cancel: []
  retry: []
}>()

/* ---------------------------------------------- état du brouillon */

type MarqueBrouillon = 'point' | 'bar' | 'line'

function brouillonVidePour(prereglage: FigurePrereglage, level: FigureLevel): CahierFigureSpec {
  const d = descripteurMarqueOptionnel(prereglage.mark)
  if (d) return d.brouillonVide(prereglage, level)
  // Marque inconnue : délègue au descripteur point (jamais de literal de spec).
  const point = descripteurMarqueOptionnel('point')
  if (point) return point.brouillonVide(prereglage, level)
  throw new Error('registre des marques vide')
}

const prereglagePoint = FIGURE_PREREGLAGES.find((p) => p.mark === 'point') ?? FIGURE_PREREGLAGES[0]!
const prereglageBar = FIGURE_PREREGLAGES.find((p) => p.mark === 'bar') ?? FIGURE_PREREGLAGES[0]!
const prereglageLine = FIGURE_PREREGLAGES.find((p) => p.mark === 'line') ?? FIGURE_PREREGLAGES[0]!

const brouillons = ref<Record<MarqueBrouillon, CahierFigureSpec>>({
  point: brouillonVidePour(prereglagePoint, 'commune'),
  bar: brouillonVidePour(prereglageBar, 'commune'),
  line: brouillonVidePour(prereglageLine, 'commune'),
})
const marqueActive = ref<MarqueBrouillon>('point')
const brouillonActif = computed(() => brouillons.value[marqueActive.value])

/** Écrit le brouillon actif via une opération nommée (jamais de mutation directe). */
function appliquerAuBrouillonActif(operation: (spec: CahierFigureSpec) => CahierFigureSpec): void {
  const marque = marqueActive.value
  brouillons.value = { ...brouillons.value, [marque]: operation(brouillons.value[marque]) }
}

/** Remplace la part Barres du brouillon actif (opération nommée). */
function surBars(bars: FigureBarsSpec): void {
  appliquerAuBrouillonActif((spec) => definirPartieBarres(spec, bars))
}
/** Remplace la part Courbe du brouillon actif (opération nommée). */
function surCourbe(courbe: FigureCourbeSpec): void {
  appliquerAuBrouillonActif((spec) => definirPartieCourbe(spec, courbe))
}

const activeEncoding = ref<FigureEncoding | null>(null)
/** Le brouillon du filtre de population (#1089 revue) : rien n'entre dans le document avant Valider. */
function filtreVideBrouillon(): FiltreSpecData { return { conditions: {}, expression: '', auto: true } }
const draftFiltre = ref<FiltreSpecData>(filtreVideBrouillon())
/**
 * Portée du filtre aux Barres (#1488) : « Figure entière » (défaut) ou un ou
 * plusieurs SEGMENTS choisis sur la toile. `draftFiltre` est le brouillon
 * édité dans la portée courante ; `draftFiltreFigure` et
 * `brouillonsFiltreSegments` (un brouillon PAR segment, par sa clé stable
 * `barId::rang`) gardent les éditions de la session du dialogue — rien
 * n'entre dans la spec avant « Valider ».
 */
const draftFiltreFigure = ref<FiltreSpecData>(filtreVideBrouillon())
const brouillonsFiltreSegments = ref<Record<string, FiltreSpecData>>({})
/** Les segments dont le brouillon a été ÉDITÉ dans cette session (seuls ils seront écrits au Valider). */
const segmentsFiltreModifies = ref<Record<string, true>>({})
/**
 * Geste multi-segments explicite : l'auteur sélectionne plusieurs segments
 * PUIS édite le brouillon courant — au Valider, ce brouillon est copié sur
 * CHAQUE segment sélectionné. Sans édition en multi-sélection, chaque segment
 * garde son propre brouillon (segment par segment).
 */
const multiSelectionEditee = ref(false)
const porteeFiltre = ref<'figure' | 'segments'>('figure')
const segmentsFiltreChoisis = ref<string[]>([])
function copieFiltre(filtre: FiltreSpecData): FiltreSpecData {
  return JSON.parse(JSON.stringify(filtre)) as FiltreSpecData
}
function idsSegmentsDansLordre(cles: readonly string[]): string[] {
  const choisis = new Set(cles)
  return sousBarres(barsActives.value).flatMap((sous) => {
    const barId = idBarre(sous.barre, sous.indexPlat)
    return sous.barre.segments
      .map((_, segmentIndex) => cleCibleSegment(barId, segmentIndex))
      .filter((cle) => choisis.has(cle))
  })
}
/** Les segments choisis dans l'ORDRE ÉCRIT des barres puis des segments (jamais l'ordre des clics). */
function idsSegmentsChoisisDansLordre(): string[] {
  return idsSegmentsDansLordre(segmentsFiltreChoisis.value)
}
/** La clé du contexte d'édition courant : la figure, ou le PREMIER segment choisi (ordre écrit). */
function clePorteeCourante(): string {
  if (porteeFiltre.value === 'figure') return 'figure'
  const premier = idsSegmentsChoisisDansLordre()[0]
  return premier ? `segment:${premier}` : 'figure'
}
function rangerBrouillon(cle: string): void {
  const copie = copieFiltre(draftFiltre.value)
  if (cle === 'figure') {
    draftFiltreFigure.value = copie
    return
  }
  if (cle.startsWith('segment:')) {
    const id = cle.slice('segment:'.length)
    brouillonsFiltreSegments.value = { ...brouillonsFiltreSegments.value, [id]: copie }
  }
}
function chargerBrouillon(cle: string): void {
  if (cle === 'figure') {
    draftFiltre.value = copieFiltre(draftFiltreFigure.value)
    return
  }
  const id = cle.slice('segment:'.length)
  // Brouillon de CE segment conservé pour la session ; à sa première ouverture
  // il démarre de son filtre stocké.
  const existant = brouillonsFiltreSegments.value[id]
  if (existant) {
    draftFiltre.value = copieFiltre(existant)
    return
  }
  const cible = parserCibleSegment(id)
  const sous = cible
    ? sousBarres(barsActives.value).find((s) => idBarre(s.barre, s.indexPlat) === cible.barId)
    : undefined
  const stocke = cible ? sous?.barre.segments[cible.segmentIndex]?.filtre : undefined
  const initial = stocke ? copieFiltre(stocke) : filtreVideBrouillon()
  brouillonsFiltreSegments.value = { ...brouillonsFiltreSegments.value, [id]: copieFiltre(initial) }
  draftFiltre.value = copieFiltre(initial)
}
/** Range le brouillon du contexte quitté et charge celui du nouveau, s'ils diffèrent. */
function basculerContexteFiltre(cleAvant: string): void {
  const cleApres = clePorteeCourante()
  if (cleApres === cleAvant) return
  rangerBrouillon(cleAvant)
  chargerBrouillon(cleApres)
}
/**
 * Un geste multi-segments explicite (plusieurs segments choisis PUIS édités)
 * vaut copie du brouillon courant sur les segments choisis : si la sélection
 * change avant « Valider », on scelle d'abord ce brouillon dans le brouillon
 * par segment de CHAQUE segment actuellement choisi, pour ne rien perdre.
 */
function scellerMultiSelectionEditee(): void {
  if (!multiSelectionEditee.value) return
  const choisies = idsSegmentsChoisisDansLordre()
  if (!choisies.length) { multiSelectionEditee.value = false; return }
  const brouillons = { ...brouillonsFiltreSegments.value }
  const modifiees = { ...segmentsFiltreModifies.value }
  for (const id of choisies) {
    brouillons[id] = copieFiltre(draftFiltre.value)
    modifiees[id] = true
  }
  brouillonsFiltreSegments.value = brouillons
  segmentsFiltreModifies.value = modifiees
  multiSelectionEditee.value = false
}
function surPorteeFigure(): void {
  const cleAvant = clePorteeCourante()
  scellerMultiSelectionEditee()
  porteeFiltre.value = 'figure'
  segmentsFiltreChoisis.value = []
  multiSelectionEditee.value = false
  basculerContexteFiltre(cleAvant)
}
/** Un clic sur un segment de la toile de portée bascule sa sélection (multi-segments). */
function basculerSegmentFiltre(cle: string): void {
  const cleAvant = clePorteeCourante()
  // La sélection change : une édition multi-segments en attente est d'abord
  // scellée sur les segments actuellement choisis, jamais jetée.
  scellerMultiSelectionEditee()
  const restants = new Set(segmentsFiltreChoisis.value)
  if (restants.has(cle)) restants.delete(cle)
  else restants.add(cle)
  segmentsFiltreChoisis.value = idsSegmentsDansLordre([...restants])
  porteeFiltre.value = segmentsFiltreChoisis.value.length ? 'segments' : 'figure'
  // Toute nouvelle sélection repart d'un multi-sélection NON éditée : seule une
  // édition ultérieure en multi-sélection active la copie sur les segments choisis.
  multiSelectionEditee.value = false
  basculerContexteFiltre(cleAvant)
}
/** Un clic dans la toile de portée : un membre généré désigne le segment générateur parent (#1488). */
function basculerSegmentModeleFiltre(modelBarId: string, modelSegmentIndex: number): void {
  const cible = cibleModeleDepuisSegment(barsActives.value, modeleBrouillon.value?.bars, modelBarId, modelSegmentIndex)
  if (cible) basculerSegmentFiltre(cible.key)
}
/**
 * Sélection dans l'onglet Territoire(s) : la portée du filtre suit les
 * SEGMENTS choisis (Barres) ou la figure (Courbe, sélection vide). Même
 * machinerie de brouillons que l'onglet Filtre : le geste multi-segments en
 * attente est scellé avant tout changement de portée, puis le brouillon de la
 * portée quittée est rangé et celui de la nouvelle chargée.
 */
function surSelectionTerritoireFiltre(clesSegments: readonly string[]): void {
  const cible = (panelActif.value === 'barres') ? idsSegmentsDansLordre(clesSegments) : []
  const porteeCible: 'figure' | 'segments' = cible.length ? 'segments' : 'figure'
  if (porteeFiltre.value === porteeCible && segmentsFiltreChoisis.value.join(',') === cible.join(',')) return
  const cleAvant = clePorteeCourante()
  scellerMultiSelectionEditee()
  segmentsFiltreChoisis.value = cible
  porteeFiltre.value = porteeCible
  multiSelectionEditee.value = false
  basculerContexteFiltre(cleAvant)
}
/** Édition par FiltreEditor : écrit le brouillon de la portée courante (segment par segment). */
function surDraftFiltre(next: FiltreSpecData): void {
  draftFiltre.value = next
  if (!(panelActif.value === 'barres') || porteeFiltre.value !== 'segments') return
  const premier = idsSegmentsChoisisDansLordre()[0]
  if (!premier) return
  brouillonsFiltreSegments.value = { ...brouillonsFiltreSegments.value, [premier]: copieFiltre(next) }
  segmentsFiltreModifies.value = { ...segmentsFiltreModifies.value, [premier]: true }
  if (segmentsFiltreChoisis.value.length > 1) multiSelectionEditee.value = true
}
const onglet = ref<'donnees' | 'filtre' | 'territoire'>('donnees')
/** Instantané du brouillon pour l'aperçu du filtre, rafraîchi avec un court délai (250 ms) : composer à chaque frappe coûterait cher. */
const brouillonApercu = ref<CahierFigureSpec | null>(null)
let delaiApercu: ReturnType<typeof setTimeout> | undefined
function programmerApercu(): void {
  if (delaiApercu) clearTimeout(delaiApercu)
  delaiApercu = setTimeout(() => {
    brouillonApercu.value = JSON.parse(JSON.stringify(specBrouillonActif())) as CahierFigureSpec
  }, 250)
}

/* détail : ressource choisie + valeurs de coordonnées en cours */
const selectedResourceId = ref<string | null>(null)
const draftCoords = ref<Record<string, string>>({})
/**
 * Courbe (#1471) : les valeurs cochées par coordonnée non-axe pour une
 * NOUVELLE série. Plusieurs valeurs (ex. plusieurs modes) produisent une
 * série chacune ; une seule valeur garde le flux simple d'aujourd'hui.
 */
const draftMultiCourbe = ref<Record<string, string[]>>({})
const searchQuery = ref('')
const detailFilters = ref<Record<string, string>>({})
const mobileStep = ref<'list' | 'details'>('list')
function isPhone() { return typeof window !== 'undefined' && window.matchMedia('(max-width: 760px)').matches }

const prereglage = computed<FigurePrereglage>(() =>
  props.prereglages.find((p) => p.id === brouillonActif.value.prereglage) ?? props.prereglages[0]!)

const requiredEncodings = computed<readonly FigureEncoding[]>(() => prereglage.value.encodings)
function isRequired(enc: FigureEncoding): boolean { return requiredEncodings.value.includes(enc) }

const niveauActif = computed<FigureLevel>(() => brouillonActif.value.rows.level)
const encodagesActifs = computed(() => brouillonActif.value.encodings)

/* ---------------------------------------------- barres : toile et valeurs */

const descActif = computed(() => descripteurMarqueOptionnel(marqueActive.value))
const panelActif = computed(() => descActif.value?.panel ?? 'nuage')
const panneauNuageRef = ref<InstanceType<typeof PanneauNuage> | null>(null)
const panneauBarresRef = ref<InstanceType<typeof PanneauBarres> | null>(null)
const panneauCourbeRef = ref<InstanceType<typeof PanneauCourbe> | null>(null)
void panneauNuageRef
void panneauCourbeRef
/** Ce que le prochain choix de Cellule remplira : un nouveau groupe, une pile, ou une sous-barre dans un groupe (#1452). */
const cibleBarre = ref<{ kind: 'nouvelle' } | { kind: 'segment'; barId: string } | { kind: 'groupe'; groupeId: string }>({ kind: 'nouvelle' })
/** L'axe que l'auteur désigne pour la PREMIÈRE série (avant verrouillage) : le nom de sa coordonnée. */
const draftAxeCourbe = ref<string | null>(null)
/** Ce que le prochain choix de Cellule remplira : une nouvelle série, ou la Cellule d'une série existante. */
const cibleCourbe = ref<{ kind: 'nouvelle' } | { kind: 'cellule'; serieId: string }>({ kind: 'nouvelle' })
const draftCohorts = ref<AdmittedCohort[]>([])
const valeursChargement = ref(false)

/** La part Barres du brouillon actif (source unique). */
const barsActives = computed<FigureBarsSpec>(() => brouillons.value.bar.bars ?? barresVides())
/** La part Courbe du brouillon actif (source unique). */
const courbeActive = computed<FigureCourbeSpec>(() => brouillons.value.line.courbe ?? courbeVide())

/** L'unité de la première barre : toute autre unité est grisée, avec la raison. */
const uniteBarres = computed(() => uniteVerrouillee(barsActives.value, props.discovery))
/** L'unité verrouillée de la Courbe : celle de sa première série. */
const uniteCourbe = computed(() => uniteCourbeVerrouillee(courbeActive.value, props.discovery))
/** L'axe verrouillé de la Courbe (stocké dans la spec dès la première série). */
const axeCourbe = computed(() => axeVerrouille(courbeActive.value, props.discovery))
/** L'axe opérant de la saisie : le verrou, ou la coordonnée que l'auteur désigne pour la première série. */
const axeSaisie = computed(() => axeCourbe.value ?? (panelActif.value === 'courbe' ? draftAxeCourbe.value : null))
const premierResourceSerie = computed(() => {
  const premiere = courbeActive.value.series[0]
  if (premiere) return props.discovery.find((r) => r.resource_id === premiere.cell.resource)
  return selectedResourceId.value ? props.discovery.find((r) => r.resource_id === selectedResourceId.value) : undefined
})
const axeLibelle = computed(() => {
  const axe = axeSaisie.value
  if (!axe) return null
  const res = premierResourceSerie.value
  return res ? libelleAxe(res, axe) : axe
})

/** Le brouillon de filtre de la figure : celui édité, ou celui mis de côté pendant une portée segments (#1488). */
function filtreFigureBrouillon(): FiltreSpecData {
  return (panelActif.value === 'barres') && porteeFiltre.value === 'segments' ? draftFiltreFigure.value : draftFiltre.value
}

/** Les filtres de segments effectifs de la session : brouillons modifiés + geste multi-segments explicite. */
function filtresSegmentsEffectifs(): Record<string, FiltreSpecData> {
  const effectifs: Record<string, FiltreSpecData> = {}
  for (const id of Object.keys(segmentsFiltreModifies.value)) {
    const filtre = brouillonsFiltreSegments.value[id]
    if (filtre) effectifs[id] = copieFiltre(filtre)
  }
  if ((panelActif.value === 'barres') && porteeFiltre.value === 'segments') {
    const choisies = idsSegmentsChoisisDansLordre()
    if (choisies.length > 1 && multiSelectionEditee.value) {
      // Geste explicite : multi-sélection PUIS édition — le brouillon courant
      // est copié sur CHAQUE segment sélectionné (copies profondes distinctes).
      for (const id of choisies) effectifs[id] = copieFiltre(draftFiltre.value)
    } else {
      const premier = choisies[0]
      if (premier && segmentsFiltreModifies.value[premier]) {
        effectifs[premier] = copieFiltre(draftFiltre.value)
      }
    }
  }
  return effectifs
}

/** Erreur d'expression de filtre (buffer UI) : un filtre invalide ne doit jamais être commis. */
/** Erreur d'expression de filtre (buffer UI) : un filtre invalide ne doit jamais être commis. */
function erreurExpressionFiltre(): { message: string } | null {
  const erreurDe = (filtre: FiltreSpecData | null | undefined) =>
    filtre && Object.keys(filtre.conditions).length ? resoudreFiltre(filtre).erreur : null
  // Erreur du brouillon actif (figure ou segment courant) : visible pour la marque active.
  const active = erreurDe(draftFiltre.value)
  if (active) return active
  // La validité des filtres de segments Barres appartient au panneau Barres (#1556).
  if (panelActif.value === 'barres') {
    return panneauBarresRef.value?.erreurExpressionFiltre({
      draftFiltre: draftFiltre.value,
      porteeFiltre: porteeFiltre.value,
      draftFiltreFigure: draftFiltreFigure.value,
      segmentsFiltreModifies: segmentsFiltreModifies.value,
      brouillonsFiltreSegments: brouillonsFiltreSegments.value,
    }) ?? null
  }
  return null
}

/** Commit le buffer de filtre dans le brouillon actif (figure, puis segments modifiés). */
function commettreBufferFiltreDansBrouillon(): void {
  // Un filtre invalide ne doit jamais atteindre le brouillon (ADR-0058 / #1538).
  if (erreurExpressionFiltre()) return
  const filtreFigure = filtreFigureBrouillon()
  appliquerAuBrouillonActif((spec) => {
    let next = definirFiltreFigure(spec, filtreFigure)
    if (panelActif.value === 'barres') {
      for (const [cle, filtre] of Object.entries(filtresSegmentsEffectifs())) {
        next = appliquerFiltreSegmentsBarres(next, [cle], filtre)
      }
    }
    return next
  })
}

/** Le brouillon du filtre de figure tel que l'onglet Territoire(s) doit le compter. */
const filtreFigureTerritoire = computed<FiltreSpecData>(() => copieFiltre(filtreFigureBrouillon()))
/**
 * Le filtre effectif de chaque SEGMENT pour l'aperçu du dialogue Développer :
 * brouillon de la session s'il existe, sinon le filtre stocké du segment.
 */
const filtresSegmentsTerritoire = computed<Record<string, FiltreSpecData>>(() => {
  if (!(panelActif.value === 'barres')) return {}
  const effectifs = filtresSegmentsEffectifs()
  const out: Record<string, FiltreSpecData> = {}
  for (const sous of sousBarres(barsActives.value)) {
    const barId = idBarre(sous.barre, sous.indexPlat)
    sous.barre.segments.forEach((segment, segmentIndex) => {
      const cle = cleCibleSegment(barId, segmentIndex)
      const filtre = effectifs[cle] ?? segment.filtre
      if (filtre) out[cle] = copieFiltre(filtre)
    })
  }
  return out
})

/** Spécule un brouillon pour l'aperçu : brouillon actif + buffer de filtre (jamais commis). */
function specApercu(): CahierFigureSpec {
  let spec = brouillonActif.value
  // Overlay du buffer de filtre (UI) pour l'aperçu live, sans commettre dans le brouillon.
  spec = definirFiltreFigure(spec, filtreFigureBrouillon())
  if (panelActif.value === 'barres') {
    for (const [cle, filtre] of Object.entries(filtresSegmentsEffectifs())) {
      spec = appliquerFiltreSegmentsBarres(spec, [cle], filtre)
    }
  }
  // Nuage : applique la sélection en cours complète comme encodage (aperçu).
  if ((panelActif.value === 'nuage') && activeEncoding.value && selectedResource.value) {
    const res = selectedResource.value
    const coords = res.cellule?.coordinates ?? []
    if (coords.every((c) => !!draftCoords.value[c.name])) {
      spec = definirEncodage(spec, activeEncoding.value, { resource: res.resource_id, coordinates: { ...draftCoords.value } })
    }
  }
  return spec
}

/** Le brouillon actif (source unique). */
function specBrouillonActif(): CahierFigureSpec {
  return specApercu()
}

/** Le modèle rendu du brouillon : la toile montre de vraies valeurs, triées, jamais un zéro. */
const modeleBrouillon = computed<FigureModel | null>(() => {
  if (props.mode === 'variable') return null
  return composeFigure({
    spec: specBrouillonActif(),
    reference: props.reference,
    cohorts: draftCohorts.value,
    discovery: props.discovery,
    cahierTerritory: props.territoire,
  })
})

/**
 * Les territoires résolus des segments de Barres (#1089 revue S1) : les candidats
 * du filtre aux Barres sont l'union de leurs membres/contreparties au niveau
 * mesuré — jamais le niveau de lignes global. En portée barres (#1453), seuls
 * les segments des barres choisies sont candidats.
 */
/**
 * Les territoires candidats d'un rattachement pour le filtre : un générateur
 * (#1487) se lit au niveau de ses MEMBRES (`level`), pas au niveau de sa
 * source — les niveaux offerts et les candidats suivent les lignes lues.
 */
function territoiresDeBinding(binding: FigureTerritoryBinding): Territoire[] {
  if (binding.kind === 'generator') {
    return [...compterMembresGenerateur(binding.source, binding.level, null, props.reference, {
      cahier: props.territoire,
    }).eligibles]
  }
  const territoire = sourceDeBinding(binding)
  if (territoire.kind === 'fixed') {
    const { type, id } = territoire
    const trouve = props.reference.find((t) => t.type === type && t.territoire === id)
    // Même résolution que la composition (#1453 revue) : un fixe absent de
    // la référence garde son niveau déclaré, jamais rien.
    return [trouve ?? { territoire: id, type, nom: id, departement: null, epci: null }]
  }
  // Lié au Cahier sans territoire de page : la région de la référence,
  // exactement le repli de `resoudreTerritoire` — jamais le niveau de lignes.
  const resolu = props.territoire ?? regionDeLaReference(props.reference)
  return resolu ? [resolu] : []
}

const territoiresSegments = computed<Territoire[]>(() => {
  const resolus: Territoire[] = []
  // Courbe (#1471) : les candidats du filtre sont les territoires des séries,
  // exactement la résolution de la composition — jamais le niveau de lignes.
  if ((panelActif.value === 'courbe')) {
    for (const serie of courbeActive.value.series) {
      resolus.push(...territoiresDeBinding(serie.territory))
    }
    return resolus
  }
  if (!(panelActif.value === 'barres')) return []
  const idsChoisis = porteeFiltre.value === 'segments' && segmentsFiltreChoisis.value.length
    ? new Set(idsSegmentsChoisisDansLordre())
    : null
  for (const sous of sousBarres(barsActives.value)) {
    const barId = idBarre(sous.barre, sous.indexPlat)
    sous.barre.segments.forEach((segment, segmentIndex) => {
      if (idsChoisis && !idsChoisis.has(cleCibleSegment(barId, segmentIndex))) return
      resolus.push(...territoiresDeBinding(segment.territory))
    })
  }
  return resolus
})
/** Le niveau commun des segments, s'il est unique : celui contre lequel l'effet se juge ; null = mixte. */
const niveauSegmentBarres = computed<FigureLevel | null>(() => {
  const niveaux = new Set(territoiresSegments.value.map((t) => t.type as FigureLevel))
  return niveaux.size === 1 ? [...niveaux][0]! : null
})

/** Le compte sous l'onglet Filtre : celui du modèle composé du brouillon (débouncé), jamais un second calcul. */
const modeleApercuFiltre = computed<FigureModel | null>(() => {
  if (props.mode === 'variable' || !brouillonApercu.value) return null
  return composeFigure({
    spec: brouillonApercu.value,
    reference: props.reference,
    cohorts: draftCohorts.value,
    discovery: props.discovery,
    cahierTerritory: props.territoire,
  })
})
const apercuFiltreBrouillon = computed<string | null>(() => {
  const modele = modeleApercuFiltre.value
  // Portée segments (#1488) : l'aperçu ne parle que des SEGMENTS choisis —
  // même plomberie, modèle restreint à ces segments-là (jamais toute la barre).
  if ((panelActif.value === 'barres') && porteeFiltre.value === 'segments' && modele?.bars && segmentsFiltreChoisis.value.length) {
    // Erreur de figure d'abord (globale, lue sur le modèle composé)…
    if (modele.filterInfo?.erreur) return modele.filterInfo.erreur
    const cibles = idsSegmentsChoisisDansLordre()
      .map(parserCibleSegment)
      .filter((cible): cible is NonNullable<typeof cible> => cible !== null)
    // …puis l'erreur d'UN segment choisi, lue sur la spec d'aperçu (#1488 :
    // locale au segment dans le modèle, elle ne paraît que dans CETTE portée).
    const plats = brouillonApercu.value?.bars ? sousBarres(brouillonApercu.value.bars) : []
    for (const cible of cibles) {
      const segment = plats.find((s) => idBarre(s.barre, s.indexPlat) === cible.barId)
        ?.barre.segments[cible.segmentIndex]
      const erreur = resoudreFiltre(segment?.filtre).erreur
      if (erreur) return erreur.message
    }
    const clesModele = new Set(selectionModeleDepuisSegments(barsActives.value, modele.bars, cibles))
    const bars = modele.bars.bars
      .map((barre) => {
        const segments = barre.segments.filter((_, segmentIndex) =>
          clesModele.has(cleCibleSegment(barre.id ?? barre.key, segmentIndex)))
        return segments.length ? { ...barre, segments } : null
      })
      .filter((barre): barre is NonNullable<typeof barre> => barre !== null)
    const parId = new Map(bars.map((barre) => [barre.id, barre]))
    return texteAppercuFiltre({
      ...modele,
      bars: {
        ...modele.bars,
        bars,
        groupes: modele.bars.groupes
          .map((g) => ({ ...g, barres: g.barres.map((b) => parId.get(b.id)).filter((b): b is NonNullable<typeof b> => b !== undefined) }))
          .filter((g) => g.barres.length > 0),
      },
      filterInfo: modele.filterInfo ? { ...modele.filterInfo, erreur: null } : modele.filterInfo,
    })
  }
  return texteAppercuFiltre(modele)
})
/** Erreur d'expression qui empêcherait Valider : portée active, figure et segments modifiés de la session. */
const erreurFiltreBrouillon = computed(() => erreurExpressionFiltre())
/** Verbalisation du filtre actif de la portée courante, ou null s'il n'y a aucune condition active. */
const resumeFiltrePortee = computed<string | null>(() => {
  const actives = Object.values(draftFiltre.value.conditions).filter((c) => !c.libre)
  if (!actives.length) return null
  return verbaliserFiltre(draftFiltre.value, { discovery: props.discovery, reference: props.reference })
    ?? (draftFiltre.value.expression || null)
})
const resumeFiltreBrouillon = computed(() => resumeFiltrePortee.value ?? FIGURE_FILTRE_AUCUN_LABEL)

/** Le contexte FiltreEditor partagé entre l'onglet Filtre et le panneau Territoire(s). */
const contexteFiltreTerritoire = computed(() => ({
  niveauLignes: niveauActif.value,
  niveauSegment: niveauSegmentBarres.value,
  territoiresSegments: territoiresSegments.value,
  mode: descActif.value?.panel ?? 'nuage',
  discovery: props.discovery,
  reference: props.reference,
  cohorts: draftCohorts.value,
  chargement: valeursChargement.value,
  apercu: apercuFiltreBrouillon.value,
  territoire: props.territoire,
}))

/** Les cellules de la bande partagée (#1089 revue C) : mêmes formes Nuage et Barres. */
const ongletsNuage = computed<OngletDonnee[]>(() => [
  ...FIGURE_ENCODINGS.map((enc) => ({
    id: enc,
    label: FIGURE_ENCODING_COURT_LABELS[enc],
    choix: encodingStateLabel(enc),
    actif: activeEncoding.value === enc && onglet.value !== 'filtre',
    requis: isRequired(enc),
    rempli: celluleValide(encodagesActifs.value[enc]),
    retirerLabel: encodagesActifs.value[enc] != null && !isRequired(enc)
      ? FIGURE_RETIRER_VARIABLE_LABEL
      : null,
  })),
  {
    id: 'filtre',
    label: FIGURE_SECTION_FILTRE_LABEL,
    choix: resumeFiltreBrouillon.value,
    actif: onglet.value === 'filtre',
    rempli: Object.values(draftFiltre.value.conditions).some((c) => !c.libre),
  },
])
const ongletsBarres = computed<OngletDonnee[]>(() => [
  {
    id: 'toile',
    label: FIGURE_SECTION_BARRES_LABEL,
    choix: `${sousBarres(barsActives.value).length} barre${sousBarres(barsActives.value).length > 1 ? 's' : ''}`,
    actif: onglet.value === 'donnees' && activeEncoding.value !== 'colour',
  },
  {
    id: 'territoire',
    label: FIGURE_SECTION_TERRITOIRE_LABEL,
    choix: figureTerritoireSegmentsCountLabel(
      sousBarres(barsActives.value).reduce((nombre, sous) => nombre + sous.barre.segments.length, 0),
    ),
    actif: onglet.value === 'territoire',
  },
  {
    id: 'colour',
    label: FIGURE_ENCODING_COURT_LABELS.colour,
    choix: encodingStateLabel('colour'),
    actif: activeEncoding.value === 'colour' && onglet.value !== 'filtre',
    requis: false,
    rempli: Boolean(encodagesActifs.value.colour),
    retirerLabel: encodagesActifs.value.colour != null && !couleurEstDefautMarque.value ? FIGURE_RETIRER_VARIABLE_LABEL : null,
  },
  {
    id: 'filtre',
    label: FIGURE_SECTION_FILTRE_LABEL,
    choix: resumeFiltreBrouillon.value,
    actif: onglet.value === 'filtre',
    rempli: Object.values(draftFiltre.value.conditions).some((c) => !c.libre)
      || Object.values(draftFiltreFigure.value.conditions).some((c) => !c.libre)
      || Object.values(brouillonsFiltreSegments.value).some((filtre) =>
        Object.values(filtre.conditions).some((c) => !c.libre))
      || sousBarres(barsActives.value).some((sous) =>
        sous.barre.segments.some((segment) =>
          segment.filtre && Object.values(segment.filtre.conditions).some((c) => !c.libre))),
  },
])
function surOngletNuage(id: string): void {
  if (id === 'filtre') onglet.value = 'filtre'
  else selectEncoding(id as FigureEncoding)
}

const ongletsCourbe = computed<OngletDonnee[]>(() => [
  {
    id: 'toile',
    label: FIGURE_SECTION_COURBE_LABEL,
    choix: String(courbeActive.value.series.length),
    actif: onglet.value === 'donnees' && activeEncoding.value !== 'colour',
  },
  {
    id: 'territoire',
    label: FIGURE_SECTION_TERRITOIRE_LABEL,
    choix: figureCourbeSeriesCountLabel(courbeActive.value.series.length),
    actif: onglet.value === 'territoire',
  },
  {
    id: 'colour',
    label: FIGURE_ENCODING_COURT_LABELS.colour,
    choix: encodingStateLabel('colour'),
    actif: activeEncoding.value === 'colour' && onglet.value !== 'filtre',
    requis: false,
    rempli: Boolean(encodagesActifs.value.colour),
    retirerLabel: encodagesActifs.value.colour != null && !couleurEstDefautMarque.value ? FIGURE_RETIRER_VARIABLE_LABEL : null,
  },
  {
    id: 'filtre',
    label: FIGURE_SECTION_FILTRE_LABEL,
    choix: resumeFiltreBrouillon.value,
    actif: onglet.value === 'filtre',
    rempli: Object.values(draftFiltre.value.conditions).some((c) => !c.libre),
  },
])
function surOngletToile(id: string): void {
  const quitteCouleur = activeEncoding.value === 'colour' && id !== 'colour'
  if (id === 'colour') {
    onglet.value = 'donnees'
    activeEncoding.value = 'colour'
    resetDetail()
    loadEncodingIntoDetail('colour')
    return
  }
  if (quitteCouleur) resetDetail()
  if (id === 'filtre') { onglet.value = 'filtre'; activeEncoding.value = null; return }
  if (id === 'territoire') { onglet.value = 'territoire'; activeEncoding.value = null; return }
  onglet.value = 'donnees'
  activeEncoding.value = null
}

let controleurValeurs: AbortController | null = null
let sequenceValeurs = 0
async function acquerirValeurs(): Promise<void> {
  if (props.mode === 'variable') return
  const { missing, kept } = planifierLecturesFigures(
    [specBrouillonActif()], draftCohorts.value, props.territoire?.type ?? 'region', props.discovery,
  )
  if (kept.length !== draftCohorts.value.length || kept.some((c, i) => c !== draftCohorts.value[i])) {
    draftCohorts.value = kept
  }
  if (!missing.length) return
  controleurValeurs?.abort()
  const controleur = new AbortController()
  controleurValeurs = controleur
  const sequence = ++sequenceValeurs
  valeursChargement.value = true
  try {
    const nouveaux = await acquireCelluleRefs(missing, { signal: controleur.signal })
    if (sequence !== sequenceValeurs) return
    draftCohorts.value = [...draftCohorts.value, ...nouveaux]
  } catch {
    // Une lecture partielle garde les valeurs déjà lues ; la toile montre l'absence.
  } finally {
    if (sequence === sequenceValeurs) valeursChargement.value = false
  }
}

/**
 * La signature des lectures du brouillon : clés (Cellule, niveau) seulement.
 * Taper l'expression ou une borne ne change aucun plan — aucune relecture,
 * aucun abort/replan par frappe (le JSON du brouillon entier, lui, change).
 */
function signatureLectures(): string {
  const { wantedKeys } = planifierLecturesFigures(
    [specBrouillonActif()], [], props.territoire?.type ?? 'region', props.discovery,
  )
  return [...wantedKeys].sort().join('|')
}
watch(
  () => [signatureLectures(), props.discovery, props.open] as const,
  () => { if (props.open) void acquerirValeurs() },
)

/** L'aperçu du filtre suit le brouillon avec 250 ms de délai : les cases de l'histogramme sont en cache, la composition non. */
watch(
  () => [
    JSON.stringify(barsActives.value), JSON.stringify(courbeActive.value), JSON.stringify(draftFiltre.value), JSON.stringify(Object.fromEntries(
      Object.entries(encodagesActifs.value).map(([enc, cell]) => [enc, cell && 'resource' in cell ? cell : null]),
    )), niveauActif.value, props.open,
    // La portée et ses segments changent l'aperçu comme le brouillon lui-même (#1488).
    porteeFiltre.value, segmentsFiltreChoisis.value.join(','), JSON.stringify(draftFiltreFigure.value),
    JSON.stringify(brouillonsFiltreSegments.value), JSON.stringify(segmentsFiltreModifies.value), multiSelectionEditee.value,
  ] as const,
  () => { if (props.open && props.mode === 'figure') programmerApercu() },
)

/**
 * La raison de griser un indicateur de la liste, ou null quand il convient.
 * Barres : le seul verrou d'unité. Courbe (#1471) : deux verrous, l'axe puis
 * l'unité — une Cellule qui ne déclare pas la coordonnée de l'axe est grisée
 * avec sa raison nommée, puis une autre unité est refusée par le même
 * mécanisme `raisonUniteDifferente` que les Barres.
 */
function raisonIndisponible(hit: { resource: FigureDiscoveryResource }): string | null {
  if (activeEncoding.value === 'colour') return null
  const unite = uniteIndicateur(hit.resource, hit.resource.resource_id, hit.resource.cellule?.default_point)
  // Une ressource que la marque ne peut pas porter (ex. Courbe : sans axe) est grisée.
  const raisonIneligible = descActif.value?.raisonRessourceIneligible(hit.resource) ?? null
  if (raisonIneligible) return raisonIneligible
  if ((panelActif.value === 'courbe')) {
    // L'axe candidat de la première série compte comme un verrou pour la liste
    // : une ressource qui ne le déclare pas est déjà grisée, avec sa raison.
    // Le verrou d'UNITÉ, lui, ne s'active qu'une fois une série commitée
    // (`uniteCourbe` n'est encore null qu'avant la première série) : désigner un
    // axe candidat ne doit jamais griser une autre unité — l'auteur peut
    // encore changer son premier choix.
    const axe = axeCourbe.value ?? draftAxeCourbe.value
    const figureVide = courbeActive.value.series.length === 0 && !draftAxeCourbe.value
    const raisonAxe = raisonAxeDifferent(axe, axeLibelle.value, hit.resource, figureVide)
    if (raisonAxe) return raisonAxe
    return raisonUniteDifferente(uniteCourbe.value, unite, courbeActive.value.series.length === 0)
  }
  if ((panelActif.value === 'barres')) {
    return raisonUniteDifferente(uniteBarres.value, unite, sousBarres(barsActives.value).length === 0)
  }
  return null
}

/** Entre la Cellule choisie (coordonnées complètes) dans la toile. */
function commettreSegment(): boolean {
  const res = selectedResource.value
  if (!res) return false
  const coords = res.cellule?.coordinates ?? []
  if (!coords.every((c) => !!draftCoords.value[c.name])) return false
  const segment = segmentDe({ resource: res.resource_id, coordinates: { ...draftCoords.value } })
  appliquerAuBrouillonActif((spec) => {
    const bars = spec.bars ?? barresVides()
    const nextBars = cibleBarre.value.kind === 'nouvelle'
      ? ajouterBarre(bars, segment)
      : cibleBarre.value.kind === 'groupe'
        ? ajouterBarreDansGroupe(bars, cibleBarre.value.groupeId, segment)
        : empilerSegment(bars, cibleBarre.value.barId, segment)
    return definirPartieBarres(spec, nextBars)
  })
  cibleBarre.value = { kind: 'nouvelle' }
  resetDetail()
  return true
}

function coordonneesCompletes(): boolean {
  const res = selectedResource.value
  if (!res) return false
  return (res.cellule?.coordinates ?? []).every((c) => !!draftCoords.value[c.name])
}

/** L'axe opérant de la Courbe pour le choix en cours : verrouillé, ou celui que l'auteur désigne. */
function axeCourantCourbe(): string | null {
  return axeCourbe.value ?? draftAxeCourbe.value
}

/** Les coordonnées de la série sont-elles complètes : l'axe choisi, toutes les autres fixées ? */
function coordonneesSerieCompletes(): boolean {
  const res = selectedResource.value
  const axe = axeCourantCourbe()
  if (!res || !axe || (descActif.value?.raisonRessourceIneligible(res) ?? null)) return false
  const coords = res.cellule?.coordinates ?? []
  if (!coords.some((c) => c.name === axe)) return false
  return coords.every((c) => c.name === axe || valeursChoisies(c.name).length > 0)
}

/** Courbe : une nouvelle série peut cocher plusieurs valeurs d'une même coordonnée. */
function estMultiCourbe(): boolean {
  return activeEncoding.value !== 'colour' && (panelActif.value === 'courbe') && cibleCourbe.value.kind === 'nouvelle'
}

/** Les valeurs choisies pour une coordonnée : simples hors Courbe, cochées pour la Courbe. */
function valeursChoisies(coordName: string): string[] {
  if (activeEncoding.value === 'colour' || !(panelActif.value === 'courbe')) {
    const valeur = draftCoords.value[coordName]
    return valeur ? [valeur] : []
  }
  return draftMultiCourbe.value[coordName] ?? []
}

/** Un bouton-valeur est-il pressé : appartenance en Courbe multi, égalité ailleurs. */
function estValeurChoisie(coordName: string, value: string): boolean {
  if (estMultiCourbe()) return valeursChoisies(coordName).includes(value)
  return draftCoords.value[coordName] === value
}

/**
 * Les Cellules des séries en cours : toutes les coordonnées déclarées SAUF
 * celle de l'axe, dans l'ordre déclaré. En Courbe multi, chaque combinaison
 * des valeurs cochées devient une Cellule — une seule valeur = une seule
 * Cellule, exactement le flux simple d'aujourd'hui.
 */
function cellulesSeriesEnCours(): FigureCell[] {
  const res = selectedResource.value
  const axe = axeCourantCourbe()
  if (!res || !axe || (descActif.value?.raisonRessourceIneligible(res) ?? null)) return []
  const coords = res.cellule?.coordinates ?? []
  if (!coords.some((c) => c.name === axe)) return []
  let combinaisons: Array<Record<string, string>> = [{}]
  for (const coord of coords) {
    if (coord.name === axe) continue
    const choisies = new Set(valeursChoisies(coord.name))
    const valeurs = coord.values.map((v) => v.value).filter((v) => choisies.has(v))
    if (!valeurs.length) return []
    combinaisons = combinaisons.flatMap((combo) => valeurs.map((v) => ({ ...combo, [coord.name]: v })))
  }
  return combinaisons.map((coordinates) => ({ resource: res.resource_id, coordinates }))
}

/**
 * Entre les séries choisies dans la toile (#1471) : une série par Cellule
 * cochée à la fin, ou remplacement de la Cellule d'une série existante.
 * L'axe est écrit dans la Figure à la première série.
 */
function commettreSerie(): boolean {
  const cells = cellulesSeriesEnCours()
  const axe = axeCourantCourbe()
  if (!cells.length || !axe) return false
  appliquerAuBrouillonActif((spec) => {
    const courbe = spec.courbe ?? courbeVide()
    let nextCourbe = courbe
    if (cibleCourbe.value.kind === 'cellule') {
      nextCourbe = definirCelluleSerie(courbe, cibleCourbe.value.serieId, cells[0]!)
    } else {
      for (const cell of cells) nextCourbe = ajouterSerie(nextCourbe, serieDe(cell), axe)
    }
    return definirPartieCourbe(spec, nextCourbe)
  })
  draftAxeCourbe.value = null
  cibleCourbe.value = { kind: 'nouvelle' }
  resetDetail()
  return true
}

/** Choisit la coordonnée libre qui porte l'axe de la Courbe (première série). */
function choisirAxeCourbe(nom: string): void {
  draftAxeCourbe.value = nom
  if (draftCoords.value[nom] !== undefined) {
    const next = { ...draftCoords.value }
    delete next[nom]
    draftCoords.value = next
  }
  if (draftMultiCourbe.value[nom] !== undefined) {
    const nextMulti = { ...draftMultiCourbe.value }
    delete nextMulti[nom]
    draftMultiCourbe.value = nextMulti
  }
}

/** Les coordonnées qui restent à choisir pour la série : tout sauf l'axe. */
function coordonneesSerie(coordNames: readonly string[]): string[] {
  return coordNames.filter((name) => name !== axeSaisie.value)
}

/** Une coordonnée non-axe offre-t-elle plusieurs valeurs à cocher (#1471) ? */
const aDesValeursMultiplesCourbe = computed(() => {
  if (activeEncoding.value === 'colour' || !(panelActif.value === 'courbe') || cibleCourbe.value.kind !== 'nouvelle') return false
  const res = selectedResource.value
  const axe = axeSaisie.value
  if (!res || !axe) return false
  return (res.cellule?.coordinates ?? []).some((coord) => coord.name !== axe && coord.values.length > 1)
})

function resetDetail(): void {
  selectedResourceId.value = null
  draftCoords.value = {}
  draftMultiCourbe.value = {}
  searchQuery.value = ''
  detailFilters.value = {}
  mobileStep.value = 'list'
}

function brouillonDepuisSpec(spec: CahierFigureSpec): CahierFigureSpec {
  const copie = JSON.parse(JSON.stringify(spec)) as CahierFigureSpec
  // Restaure les ids stables des parts Barres/Courbe (parité main / S2c).
  if (copie.bars) copie.bars = assurerIdsBarres(copie.bars)
  if (copie.courbe) copie.courbe = assurerIdsCourbe(copie.courbe)
  return copie
}

function initFromProps(): void {
  const s = props.spec
  const niveauInitial = props.level ?? 'commune'
  // Brouillons frais par marque (session de dialogue).
  brouillons.value = {
    point: brouillonVidePour(prereglagePoint, niveauInitial),
    bar: brouillonVidePour(prereglageBar, 'commune'),
    line: brouillonVidePour(prereglageLine, 'commune'),
  }

  // Mode variable (#1369 r18) : une seule Cellule, aucun type ni encodage montré.
  if (props.mode === 'variable') {
    const pPoint = props.prereglages.find((p) => p.mark === 'point') ?? prereglagePoint
    let draftPoint = brouillonVidePour(pPoint, props.level)
    if (props.initiale) draftPoint = definirEncodage(draftPoint, 'colour', props.initiale)
    brouillons.value = { ...brouillons.value, point: draftPoint }
    marqueActive.value = 'point'
    draftAxeCourbe.value = null
    cibleCourbe.value = { kind: 'nouvelle' }
    draftFiltre.value = filtreVideBrouillon()
    draftFiltreFigure.value = filtreVideBrouillon()
    brouillonsFiltreSegments.value = {}
    segmentsFiltreModifies.value = {}
    multiSelectionEditee.value = false
    porteeFiltre.value = 'figure'
    segmentsFiltreChoisis.value = []
    onglet.value = 'donnees'
    cibleBarre.value = { kind: 'nouvelle' }
    activeEncoding.value = 'colour'
    resetDetail()
    loadEncodingIntoDetail('colour')
    return
  }

  draftFiltreFigure.value = props.spec?.filtre
    ? copieFiltre(props.spec.filtre)
    : filtreVideBrouillon()
  draftFiltre.value = copieFiltre(draftFiltreFigure.value)
  brouillonsFiltreSegments.value = {}
  segmentsFiltreModifies.value = {}
  multiSelectionEditee.value = false
  // Portée par défaut : la figure entière, même si des segments portent un filtre (#1488).
  porteeFiltre.value = 'figure'
  segmentsFiltreChoisis.value = []
  onglet.value = props.targetEncoding === 'filtre' ? 'filtre' : 'donnees'
  cibleBarre.value = { kind: 'nouvelle' }
  if (s) {
    const mark = (s.mark === 'bar' || s.mark === 'line' || s.mark === 'point') ? s.mark : 'point'
    marqueActive.value = mark
    brouillons.value = { ...brouillons.value, [mark]: brouillonDepuisSpec(s) }
    draftAxeCourbe.value = null
    cibleCourbe.value = { kind: 'nouvelle' }
    if ((descActif.value?.aTerritoire ?? false)) {
      activeEncoding.value = null
    } else {
      const target = props.targetEncoding === 'filtre' ? null : props.targetEncoding
      const req = (props.prereglages.find((p) => p.id === (s.prereglage || FIGURE_PREREGLAGES[0]!.id)) ?? props.prereglages[0]!).encodings
      activeEncoding.value = target ?? (req[0] ?? 'x')
    }
  } else {
    const first = props.prereglages[0] ?? FIGURE_PREREGLAGES[0]!
    const mark = (first.mark === 'bar' || first.mark === 'line' || first.mark === 'point') ? first.mark : 'point'
    marqueActive.value = mark
    brouillons.value = { ...brouillons.value, [mark]: brouillonVidePour(first, (first.mark === 'bar' || first.mark === 'line') ? 'commune' : niveauInitial) }
    draftAxeCourbe.value = null
    cibleCourbe.value = { kind: 'nouvelle' }
    if (first.mark === 'bar' || first.mark === 'line') {
      activeEncoding.value = null
    } else {
      // insertion : type d'abord, puis premier encodage requis
      const cible = props.targetEncoding === 'filtre' ? null : props.targetEncoding
      activeEncoding.value = (cible ?? first.encodings[0] ?? 'x') as FigureEncoding
    }
  }
  resetDetail()
  // if editing, load the active encoding's current cell into detail
  if (s && !(descActif.value?.aTerritoire ?? false)) loadEncodingIntoDetail(activeEncoding.value)
  // Différé d'un tick : le watcher d'ouverture immédiat tourne avant les déclarations du bas du setup.
  void nextTick(() => {
    brouillonApercu.value = JSON.parse(JSON.stringify(specBrouillonActif())) as CahierFigureSpec
  })
}

watch(() => props.open, (open) => { if (open) initFromProps() }, { immediate: true })

function loadEncodingIntoDetail(enc: FigureEncoding | null): void {
  resetDetail()
  if (!enc) return
  const cell = encodagesActifs.value[enc]
  if (!cell || 'kind' in cell) return
  const res = props.discovery.find((r) => r.resource_id === cell.resource)
  if (!res || !niveauAutorise(res, niveauActif.value)) return
  selectedResourceId.value = res.resource_id
  draftCoords.value = { ...cell.coordinates }
}

/** Les attributs de référence offerts pour la Couleur au niveau courant (#1369 r17). */
/** Niveaux des cibles de couleur du brouillon actif (union, comme la loi de couleur). */
function niveauxCiblesCouleur(spec: CahierFigureSpec): FigureLevel[] {
  const niveauCahier = spec.rows.level
  if (spec.mark === 'point') return [niveauCahier]
  const niveaux = new Set<FigureLevel>()
  if (spec.mark === 'bar') {
    for (const sous of sousBarres(spec.bars ?? barresVides())) {
      for (const segment of sous.barre.segments) {
        const binding = segment.territory
        if (binding.kind === 'generator') { niveaux.add(binding.level); continue }
        // Même résolution que la composition (resoudreTerritoire/territoiresDeBinding), pas rows.level.
        for (const t of territoiresDeBinding(binding)) niveaux.add(t.type)
      }
    }
  } else if (spec.mark === 'line') {
    for (const serie of (spec.courbe?.series ?? [])) {
      const binding = serie.territory
      if (binding.kind === 'generator') { niveaux.add(binding.level); continue }
      for (const t of territoiresDeBinding(binding)) niveaux.add(t.type)
    }
  }
  return [...(niveaux.size ? niveaux : [niveauCahier])]
}

/**
 * Attributs de reference pour la Couleur.
 * - non porte par la reference/donnee : masque (comportement historique).
 * - porte mais sans objet pour les niveaux cibles du brouillon actif : visible,
 *   grise, avec raison (union des cibles, loi #1539).
 */
const referencesCouleur = computed(() => {
  const niveaux = niveauxCiblesCouleur(brouillonActif.value)
  return ATTRIBUTS_REFERENCE
    .filter((attribut) => attributPorteParReference(attribut, props.reference))
    .map((attribut) => {
      const disponible = attributDisponiblePourNiveaux(attribut, props.reference, niveaux)
      return {
        key: attribut.key,
        label: attribut.label,
        disponible,
        raison: disponible ? null : figureReferenceIndisponiblePourNiveauxText(attribut.niveaux),
      }
    })
})
const referenceChoisie = computed(() => {
  const cell = encodagesActifs.value.colour
  return cell && 'kind' in cell && cell.kind === 'reference' ? (cell as { attribute: string }).attribute : null
})
function choisirReference(attribute: string): void {
  appliquerAuBrouillonActif((spec) => definirEncodage(spec, 'colour', { kind: 'reference', attribute }))
  resetDetail()
}

function estCouleurSource(par: 'territoire' | 'cellule'): boolean {
  const cell = encodagesActifs.value.colour
  return Boolean(cell && 'kind' in cell && (cell as { kind: string }).kind === 'source' && (cell as { par?: string }).par === par)
}

function choisirCouleurSource(par: 'territoire' | 'cellule'): void {
  appliquerAuBrouillonActif((spec) => definirEncodage(spec, 'colour', { kind: 'source', par }))
  resetDetail()
}

/** Les choix en cours d'un encodage quitté sans être complets, retrouvés au retour (UI, pas un Brouillon de figure). */
const coordsEnCours = ref<Partial<Record<FigureEncoding, { resource: string; coords: Record<string, string> }>>>({})

function selectEncoding(enc: FigureEncoding): void {
  onglet.value = 'donnees'
  if (activeEncoding.value !== enc) {
    const res = selectedResource.value
    if (activeEncoding.value && res) {
      const coords = res.cellule?.coordinates ?? []
      const complete = coords.every((c) => !!draftCoords.value[c.name])
      // Aucun choix perdu : complets, ils entrent dans le brouillon ; sinon ils attendent.
      if (complete) applyCurrentToEncoding()
      else coordsEnCours.value = { ...coordsEnCours.value, [activeEncoding.value]: { resource: res.resource_id, coords: { ...draftCoords.value } } }
    }
    activeEncoding.value = enc
    loadEncodingIntoDetail(enc)
    const enCours = coordsEnCours.value[enc]
    if (enCours) {
      selectedResourceId.value = enCours.resource
      draftCoords.value = { ...enCours.coords }
      const reste = { ...coordsEnCours.value }
      delete reste[enc]
      coordsEnCours.value = reste
    }
  }
  mobileStep.value = 'list'
}

function nextRequiredEmpty(after: FigureEncoding | null): FigureEncoding | null {
  const req = requiredEncodings.value
  const start = after ? req.indexOf(after) + 1 : 0
  for (let i = start; i < req.length; i++) {
    const e = req[i]!
    if (!celluleValide(encodagesActifs.value[e])) return e
  }
  // from beginning
  for (let i = 0; i < start && i < req.length; i++) {
    const e = req[i]!
    if (!celluleValide(encodagesActifs.value[e])) return e
  }
  return null
}

/** L'ordre déclaré : les encodages requis du Préréglage, puis les optionnels. */
const ordreEncodages = computed<FigureEncoding[]>(() => {
  const requis = requiredEncodings.value
  return [...requis, ...FIGURE_ENCODINGS.filter((enc) => !requis.includes(enc))]
})

/**
 * Le prochain encodage après `after` dans l'ordre déclaré : le prochain requis
 * encore vide, sinon le prochain optionnel. Rien après le dernier.
 */
function nextEncoding(after: FigureEncoding | null): FigureEncoding | null {
  const ordre = ordreEncodages.value
  const debut = after ? ordre.indexOf(after) + 1 : 0
  const requis = requiredEncodings.value
  for (let i = debut; i < ordre.length; i++) {
    const enc = ordre[i]!
    if (requis.includes(enc) && !celluleValide(effectiveCell(enc))) return enc
  }
  for (let i = debut; i < ordre.length; i++) {
    const enc = ordre[i]!
    if (!requis.includes(enc)) return enc
  }
  return null
}

function celluleValide(cell: FigureColourSource | null | undefined, niveau: FigureLevel = niveauActif.value): boolean {
  if (!cell) return false
  // Choix par territoire / indicateur (#1539) : toujours valide.
  if ('kind' in cell && (cell as { kind: string }).kind === 'source') return true
  // Une référence vaut par son attribut du registre, au niveau courant (#1369 r17).
  if ('kind' in cell) {
    const attribut = attributReference((cell as { attribute?: string }).attribute ?? '')
    return Boolean(attribut && attribut.niveaux.includes(niveau))
  }
  const resource = props.discovery.find((r) => r.resource_id === cell.resource)
  if (!resource) return false
  if (!niveauAutorise(resource, niveau)) return false
  // must have all declared coordinates
  const coords = resource.cellule?.coordinates ?? []
  return coords.every((c) => typeof cell.coordinates[c.name] === 'string' && cell.coordinates[c.name] !== '')
}

/* ---------------------------------------------- indicateurs (navigation) */

const availableResources = computed(() =>
  props.discovery
    .filter((r) => r.cellule && niveauAutorise(r, niveauActif.value))
    .slice()
    .sort((a, b) => a.label.localeCompare(b.label, 'fr')))

interface ResourceHit {
  resource: FigureDiscoveryResource
  /** Valeur de détail qui a matché la recherche, pour l'afficher sous le nom. */
  matchedDetail: string | null
  /** Coordonnée/valeur à présélectionner quand on vient d'une recherche. */
  preselect: { coordinate: string; value: string } | null
}

const filteredGroups = computed(() => {
  const query = searchQuery.value
  const groups: Array<{ id: string; label: string; items: ResourceHit[] }> = []
  const byTheme = new Map<string, ResourceHit[]>()

  for (const r of availableResources.value) {
    const nameHay = `${r.label} ${r.resource_id.replace(/_/g, ' ')}`
    const nameMatch = !query.trim() || matchesText(query, nameHay)
    let matchedDetail: string | null = null
    let preselect: { coordinate: string; value: string } | null = null
    if (!nameMatch && query.trim()) {
      // search on detail values
      outer: for (const coord of r.cellule?.coordinates ?? []) {
        for (const v of coord.values) {
          const vHay = `${v.label ?? ''} ${v.value}`
          if (matchesText(query, vHay)) {
            matchedDetail = `${celluleCoordinateName(r, coord.name) || ''}${celluleCoordinateName(r, coord.name) ? ' : ' : ''}${celluleCoordinateLabel(r, coord.name, v.value)}`
            preselect = { coordinate: coord.name, value: v.value }
            break outer
          }
        }
      }
      if (!matchedDetail) continue
    }
    const themeId = r.theme_id && (THEMES_CANONIQUES as readonly string[]).includes(r.theme_id) ? r.theme_id : '__autres__'
    const arr = byTheme.get(themeId) ?? []
    arr.push({ resource: r, matchedDetail, preselect })
    byTheme.set(themeId, arr)
  }

  for (const theme of THEMES_CANONIQUES) {
    const items = byTheme.get(theme)
    if (items?.length) groups.push({ id: theme, label: NOMS_THEMES[theme], items })
  }
  const autres = byTheme.get('__autres__')
  if (autres?.length) groups.push({ id: '__autres__', label: FIGURE_THEME_AUTRES_LABEL, items: autres })
  if (!(descActif.value?.aTerritoire ?? false)) return groups
  // Barres et Courbes : les Cellules utilisables (même unité que la première
  // barre/série, ou toutes quand la Figure est vide, et pour la Courbe le même
  // axe verrouillé) d'abord, dans leur ordre de parcours habituel ; les
  // grisées suivent dessous, avec leur raison. La recherche trie de la même façon.
  const utilisables: typeof groups = []
  const grisees: typeof groups = []
  for (const group of groups) {
    const ok = group.items.filter((hit) => !raisonIndisponible(hit))
    const non = group.items.filter((hit) => raisonIndisponible(hit))
    if (ok.length) utilisables.push({ ...group, items: ok })
    if (non.length) grisees.push({ ...group, id: `${group.id}__grisees`, items: non })
  }
  return [...utilisables, ...grisees]
})

function chooseResource(hit: ResourceHit): void {
  const r = hit.resource
  if (activeEncoding.value !== 'colour' && descActif.value?.raisonRessourceIneligible(r)) return
  selectedResourceId.value = r.resource_id
  // Courbe : l'axe candidat d'une ressource précédente ne suit pas si celle-ci
  // ne le déclare pas — l'auteur désigne celui de la nouvelle ressource.
  if ((panelActif.value === 'courbe') && draftAxeCourbe.value
    && !(r.cellule?.coordinates ?? []).some((coord) => coord.name === draftAxeCourbe.value)) {
    draftAxeCourbe.value = null
  }
  const coords: Record<string, string> = {}
  for (const coord of r.cellule?.coordinates ?? []) {
    const fromSearch = hit.preselect && hit.preselect.coordinate === coord.name ? hit.preselect.value : null
    const fromDefault = r.cellule?.default_point?.[coord.name]
    // Sans défaut déclaré (ex. AEDAR, `default_point: null`), rien n'est
    // présélectionné : l'auteur choisit chaque coordonnée (#1369).
    const chosen = fromSearch ?? fromDefault ?? null
    if (chosen) coords[coord.name] = chosen
  }
  draftCoords.value = coords
  detailFilters.value = {}
  // Indicators with details: stay and show details (declared defaults preselected).
  // Indicators without details: apply and move on at once.
  const hasDetails = (r.cellule?.coordinates ?? []).length > 0
  if (activeEncoding.value !== 'colour') {
    if ((panelActif.value === 'barres')) {
      if (!hasDetails) commettreSegment()
      else if (isPhone()) mobileStep.value = 'details'
      return
    }
    if ((panelActif.value === 'courbe')) {
      // Courbe : les coordonnées AUTRES que l'axe sont les détails à choisir ;
      // l'axe verrouillé n'est jamais une valeur par série.
      const aChoisir = coordonneesSerie(r.cellule?.coordinates.map((c) => c.name) ?? [])
      // Un défaut déclaré démarre coché une fois ; l'auteur peut en cocher d'autres.
      const multi: Record<string, string[]> = {}
      for (const coord of r.cellule?.coordinates ?? []) {
        if ((axeCourbe.value ?? draftAxeCourbe.value) === coord.name) continue
        const choisi = coords[coord.name]
        multi[coord.name] = choisi ? [choisi] : []
      }
      draftMultiCourbe.value = multi
      if (!aChoisir.length) commettreSerie()
      else if (isPhone() && aChoisir.length) mobileStep.value = 'details'
      return
    }
  }
  const enc = activeEncoding.value
  if (enc && !hasDetails) {
    appliquerAuBrouillonActif((spec) => definirEncodage(spec, enc, { resource: r.resource_id, coordinates: { ...coords } }))
    const next = nextRequiredEmpty(enc)
    if (next) { selectEncoding(next); return }
  }
  if (isPhone()) mobileStep.value = 'details'
}

const selectedResource = computed(() =>
  selectedResourceId.value ? props.discovery.find((r) => r.resource_id === selectedResourceId.value) ?? null : null)

const selectedLabel = computed(() => {
  if (!selectedResource.value) return null
  return celluleLabel(selectedResource.value, {
    resource: selectedResource.value.resource_id,
    coordinates: draftCoords.value,
  })
})

const nextAfterActive = computed(() => nextEncoding(activeEncoding.value))
const primaryActionLabel = computed(() => {
  if (props.mode === 'variable') return FIGURE_VALIDER_LABEL
  if (activeEncoding.value !== 'colour') {
    if ((panelActif.value === 'barres')) {
      if (!selectedResource.value || !coordonneesCompletes()) return FIGURE_VALIDER_LABEL
      return cibleBarre.value.kind === 'nouvelle'
        ? FIGURE_AJOUTER_LABEL
        : cibleBarre.value.kind === 'groupe' ? FIGURE_BARRES_AJOUTER_DANS_GROUPE_LABEL : FIGURE_BARRES_EMPILER_LABEL
    }
    if ((panelActif.value === 'courbe')) {
      if (!selectedResource.value || !coordonneesSerieCompletes()) return FIGURE_VALIDER_LABEL
      return cibleCourbe.value.kind === 'nouvelle'
        ? figureCourbeAjouterSeriesLabel(cellulesSeriesEnCours().length)
        : FIGURE_COURBE_REMPLACER_LABEL
    }
  }
  if (!activeEncoding.value) return FIGURE_VALIDER_LABEL
  const res = selectedResource.value
  if (!res) return FIGURE_VALIDER_LABEL
  const complete = (res.cellule?.coordinates ?? []).every((c) => !!draftCoords.value[c.name])
  if (!complete) return FIGURE_VALIDER_LABEL
  const next = nextAfterActive.value
  if (next) return `${FIGURE_SUIVANT_LABEL} : ${FIGURE_ENCODING_COURT_LABELS[next]}`
  return FIGURE_VALIDER_LABEL
})

function detailValues(coordName: string) {
  const res = selectedResource.value
  const coord = res?.cellule?.coordinates.find((c) => c.name === coordName)
  if (!coord) return []
  const q = detailFilters.value[coordName] ?? ''
  if (!q.trim()) return coord.values
  return coord.values.filter((v) => matchesText(q, `${v.label ?? ''} ${v.value}`))
}

function setCoord(name: string, value: string): void {
  if (activeEncoding.value !== 'colour' && (panelActif.value === 'courbe')) {
    if (cibleCourbe.value.kind === 'cellule') {
      // Remplacement d'une série : un seul choix, comme aujourd'hui.
      draftCoords.value = { ...draftCoords.value, [name]: value }
      draftMultiCourbe.value = { ...draftMultiCourbe.value, [name]: [value] }
      return
    }
    // Nouvelle série : cocher/décocher, dans l'ordre DÉCLARÉ des valeurs.
    const res = selectedResource.value
    const declarees = res?.cellule?.coordinates.find((c) => c.name === name)?.values.map((v) => v.value) ?? []
    const choisies = new Set(valeursChoisies(name))
    if (choisies.has(value)) choisies.delete(value)
    else choisies.add(value)
    const ordonnees = declarees.filter((v) => choisies.has(v))
    const nextCoords = { ...draftCoords.value }
    if (ordonnees.length) nextCoords[name] = ordonnees[0]!
    else delete nextCoords[name]
    draftCoords.value = nextCoords
    draftMultiCourbe.value = { ...draftMultiCourbe.value, [name]: ordonnees }
    return
  }
  draftCoords.value = { ...draftCoords.value, [name]: value }
}

function sourceCouleurDefaut(_mark: CahierFigureSpec['mark']): Extract<FigureColourSource, { kind: 'source' }> {
  // Défaut historique (#1539) : par indicateur pour Barres comme pour Courbe.
  return { kind: 'source', par: 'cellule' }
}

function estSourceCouleurDefaut(mark: CahierFigureSpec['mark'], colour: FigureColourSource | undefined): boolean {
  if (mark !== 'bar' && mark !== 'line') return false
  if (!colour || !('kind' in colour)) return false
  const c = colour as { kind: string; par?: string }
  if (c.kind !== 'source') return false
  return c.par === sourceCouleurDefaut(mark).par
}

const couleurEstDefautMarque = computed(() => estSourceCouleurDefaut(marqueActive.value, encodagesActifs.value.colour))

function clearEncoding(enc: FigureEncoding): void {
  const mark = marqueActive.value
  if (enc === 'colour' && (mark === 'bar' || mark === 'line')) {
    appliquerAuBrouillonActif((spec) => definirEncodage(spec, 'colour', sourceCouleurDefaut(mark)))
  } else {
    appliquerAuBrouillonActif((spec) => retirerEncodageSpec(spec, enc))
  }
  if (activeEncoding.value === enc) {
    resetDetail()
  }
}

/** L'action « − Retirer » d'une variable dans la bande des encodages. */
function retirerEncodage(enc: FigureEncoding): void {
  clearEncoding(enc)
  if (activeEncoding.value === enc) {
    const next = nextRequiredEmpty(enc)
    if (next) selectEncoding(next)
  }
}

/* ---------------------------------------------- appliquer / valider */

function applyCurrentToEncoding(): boolean {
  const enc = activeEncoding.value
  if (!enc) return false
  const res = selectedResource.value
  if (!res) return false
  // all coordinates must be selected
  const coords = res.cellule?.coordinates ?? []
  for (const c of coords) {
    if (!draftCoords.value[c.name]) return false
  }
  appliquerAuBrouillonActif((spec) => definirEncodage(spec, enc, { resource: res.resource_id, coordinates: { ...draftCoords.value } }))
  return true
}

function confirmEncoding(): void {
  if (activeEncoding.value !== 'colour') {
    if ((panelActif.value === 'barres')) { commettreSegment(); return }
    if ((panelActif.value === 'courbe')) { commettreSerie(); return }
  }
  if (!applyCurrentToEncoding()) return
  const next = nextEncoding(activeEncoding.value)
  if (next) {
    selectEncoding(next)
  } else {
    validate()
  }
}

function effectiveCell(enc: FigureEncoding): FigureColourSource | null | undefined {
  const cell = encodagesActifs.value[enc]
  if (cell && celluleValide(cell)) return cell
  // pending selection on the active encoding counts as filled when complete
  if (enc === activeEncoding.value && selectedResource.value) {
    const res = selectedResource.value
    const coords = res.cellule?.coordinates ?? []
    if (coords.every((c) => !!draftCoords.value[c.name])) {
      return { resource: res.resource_id, coordinates: { ...draftCoords.value } }
    }
  }
  return cell
}

const missingRequired = computed<FigureEncoding[]>(() =>
  requiredEncodings.value.filter((e) => !celluleValide(effectiveCell(e))))

/** Sélection en attente complète : compte comme contenu (Barres/Courbe, même règle). */
function selectionPendanteComplete(): boolean {
  if (activeEncoding.value === 'colour') return false
  if ((panelActif.value === 'barres')) return Boolean(selectedResource.value) && coordonneesCompletes()
  if ((panelActif.value === 'courbe')) return Boolean(selectedResource.value) && coordonneesSerieCompletes()
  return false
}

/** Couleur : une ressource est choisie mais ses coordonnées ne sont pas toutes fixées. */
const selectionCouleurIncomplet = computed(() => {
  if (activeEncoding.value !== 'colour' || !selectedResource.value) return false
  return !(selectedResource.value.cellule?.coordinates ?? []).every((c) => !!draftCoords.value[c.name])
})

const canValidate = computed(() => {
  const expressionDansLaBorne = (draftFiltre.value.expression?.length ?? 0) <= FIGURE_FILTRE_EXPRESSION_MAX_LENGTH
  if (erreurFiltreBrouillon.value || !expressionDansLaBorne) return false
  if (selectionCouleurIncomplet.value) return false
  if (props.mode === 'variable') return celluleValide(effectiveCell('colour'))
  if ((panelActif.value === 'barres')) {
    return (descripteurMarqueOptionnel(marqueActive.value)?.estComplet(brouillonActif.value, { requis: [], estValide: (c) => celluleValide(c) }) ?? false)
      || selectionPendanteComplete()
  }
  if ((panelActif.value === 'courbe')) {
    return (descripteurMarqueOptionnel(marqueActive.value)?.estComplet(brouillonActif.value, { requis: [], estValide: (c) => celluleValide(c) }) ?? false)
      || selectionPendanteComplete()
  }
  const desc = descripteurMarqueOptionnel(marqueActive.value)
  return desc?.estComplet(specBrouillonActif(), { requis: requiredEncodings.value, estValide: (c) => celluleValide(c) }) ?? false
})

const validationReason = computed(() => {
  if (props.mode === 'variable') {
    if (selectionCouleurIncomplet.value) return FIGURE_COULEUR_COORDONNEES_INCOMPLETES_LABEL
    return canValidate.value ? null : FIGURE_REPERE_CHOISIR_VARIABLE_LABEL
  }
  if (selectionCouleurIncomplet.value) return FIGURE_COULEUR_COORDONNEES_INCOMPLETES_LABEL
  const draft = specBrouillonActif()
  const desc = descripteurMarqueOptionnel(marqueActive.value)
  const raisonVide = desc?.raisonVide(draft) ?? null
  if (raisonVide) {
    if (!selectionPendanteComplete()) return raisonVide
  }
  if ((descActif.value?.aTerritoire ?? false)) return erreurFiltreBrouillon.value?.message ?? null
  const m = missingRequired.value[0]
  if (m) return figureManqueLabel(m)
  return erreurFiltreBrouillon.value?.message ?? null
})

function validate(): void {
  // Mode variable (#1369 r18) : la sélection en cours s'applique, puis la
  // Cellule choisie seule est rendue - jamais une Figure.
  if (props.mode === 'variable') {
    if (selectionCouleurIncomplet.value) return
    if (activeEncoding.value && selectedResource.value) {
      const res = selectedResource.value
      const coords = res.cellule?.coordinates ?? []
      if (coords.every((c) => !!draftCoords.value[c.name])) {
        appliquerAuBrouillonActif((spec) => definirEncodage(spec, 'colour', { resource: res.resource_id, coordinates: { ...draftCoords.value } }))
      }
    }
    const cell = brouillons.value.point.encodings.colour
    if (!cell || 'kind' in cell || !celluleValide(cell)) return
    emit('choisirVariable', cell)
    return
  }
  // Le buffer de filtre est de l'UI : commit unique dans le brouillon au moment de Valider.
  if (erreurExpressionFiltre()) return
  if (selectionCouleurIncomplet.value) return
  if (activeEncoding.value !== 'colour' && (panelActif.value === 'barres')) {
    if (selectedResource.value && coordonneesCompletes()) commettreSegment()
  } else if (activeEncoding.value !== 'colour' && (panelActif.value === 'courbe')) {
    if (selectedResource.value && coordonneesSerieCompletes()) commettreSerie()
  } else if (activeEncoding.value && selectedResource.value) {
    const res = selectedResource.value
    const coords = res.cellule?.coordinates ?? []
    const complete = coords.every((c) => !!draftCoords.value[c.name])
    if (complete) {
      appliquerAuBrouillonActif((spec) => definirEncodage(spec, activeEncoding.value!, { resource: res.resource_id, coordinates: { ...draftCoords.value } }))
    }
  }
  commettreBufferFiltreDansBrouillon()
  const draft = brouillons.value[marqueActive.value]
  const desc = descripteurMarqueOptionnel(marqueActive.value)
  const requis = (panelActif.value === 'nuage') ? requiredEncodings.value : []
  if (!desc?.estComplet(draft, { requis, estValide: (c) => celluleValide(c) })) return
  emit('save', draft)
}

function onCancel(): void { emit('cancel') }

function onPrereglageChange(id: string): void {
  const next = props.prereglages.find((p) => p.id === id) ?? props.prereglages[0]!
  const markAvant = marqueActive.value
  const markApres = (next.mark === 'bar' || next.mark === 'line' || next.mark === 'point') ? next.mark : 'point'

  if (markApres !== markAvant) {
    // Quitter la portée segments AVANT de toucher aux brouillons de filtre :
    // surPorteeFigure() range draftFiltre (brouillon du segment) à sa place.
    if (markAvant === 'bar' && porteeFiltre.value === 'segments') {
      surPorteeFigure()
    }
    // Changement de marque (ADR-0058 décision 8) : report via opération nommée.
    const filtreCourant = filtreFigureBrouillon()
    const source = brouillons.value[markAvant]
    const cibleBase = brouillons.value[markApres]
    const cible = reporterVersMarque(cibleBase, source)
    brouillons.value = { ...brouillons.value, [markApres]: cible }
    marqueActive.value = markApres
    draftFiltre.value = copieFiltre(filtreCourant)
    draftFiltreFigure.value = copieFiltre(filtreCourant)

    // UI (hors brouillon) : resets propres au type.
    if (markApres === 'bar' || markApres === 'line') {
      if (markApres === 'bar' && markAvant !== 'bar') {
        porteeFiltre.value = 'figure'
        segmentsFiltreChoisis.value = []
        multiSelectionEditee.value = false
      }
      activeEncoding.value = null
      if (markApres === 'bar') cibleBarre.value = { kind: 'nouvelle' }
      else {
        cibleCourbe.value = { kind: 'nouvelle' }
        draftAxeCourbe.value = null
      }
      resetDetail()
      return
    }

    // Retour vers Nuage.
    if (onglet.value === 'territoire') onglet.value = 'donnees'
    const kept = brouillons.value.point.encodings
    const firstEmpty = next.encodings.find((e) => !celluleValide(kept[e])) ?? next.encodings[0] ?? null
    activeEncoding.value = firstEmpty
    loadEncodingIntoDetail(activeEncoding.value)
    return
  }

  // Même marque : change le préréglage sur le brouillon actif (opération nommée).
  appliquerAuBrouillonActif((spec) => {
    let nextSpec = changerPrereglage(spec, next)
    if (next.mark === 'point') {
      for (const enc of FIGURE_ENCODINGS) {
        const cell = nextSpec.encodings[enc]
        if (!cell) continue
        if (!celluleValide(cell)) nextSpec = retirerEncodageSpec(nextSpec, enc)
      }
    }
    return nextSpec
  })
  if (next.mark === 'point') {
    const kept = brouillons.value.point.encodings
    const firstEmpty = next.encodings.find((e) => !celluleValide(kept[e])) ?? next.encodings[0] ?? null
    activeEncoding.value = firstEmpty
    loadEncodingIntoDetail(activeEncoding.value)
  }
}

function encodingStateLabel(enc: FigureEncoding): string {
  const cell = encodagesActifs.value[enc]
  if (!cell) return FIGURE_CHOISIR_LABEL
  if ('kind' in cell && (cell as { kind: string }).kind === 'reference') return attributReference((cell as { attribute: string }).attribute)?.label ?? FIGURE_CHOISIR_LABEL
  if ('kind' in cell && (cell as { kind: string }).kind === 'source') {
    const par = (cell as { kind: 'source'; par: string }).par
    return par === 'territoire' ? FIGURE_COULEUR_PAR_TERRITOIRE_LABEL : FIGURE_COULEUR_PAR_INDICATEUR_LABEL
  }
  if ('kind' in cell) return FIGURE_CHOISIR_LABEL
  const res = props.discovery.find((r) => r.resource_id === cell.resource)
  if (!res) return FIGURE_CHOISIR_LABEL
  const lbl = celluleLabel(res, cell)
  return lbl.resourceLabel || lbl.coordinateLabels.join(' · ') || FIGURE_CHOISIR_LABEL
}

function startInsert(): void {
  // move from type selection to first encoding
  const first = requiredEncodings.value[0] ?? 'x'
  selectEncoding(first)
}

const isInsertStart = computed(() => !props.spec && activeEncoding.value === null && !(descActif.value?.aTerritoire ?? false))

function onLevelChange(next: FigureLevel): void {
  appliquerAuBrouillonActif((spec) => {
    let s = definirNiveau(spec, next)
    // Retire les encodages qui ne sont plus valides au nouveau niveau.
    for (const enc of FIGURE_ENCODINGS) {
      const cell = s.encodings[enc]
      if (cell && !celluleValide(cell, next)) s = retirerEncodageSpec(s, enc)
    }
    return s
  })
  if (activeEncoding.value) loadEncodingIntoDetail(activeEncoding.value)
}
</script>

<template>
  <div v-if="open" class="choix-donnees" role="dialog" aria-modal="true" :aria-label="FIGURE_SECTION_DONNEES_LABEL">
    <PanneauNuage ref="panneauNuageRef" />
    <PanneauBarres ref="panneauBarresRef" />
    <PanneauCourbe ref="panneauCourbeRef" />
    <div class="choix-donnees__entete">
      <div v-if="mode !== 'variable'" class="choix-donnees__type">
        <span class="choix-donnees__label">{{ FIGURE_TYPE_LABEL }}</span>
        <div class="choix-donnees__types">
          <button
            v-for="p in props.prereglages"
            :key="p.id"
            type="button"
            class="choix-donnees__type-btn"
            :aria-pressed="p.id === brouillonActif.prereglage"
            @click="onPrereglageChange(p.id)"
          >{{ p.label }}</button>
        </div>
      </div>

      <OngletsDonnees
        v-if="panelActif === 'nuage' && mode !== 'variable'"
        :onglets="ongletsNuage"
        :aria-label="FIGURE_SECTION_DONNEES_LABEL"
        @select="surOngletNuage"
        @retirer="(id: string) => retirerEncodage(id as FigureEncoding)"
      />

      <OngletsDonnees
        v-if="panelActif === 'barres' && mode !== 'variable'"
        :onglets="ongletsBarres"
        @select="surOngletToile"
        @retirer="(id: string) => retirerEncodage(id as FigureEncoding)"
      />

      <OngletsDonnees
        v-if="panelActif === 'courbe' && mode !== 'variable'"
        :onglets="ongletsCourbe"
        @select="surOngletToile"
        @retirer="(id: string) => retirerEncodage(id as FigureEncoding)"
      />

      <label v-if="panelActif === 'nuage' && mode !== 'variable'" class="choix-donnees__niveau">
        <span>{{ FIGURE_NIVEAU_LABEL }}</span>
        <select :value="niveauActif" @change="onLevelChange(($event.target as HTMLSelectElement).value as FigureLevel)">
          <option v-for="n in FIGURE_LEVELS" :key="n" :value="n">{{ NOMS_TYPES[n] }}</option>
        </select>
      </label>
    </div>

    <p v-if="props.loading" class="choix-donnees__etat" role="status">{{ FIGURE_CHARGEMENT_COURT_TEXT }}</p>
    <div v-else-if="props.error" class="choix-donnees__etat" role="alert">
      <p>{{ props.error }}</p>
      <button type="button" class="choix-donnees__retry" @click="emit('retry')">{{ FIGURE_RETENTER_LABEL }}</button>
    </div>

    <div v-else class="choix-donnees__corps">
      <template v-if="onglet === 'filtre' && mode === 'figure'">
      <section v-if="panelActif === 'barres'" class="choix-donnees__portee" :aria-label="FIGURE_FILTRE_PORTEE_LABEL">
        <div class="choix-donnees__portee-entete">
          <span class="choix-donnees__label">{{ FIGURE_FILTRE_PORTEE_LABEL }}</span>
          <button
            type="button"
            class="choix-donnees__portee-toggle"
            data-portee-figure
            :aria-pressed="porteeFiltre === 'figure'"
            @click="surPorteeFigure"
          >{{ FIGURE_FILTRE_PORTEE_FIGURE_LABEL }}</button>
        </div>
        <div class="choix-donnees__portee-canvas" data-canvas-portee contenteditable="false">
          <CahierBarChart
            v-if="modeleBrouillon?.bars"
            :bars="modeleBrouillon.bars"
            height="normal"
            :height-px="150"
            mode="lecteur"
            interactive
            selection-seule
            selection-segments
            toile
            :loading="valeursChargement"
            :selected-segments="segmentsFiltreChoisis"
            @select-segment="basculerSegmentModeleFiltre"
          />
        </div>
        <p class="choix-donnees__portee-aide">{{ FIGURE_FILTRE_PORTEE_AIDE_TEXT }}</p>
      </section>
      <FiltreEditor
        class="choix-donnees__filtre"
        :model-value="draftFiltre"
        @update:model-value="surDraftFiltre"
        :niveau-lignes="niveauActif"
        :niveau-segment="niveauSegmentBarres"
        :territoires-segments="territoiresSegments"
        :mode="panelActif"
        :discovery="props.discovery"
        :reference="props.reference"
        :cohorts="draftCohorts"
        :chargement="valeursChargement"
        :apercu="apercuFiltreBrouillon"
        :territoire="props.territoire"
      />
      </template>
      <template v-else-if="onglet === 'territoire' && mode === 'figure' && (descActif?.aTerritoire ?? false)">
        <OngletTerritoire
          class="choix-donnees__territoire"
          :mode="panelActif === 'barres' ? 'barres' : 'courbe'"
          :bars="barsActives"
          :courbe="courbeActive"
          :modele-barres="modeleBrouillon?.bars ?? null"
          :modele-courbe="modeleBrouillon?.courbe ?? null"
          :reference="props.reference"
          :cahier="props.territoire"
          :discovery="props.discovery"
          :cohorts="draftCohorts"
          :filtre-figure="filtreFigureTerritoire"
          :filtres-segments="filtresSegmentsTerritoire"
          :filtre-courant="draftFiltre"
          :filtre-resume="resumeFiltrePortee"
          :contexte-filtre="contexteFiltreTerritoire"
          :loading="valeursChargement"
          @update:bars="surBars($event)"
          @update:courbe="surCourbe($event)"
          @maj-filtre="surDraftFiltre"
          @maj-portee-filtre="surSelectionTerritoireFiltre"
        />
      </template>
      <div v-else-if="isInsertStart" class="choix-donnees__debut">
        <p class="choix-donnees__debut-texte">{{ prereglage.description }}</p>
        <button type="button" class="choix-donnees__btn choix-donnees__btn--principal" @click="startInsert">{{ FIGURE_CHOISIR_LABEL }}</button>
      </div>

      <template v-else>
        <BarresCanvas
          v-if="panelActif === 'barres' && activeEncoding !== 'colour'"
          class="choix-donnees__barres"
          :spec="barsActives"
          :modele="modeleBrouillon?.bars ?? null"
          :reference="props.reference"
          :cahier="props.territoire"
          :discovery="props.discovery"
          :unite="uniteBarres"
          :loading="valeursChargement"
          :cible="cibleBarre"
          @update:spec="surBars($event)"
          @ajouter="cibleBarre = { kind: 'nouvelle' }"
          @empiler="(barId: string) => (cibleBarre = { kind: 'segment', barId })"
          @ajouter-dans-groupe="(groupeId: string) => (cibleBarre = { kind: 'groupe', groupeId })"
        />
        <CourbeCanvas
          v-if="panelActif === 'courbe' && activeEncoding !== 'colour'"
          class="choix-donnees__barres"
          :spec="courbeActive"
          :modele="modeleBrouillon?.courbe ?? null"
          :reference="props.reference"
          :cahier="props.territoire"
          :unite="uniteCourbe"
          :axe-libelle="axeLibelle"
          :loading="valeursChargement"
          :cible="cibleCourbe"
          @update:spec="surCourbe($event)"
          @ajouter="cibleCourbe = { kind: 'nouvelle' }"
          @changer-cellule="(serieId: string) => (cibleCourbe = { kind: 'cellule', serieId })"
        />
        <div class="choix-donnees__gauche" :class="{ 'choix-donnees__pane--hidden-mobile': mobileStep === 'details' }">
          <div v-if="mode !== 'variable' && activeEncoding === 'colour' && (marqueActive === 'bar' || marqueActive === 'line')" class="choix-donnees__references" data-couleur-source-choix>
            <button
              type="button"
              class="choix-donnees__item"
              data-couleur-source="territoire"
              :aria-pressed="estCouleurSource('territoire')"
              @click="choisirCouleurSource('territoire')"
            >
              <span class="choix-donnees__item-label">{{ FIGURE_COULEUR_PAR_TERRITOIRE_LABEL }}</span>
            </button>
            <button
              type="button"
              class="choix-donnees__item"
              data-couleur-source="cellule"
              :aria-pressed="estCouleurSource('cellule')"
              @click="choisirCouleurSource('cellule')"
            >
              <span class="choix-donnees__item-label">{{ FIGURE_COULEUR_PAR_INDICATEUR_LABEL }}</span>
            </button>
          </div>
          <div v-if="mode !== 'variable' && activeEncoding === 'colour' && props.reference.length > 0 && referencesCouleur.length" class="choix-donnees__references">
            <span class="choix-donnees__label">{{ FIGURE_REFERENCES_LABEL }}</span>
            <button
              v-for="ref in referencesCouleur"
              :key="ref.key"
              type="button"
              class="choix-donnees__item"
              :class="{ 'choix-donnees__item--grise': !ref.disponible }"
              :data-reference-attribute="ref.key"
              :aria-pressed="referenceChoisie === ref.key"
              :disabled="!ref.disponible"
              :title="ref.raison ?? undefined"
              @click="ref.disponible && choisirReference(ref.key)"
            >
              <span class="choix-donnees__item-label">{{ ref.label }}</span>
              <span v-if="ref.raison" class="choix-donnees__item-raison">{{ ref.raison }}</span>
            </button>
          </div>
          <label class="choix-donnees__recherche">
            <span class="choix-donnees__label">{{ FIGURE_RECHERCHER_INDICATEUR_LABEL }}</span>
            <input
              v-model="searchQuery"
              class="choix-donnees__champ"
              type="search"
              autocomplete="off"
              :placeholder="FIGURE_RECHERCHER_INDICATEUR_LABEL"
            />
          </label>

          <div class="choix-donnees__liste" :aria-label="FIGURE_INDICATEURS_LABEL">
            <button
              v-if="activeEncoding && !isRequired(activeEncoding) && encodagesActifs[activeEncoding] && !(activeEncoding === 'colour' && couleurEstDefautMarque)"
              type="button"
              class="choix-donnees__item choix-donnees__item--aucune"
              @click="retirerEncodage(activeEncoding!)"
            >
              <span class="choix-donnees__item-label">{{ FIGURE_RETIRER_VARIABLE_LABEL }}</span>
            </button>
            <div v-for="group in filteredGroups" :key="group.id" class="choix-donnees__groupe">
              <p class="choix-donnees__theme">{{ group.label }}</p>
              <ul class="choix-donnees__items">
                <li v-for="hit in group.items" :key="hit.resource.resource_id">
                  <button
                    type="button"
                    class="choix-donnees__item"
                    :class="{ 'choix-donnees__item--grise': Boolean(raisonIndisponible(hit)) }"
                    :aria-pressed="selectedResourceId === hit.resource.resource_id"
                    :disabled="Boolean(raisonIndisponible(hit))"
                    :title="raisonIndisponible(hit) ?? undefined"
                    @click="chooseResource(hit)"
                  >
                    <span class="choix-donnees__item-label">{{ (() => { const lbl = celluleLabel(hit.resource, { resource: hit.resource.resource_id, coordinates: hit.resource.cellule?.default_point ?? {} }); return lbl.resourceLabel || lbl.coordinateLabels.join(' · '); })() }}</span>
                    <span v-if="hit.matchedDetail" class="choix-donnees__item-detail">{{ hit.matchedDetail }}</span>
                    <span v-if="raisonIndisponible(hit)" class="choix-donnees__item-raison">{{ raisonIndisponible(hit) }}</span>
                  </button>
                </li>
              </ul>
            </div>
            <p v-if="!filteredGroups.length" class="choix-donnees__vide">{{ FIGURE_AUCUN_INDICATEUR_TEXT }}</p>
          </div>
        </div>

        <div class="choix-donnees__droite" :class="{ 'choix-donnees__pane--hidden-mobile': mobileStep === 'list' }">
          <button v-if="isPhone()" type="button" class="choix-donnees__back" @click="mobileStep = 'list'">← {{ FIGURE_INDICATEUR_LABEL }}</button>
          <template v-if="selectedResource">
            <div class="choix-donnees__resultat">
              <p class="choix-donnees__label">{{ FIGURE_RESULTAT_LABEL }}</p>
              <p class="choix-donnees__resultat-nom">{{ selectedLabel?.resourceLabel || selectedLabel?.coordinateLabels.join(' · ') }}</p>
              <p v-if="selectedLabel?.resourceLabel && selectedLabel?.coordinateLabels.length" class="choix-donnees__resultat-coords">{{ selectedLabel?.coordinateLabels.join(' · ') }}</p>
              <p class="choix-donnees__resultat-unite">{{ selectedLabel?.unit ?? FIGURE_SANS_UNITE_TEXT }}</p>
            </div>

            <div class="choix-donnees__details">
              <p class="choix-donnees__label">{{ FIGURE_DETAILS_LABEL }}</p>
              <p v-if="activeEncoding !== 'colour' && panelActif === 'courbe' && !axeCourbe" class="choix-donnees__axe-aide" data-aide-axe>{{ FIGURE_COURBE_AXE_AIDE_TEXT }}</p>
              <p v-if="aDesValeursMultiplesCourbe" class="choix-donnees__axe-aide" data-aide-multi>{{ FIGURE_COURBE_MULTI_VALEURS_AIDE_TEXT }}</p>
              <div v-for="coord in (selectedResource.cellule?.coordinates ?? [])" :key="coord.name" class="choix-donnees__detail">
                <label v-if="!(activeEncoding !== 'colour' && panelActif === 'courbe' && coord.name === axeSaisie)" class="choix-donnees__detail-label" :for="`detail-filter-${coord.name}`">{{ celluleCoordinateName(selectedResource, coord.name) || FIGURE_DETAILS_LABEL }}</label>
                <span v-else class="choix-donnees__detail-label">{{ celluleCoordinateName(selectedResource, coord.name) || FIGURE_DETAILS_LABEL }}</span>
                <!-- Courbe (#1471) : la coordonnée d'axe est celle de la FIGURE, jamais une valeur par série. -->
                <template v-if="activeEncoding !== 'colour' && panelActif === 'courbe' && coord.name === axeSaisie">
                  <p class="choix-donnees__axe" data-axe-serie>{{ figureCourbeAxeLabel(celluleCoordinateName(selectedResource, coord.name) || coord.name) }}</p>
                </template>
                <template v-else>
                  <input
                    :id="`detail-filter-${coord.name}`"
                    v-model="detailFilters[coord.name]"
                    class="choix-donnees__champ choix-donnees__champ--detail"
                    type="search"
                    autocomplete="off"
                    :placeholder="celluleCoordinateName(selectedResource, coord.name) || FIGURE_DETAILS_LABEL"
                  />
                  <ul class="choix-donnees__valeurs">
                    <li v-for="v in detailValues(coord.name)" :key="v.value">
                      <button
                        type="button"
                        class="choix-donnees__valeur"
                        :aria-pressed="estValeurChoisie(coord.name, v.value)"
                        @click="setCoord(coord.name, v.value)"
                      >{{ celluleCoordinateLabel(selectedResource, coord.name, v.value) }}</button>
                    </li>
                  </ul>
                  </template>
                <button
                  v-if="activeEncoding !== 'colour' && panelActif === 'courbe' && !axeCourbe && coord.name !== draftAxeCourbe"
                  type="button"
                  class="choix-donnees__valeur choix-donnees__valeur--axe"
                  :data-choisir-axe="coord.name"
                  @click="choisirAxeCourbe(coord.name)"
                >{{ FIGURE_COURBE_CHOISIR_AXE_LABEL }}</button>
              </div>
            </div>

            <div class="choix-donnees__detail-actions">
              <!-- Only « Suivant : … » lives here; « Valider » is the footer's one button, which applies pending details. -->
              <button v-if="primaryActionLabel !== FIGURE_VALIDER_LABEL" type="button" class="choix-donnees__btn" @click="confirmEncoding">{{ primaryActionLabel }}</button>
              <button v-if="activeEncoding && !isRequired(activeEncoding) && celluleValide(encodagesActifs[activeEncoding]) && !(activeEncoding === 'colour' && couleurEstDefautMarque)" type="button" class="choix-donnees__btn choix-donnees__btn--secondaire" @click="retirerEncodage(activeEncoding!)">{{ FIGURE_RETIRER_VARIABLE_LABEL }}</button>
            </div>
          </template>

          <template v-else>
            <p class="choix-donnees__vide">{{ FIGURE_INDICATEUR_LABEL }}</p>
            <button v-if="activeEncoding && !isRequired(activeEncoding) && encodagesActifs[activeEncoding] && !(activeEncoding === 'colour' && couleurEstDefautMarque)" type="button" class="choix-donnees__btn choix-donnees__btn--secondaire" @click="retirerEncodage(activeEncoding!)">{{ FIGURE_RETIRER_VARIABLE_LABEL }}</button>
          </template>
        </div>
      </template>
    </div>

    <footer class="choix-donnees__pied">
      <p v-if="validationReason" class="choix-donnees__raison" role="status">{{ validationReason }}</p>
      <div class="choix-donnees__actions">
        <button type="button" class="choix-donnees__btn choix-donnees__btn--secondaire" @click="onCancel">{{ ANNULER_LABEL }}</button>
        <button type="button" class="choix-donnees__btn choix-donnees__btn--principal" :disabled="!canValidate" @click="validate">{{ FIGURE_VALIDER_LABEL }}</button>
      </div>
    </footer>
  </div>
</template>

<style scoped>
.choix-donnees { display: grid; grid-template-rows: auto minmax(0, 1fr) auto; gap: var(--space-3); width: min(1120px, 100%); max-width: 100%; min-width: 0; min-height: 0; height: 100%; color: var(--editorial-ink, var(--ink)); }
.choix-donnees__entete { display: grid; gap: var(--space-3); min-width: 0; }
.choix-donnees__label { display: block; color: var(--text-secondary); font: var(--type-figure-label); letter-spacing: var(--type-figure-label-tracking); margin-bottom: 4px; }
.choix-donnees__types { display: flex; flex-wrap: wrap; gap: 6px; }
.choix-donnees__type-btn { min-height: 2rem; padding: 0.25rem 0.7rem; border: 1px solid color-mix(in srgb, var(--cahier-default) 30%, transparent); background: transparent; color: inherit; font: 500 0.9rem/1.3 var(--font-body); cursor: pointer; }
.choix-donnees__type-btn[aria-pressed="true"] { background: var(--ink); color: var(--paper); border-color: var(--ink); }
.choix-donnees__filtre { grid-column: 1 / -1; min-width: 0; }
.choix-donnees__territoire { grid-column: 1 / -1; min-width: 0; }
.choix-donnees__portee { grid-column: 1 / -1; min-width: 0; display: grid; gap: 6px; border: 1px solid color-mix(in srgb, var(--cahier-default) 22%, transparent); padding: 8px 10px; margin: 0; }
.choix-donnees__portee-entete { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 12px; }
.choix-donnees__portee-toggle { min-height: 2rem; padding: 0.25rem 0.7rem; border: 1px solid color-mix(in srgb, var(--cahier-default) 30%, transparent); background: transparent; color: inherit; font: 500 0.85rem/1.3 var(--font-body); cursor: pointer; }
.choix-donnees__portee-toggle[aria-pressed="true"] { background: var(--ink); color: var(--paper); border-color: var(--ink); }
.choix-donnees__portee-canvas { min-width: 0; }
.choix-donnees__portee-aide { margin: 0; color: var(--text-secondary); font: var(--type-figure-legend); }
.choix-donnees__niveau { display: inline-grid; gap: 2px; justify-self: start; font: var(--type-figure-label); color: var(--text-secondary); }
.choix-donnees__niveau select { min-height: 2rem; padding: 0.2rem 0.4rem; border: 1px solid color-mix(in srgb, var(--cahier-default) 30%, transparent); background: transparent; color: var(--cahier-default); font: 500 0.9rem/1.3 var(--font-body); }
.choix-donnees__corps { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: var(--space-4); min-width: 0; min-height: 0; overflow-y: auto; overflow-x: hidden; align-items: start; }
.choix-donnees__etat { min-height: 0; overflow-y: auto; }
.choix-donnees__gauche, .choix-donnees__droite { min-width: 0; display: grid; gap: var(--space-3); }
.choix-donnees__references { display: grid; gap: 4px; }
.choix-donnees__barres { grid-column: 1 / -1; }
.choix-donnees__champ { box-sizing: border-box; width: 100%; min-height: 2.4rem; padding: 0.4rem 0.55rem; border: 1px solid color-mix(in srgb, var(--cahier-default) 30%, transparent); background: transparent; color: inherit; font: 400 0.95rem/1.35 var(--font-body); }
.choix-donnees__champ--detail { min-height: 2rem; font-size: 0.85rem; }
.choix-donnees__liste { max-height: 360px; overflow: auto; border-top: 1px solid var(--red-soft); padding-top: 4px; }
.choix-donnees__theme { margin: 8px 0 4px; font: 700 0.8rem/1.3 var(--font-body); color: var(--red); text-transform: none; }
.choix-donnees__items { list-style: none; margin: 0; padding: 0; display: grid; }
.choix-donnees__item { width: 100%; text-align: left; padding: 0.35rem 0.25rem; border: 0; border-bottom: 1px solid var(--red-soft); background: transparent; color: inherit; font: inherit; cursor: pointer; display: grid; gap: 2px; }
.choix-donnees__item:hover, .choix-donnees__item:focus-visible { background: color-mix(in srgb, var(--ink) 5%, transparent); outline: none; }
.choix-donnees__item[aria-pressed="true"] { background: color-mix(in srgb, var(--red) 8%, transparent); }
.choix-donnees__item-label { font: 500 0.92rem/1.3 var(--font-body); }
.choix-donnees__item--grise, .choix-donnees__item:disabled { color: var(--text-secondary); cursor: not-allowed; opacity: 0.6; }
.choix-donnees__item-raison { font: 400 0.78rem/1.3 var(--font-body); color: var(--text-secondary); font-style: italic; }
.choix-donnees__item-detail { font: 400 0.8rem/1.3 var(--font-body); color: var(--text-secondary); }
.choix-donnees__vide { margin: 0; color: var(--text-secondary); font: var(--type-figure-legend); }
.choix-donnees__resultat { display: grid; gap: 2px; padding: 0.5rem 0.6rem; border: 1px solid var(--red-soft); }
.choix-donnees__resultat-nom { margin: 0; font: 600 1rem/1.3 var(--font-body); }
.choix-donnees__resultat-coords { margin: 0; font: 400 0.85rem/1.4 var(--font-body); }
.choix-donnees__resultat-unite { margin: 0; color: var(--text-secondary); font: var(--type-figure-legend); }
.choix-donnees__details { display: grid; gap: var(--space-3); max-height: 360px; overflow: auto; }
.choix-donnees__detail { display: grid; gap: 4px; }
.choix-donnees__detail-label { font: 600 0.82rem/1.3 var(--font-body); }
.choix-donnees__valeurs { list-style: none; margin: 0; padding: 0; display: grid; gap: 2px; max-height: 160px; overflow: auto; border: 1px solid color-mix(in srgb, var(--cahier-default) 12%, transparent); }
.choix-donnees__valeur { width: 100%; text-align: left; padding: 0.25rem 0.4rem; border: 0; background: transparent; color: inherit; font: 400 0.85rem/1.3 var(--font-body); cursor: pointer; }
.choix-donnees__valeur:hover, .choix-donnees__valeur:focus-visible { background: color-mix(in srgb, var(--ink) 5%, transparent); outline: none; }
.choix-donnees__valeur[aria-pressed="true"] { background: color-mix(in srgb, var(--red) 10%, transparent); font-weight: 600; }
.choix-donnees__valeur--axe { margin-top: 2px; border: 1px dashed color-mix(in srgb, var(--cahier-default) 35%, transparent); color: var(--red); }
.choix-donnees__axe { margin: 0; padding: 0.25rem 0.4rem; border: 1px solid color-mix(in srgb, var(--cahier-default) 25%, transparent); font: 600 0.82rem/1.3 var(--font-body); }
.choix-donnees__axe-aide { margin: 0; color: var(--text-secondary); font: var(--type-figure-legend); }
.choix-donnees__pied { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--space-2); padding-top: var(--space-2); border-top: 1px solid var(--red-soft); }
.choix-donnees__raison { margin: 0; color: var(--red); font: var(--type-figure-legend); }
.choix-donnees__actions { display: flex; gap: 8px; margin-left: auto; }
.choix-donnees__btn { min-height: 2.4rem; padding: 0.4rem 0.9rem; border: 1px solid var(--red); background: transparent; color: var(--red); font: 600 0.9rem/1.3 var(--font-body); cursor: pointer; }
.choix-donnees__btn--principal { background: transparent; }
.choix-donnees__btn--principal:hover:not(:disabled) { background: var(--red); color: var(--paper); }
.choix-donnees__btn--principal:disabled { opacity: 0.45; cursor: not-allowed; }
.choix-donnees__btn--secondaire { border-color: color-mix(in srgb, var(--cahier-default) 35%, transparent); color: var(--editorial-ink, var(--ink)); }
.choix-donnees__retry { padding: 0; border: 0; background: transparent; color: var(--red); text-decoration: underline; cursor: pointer; font: inherit; }
.choix-donnees__debut { grid-column: 1 / -1; display: grid; gap: var(--space-3); justify-items: start; padding: var(--space-4) 0; }
.choix-donnees__debut-texte { margin: 0; color: var(--text-secondary); font: 400 0.95rem/1.45 var(--font-body); }
.choix-donnees__detail-actions { display: flex; gap: 8px; flex-wrap: wrap; }
.choix-donnees__back { justify-self: start; padding: 0; border: 0; background: transparent; color: var(--red); font: 500 0.9rem/1.3 var(--font-body); text-decoration: underline; cursor: pointer; }

@media (max-width: 760px) {
  .choix-donnees__pane--hidden-mobile { display: none !important; }
  .choix-donnees { width: 100%; min-height: 100%; }
  .choix-donnees__corps { grid-template-columns: 1fr; }
  .choix-donnees__liste { max-height: 40vh; }
  .choix-donnees__details { max-height: none; }
}
</style>
