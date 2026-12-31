<script setup lang="ts">
/**
 * Choix des données d'une Figure (#1327, #1556).
 *
 * Un seul choix pour toute la figure : type, puis les sections déclarées par la
 * marque (données du panneau, renommées pour le lecteur, puis présentation —
 * Couleurs unique, Axes, Ligne de repère, Éléments, Mise en page, Style ;
 * #1663, #1666). Le parcours de sélection de
 * chaque marque vit dans son panneau (`PanneauNuage`, `PanneauBarres`,
 * `PanneauCourbe`, `PanneauAnneau`) ; ce composant n'est que l'hôte : le sélecteur
 * de type, le brouillon actif, les sections, le commit unique au « Valider » et la
 * recherche partagée du catalogue. La toile de la marque occupe la colonne de
 * gauche du squelette ; les sections défilent à droite (unique zone de
 * défilement pour `FiltreEditor`). Le choix n'entre dans le document qu'au
 * « Valider ».
 */
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch, type Component } from 'vue'
import { AlignCenter, AlignLeft, AlignRight, ChartBar, ChartColumn, Check, FileText, Monitor, Presentation, Plus, Smartphone } from 'lucide-vue-next'

import { celluleCoordinateLabel, celluleCoordinateName, celluleLabel, celluleTexte } from '@/atelier/celluleLabels'
import { acquireCelluleRefs } from '@/cellules'
import { planifierLecturesFigures } from '@/atelier/figureReadPlan'
import type { AdmittedCohort } from '@/atelier/types'
import type { Territoire } from '@/payload/types'
import {
  ANNULER_LABEL, FIGURE_AUCUN_INDICATEUR_TEXT,
  FIGURE_CHOISIR_LABEL, FIGURE_DETAILS_LABEL, FIGURE_ENCODING_COURT_LABELS,
  FIGURE_INDICATEUR_LABEL, FIGURE_INDICATEURS_LABEL, FIGURE_NIVEAU_LABEL,
  FIGURE_RECHERCHER_INDICATEUR_LABEL, FIGURE_CHARGEMENT_COURT_TEXT,
  FIGURE_RESULTAT_LABEL, FIGURE_RETENTER_LABEL, FIGURE_RETIRER_VARIABLE_LABEL,
  FIGURE_REFERENCES_LABEL, FIGURE_REPERE_CHOISIR_VARIABLE_LABEL,
  FIGURE_COULEUR_PAR_TERRITOIRE_LABEL, FIGURE_COULEUR_PAR_INDICATEUR_LABEL,
  FIGURE_COULEUR_COORDONNEES_INCOMPLETES_LABEL,
  FORMAT_APERCU_LABEL,
  FIGURE_SECTION_DONNEES_LABEL, FIGURE_SECTION_ELEMENTS_LABEL, FIGURE_SECTION_ICONE, FIGURE_SECTION_POPULATION_LABEL, FIGURE_THEME_AUTRES_LABEL, FIGURE_TYPE_LABEL,
  FIGURE_NUE_LABEL,
  FIGURE_SANS_UNITE_TEXT, FIGURE_SUIVANT_LABEL, FIGURE_VALIDER_LABEL, figureManqueLabel,
  figureReferenceIndisponiblePourNiveauxText,
  filtreSansBorneLabel,
  FIGURE_FILTRE_AUCUN_LABEL, FIGURE_FILTRE_EXPRESSION_MAX_LENGTH,
  FIGURE_FILTRE_PARTIE_BROUILLON_LABEL, FIGURE_FILTRE_SEGMENT_BROUILLON_LABEL,
  FIGURE_SELECTION_MULTIPLE_LABEL, FIGURE_SELECTION_VIDER_LABEL,
  figureDeselectionnerLabel, figureSelectionNombreLabel, figureSelectionnerLabel,
  FIGURE_BARRES_ECHELLE_POURCENT_LABEL, FIGURE_BARRES_LARGEUR_LABEL, FIGURE_BARRES_ORIENTATION_LABEL, FIGURE_BARRES_REPERE_LABEL,
  FIGURE_COULEUR_FIGURE_LABEL, FIGURE_COULEURS_PAR_CATEGORIE_LABEL,
  FIGURE_DIMENSION_AXES_LABEL, FIGURE_DIMENSION_COULEURS_LABEL, FIGURE_DIMENSION_MISE_EN_PAGE_LABEL, FIGURE_DIMENSION_STYLE_LABEL,
  FIGURE_ELEMENT_NOMS_BARRES_LABEL, FIGURE_ELEMENT_NOMS_GROUPE_LABEL, FIGURE_ELEMENT_SOUS_TITRE_LABEL,
  FIGURE_ELEMENT_TITRE_AXE_X_LABEL, FIGURE_ELEMENT_TITRE_AXE_Y_LABEL, FIGURE_ELEMENT_TITRE_LABEL,
  FIGURE_LEGENDE_LABEL, FIGURE_POINTS_LABEL, FIGURE_PRESENTATION_AFFICHE_LABEL, FIGURE_PRESENTATION_FIGURE_NUE_LABEL,
  FIGURE_PRESENTATION_INDISPONIBLE_LABEL, FIGURE_PRESENTATION_MASQUE_LABEL, FIGURE_PRESENTATION_REINITIALISER_LABEL, FIGURE_PRESENTATION_TEXTES_AFFICHES_LABEL,
  FIGURE_MISE_EN_PAGE_ALIGNEMENT_ACTIONS, FIGURE_MISE_EN_PAGE_ALIGNEMENT_LABEL, FIGURE_MISE_EN_PAGE_ALIGNEMENT_LABELS,
  FIGURE_MISE_EN_PAGE_ESPACEMENT_ACTIONS, FIGURE_MISE_EN_PAGE_ESPACEMENT_LABEL, FIGURE_MISE_EN_PAGE_ESPACEMENT_LABELS,
  FIGURE_MISE_EN_PAGE_HAUTEUR_ACTIONS, FIGURE_MISE_EN_PAGE_HAUTEUR_LABEL, FIGURE_MISE_EN_PAGE_HAUTEUR_LABELS,
  FIGURE_MISE_EN_PAGE_LARGEUR_LABEL, FIGURE_MISE_EN_PAGE_LARGEUR_LABELS, FIGURE_MISE_EN_PAGE_LARGEUR_TITRES,
  FIGURE_REPERE_AXE_X_LABEL, FIGURE_REPERE_AXE_Y_LABEL, FIGURE_REPERE_SOURCE_VARIABLE_LABEL,
  FIGURE_STYLE_AUCUN_REGLAGE_LABEL,
  FIGURE_STYLE_ECHELLE_RESUME_LABEL, FIGURE_STYLE_LARGEUR_LABELS, FIGURE_STYLE_NOM_SOURCE_LABEL,
  FIGURE_STYLE_ORIENTATION_LABELS, FIGURE_STYLE_SOURCE_LABELS, SOURCES_LABEL,
  figurePresentationAxeLabel, figurePresentationBasculeLabel, figurePresentationResumeAxeCategorie, figurePresentationResumeAxeNumerique,
  figurePresentationResumeAxes, figurePresentationResumeMiseEnPage,
  figurePresentationResumeStyle, figurePresentationResumeTextes, figureRepereResumeLabel,
} from '@/cahier/content'
import {
  ALIGNEMENT_FIGURE_DEFAUT, ALIGNEMENTS_FIGURE, HAUTEURS_FIGURE, HAUTEUR_FIGURE_DEFAUT,
  LARGEURS_FIGURE, LARGEUR_FIGURE_DEFAUT,
  type AlignementFigure, type HauteurFigure, type LargeurFigure,
} from '@/cahier/document'
import { NOMS_THEMES } from '@/fiche/onglets'
import { THEMES_CANONIQUES } from '@/payload/types'
import { NOMS_TYPES } from '@/fiche/onglets'
import { matchesText } from './search'
import { niveauAutorise, type FigureDiscoveryResource } from './discovery'
import { FIGURE_PREREGLAGES, type FigurePrereglage } from './prereglages'
import type {
  CahierFigureSpec, CahierFigureSpecResolu, FigureAxisKey, FigureAxisKind, FigureAxisPresentationResolue, FigureBarsSpec, FigureCell, FigureColourSource, FigureCourbeSpec, FigureEncoding,
  FigureLevel, FigureMark, FigureSpacing, OptionsInsertionFigure, PresentationFigureBrouillon,
} from './types'
import { FIGURE_SPACINGS } from './types'
import type { CleSectionFigure } from './operations/descripteurMarque'
import {
  axesApplicables, categoriesAxe, resoudrePresentationAxe,
  type ChangementPresentationAxe, type FigureCategorieAxe,
} from './axesPresentation'
import { categoriesFigure, domaineCouleurFigure, typeCouleurFigure } from './couleurFigure'
import {
  couleurRepereFigure, libelleEchelleCouleursFigure, rangeesCouleursDisponibles,
  resumeCouleurRepere, resumePaletteCategorielle, resumeTeintesFigure,
  type CleLigneCouleurs, type ContexteCouleursFigure,
} from './couleursPresentation'
import {
  canvasActif, clesCanvasPourMarque, clesTextesPourMarque, compterTextesAffiches,
  ELEMENT_PAR_CLE_TEXTE, elementsTextePourMarque, estFigureNue, type CleLigneCanvas, type CleLigneTextes,
} from './elementsTexte'
import {
  clesStylePourMarque, etatStyle, type CleLigneStyle,
} from './miseEnPageStyle'
import { resoudreEspacementFigure } from './espacement'
import {
  FIGURE_BAR_NAME_SOURCES, FIGURE_BAR_ORIENTATIONS, FIGURE_BAR_WIDTHS, type FigureBarNameSource,
} from './barres/types'
import { uniteVerrouillee } from './barres/brouillon'
import { uniteCourbeVerrouillee } from './courbe/brouillon'
import { celluleUnit } from '@/atelier/celluleLabels'
import { formaterNombreFR } from '@/payload/selectors'
import { valeurRepereParDefaut } from './repere/libelle'
import type { FigureRepere, FigureRepereAxis } from './repere/types'
import CouleursPresentationFigure from './CouleursPresentationFigure.vue'
import AxePresentationDetail from './dialogue/AxePresentationDetail.vue'
import BlocRepere from './repere/BlocRepere.vue'
import ChoixVariableRepere from '@/atelier/ChoixVariableRepere.vue'
import type { FigureAnneauSpec } from './anneau/types'
import { FIGURE_ENCODINGS, FIGURE_LEVELS } from './types'
import { ATTRIBUTS_REFERENCE, attributDisponiblePourNiveaux, attributPorteParReference, attributReference } from './referencesCouleur'
import { descripteurMarqueOptionnel, descripteurMarqueParDefaut, descripteursMarques } from './operations/registreMarques'
import {
  brouillonEnRepereCourant, changerPartieBarres, changerPartieCourbe,
  definirAffichage, definirCouleurCategorie, definirCouleurMarque, definirCouleurs, definirEncodage,
  definirEspacement, definirFiltreFigure, definirLibelleCategorie, definirNiveau, definirPresentationAxe,
  definirRepere, orientationAxesBrouillon, reinitialiserPresentationFigure, repereDe, reporterVersMarque,
  retirerEncodage as retirerEncodageSpec,
  type ChangementCouleurs,
} from './operations'
import { composeFigure, type FigureModel } from './grammar'
import AppIcon from '@/components/AppIcon.vue'
import FiltreEditor from './filtre/FiltreEditor.vue'
import { iconeMarque } from './dialogue/EnteteDimension.vue'
import { type OngletDonnee } from './OngletsDonnees.vue'
import SqueletteDialogueFigure from './dialogue/SqueletteDialogueFigure.vue'
import { colonneEtEchelleToileFigure, formatApercuParDefaut, formatsApercuDisponibles, largeurDispositionFigure, largeurFigurePourFormat } from './dialogue/toile'
import { estTelephone, REQUETE_TELEPHONE } from './dialogue/telephone'
import { useMediaQuery } from '@/composables/useMediaQuery'
import OngletTerritoire from './territoire/OngletTerritoire.vue'
import {
  texteAppercuFiltre, verbaliserFiltre, type FiltreSpecData,
} from './core/filtre'
import { estChoixSourceCouleur, estReferenceCouleur } from './core/source'
import {
  copieFiltre, partieAnneauVide, partieBarsVide, partieCourbeVide,
} from './panneaux'
import {
  clonerListeConditions, entreeFiltreDepuisTest, expressionDepuisFiltreResolu, premiereConditionIncomplete, LISTE_CONDITIONS_VIDE, utilisationsHorsPortee,
  resoudreFiltreDepuisListe, resoudreSpecFigure,
  type ListeConditionsCahier, type SourceUtilisationCondition, type UtilisationCondition,
} from '../conditions/listeCahier'
import { MODES_TERRITOIRE, type ModeTerritoire } from './core/territoireOnglet'
import { PANNEAUX, type IdPanneau } from './panneaux/registre'
import { SANS_MODIFS, type ControleurPanneau, type EnvironnementPanneau, type SelectionMultiplePanneau } from './panneaux'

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
  /** La liste des Conditions du Cahier (#1654) : le brouillon de filtre la porte par copie. */
  conditionsDuCahier?: ListeConditionsCahier
  /** Les utilisations stockées des lettres, pour « utilisée par… » et les refus de suppression. */
  utilisationsConditions?: Readonly<Record<string, readonly UtilisationCondition[]>>
  /** La portée de la figure en édition (`${pageId}:${figureId}`, #1654 revue) : ses usages stockés sont remplacés par le brouillon courant. */
  clefFigure?: string
  /** La catégorie de largeur de la Figure éditée : la toile la rend à cette largeur réelle du Format (#1663 revue round 4). */
  largeurFigure?: LargeurFigure
  /** La catégorie de hauteur de la Figure éditée, pour la toile. */
  hauteurFigure?: HauteurFigure
  /** L'alignement de la Figure éditée (attribut du nœud) : départ de la Mise en page du brouillon (#1666). */
  alignementFigure?: AlignementFigure
  /**
   * Les types de nœuds de texte présents dans la Figure éditée (#1666) :
   * départ des Éléments du brouillon ; absent = tous les éléments de la marque.
   */
  elementsFigure?: readonly string[]
  /**
   * La section à ouvrir en plus à l'ouverture (#1666, raccourci « Présentation »
   * de la boîte à outils), par exemple « colour » pour les Couleurs.
   */
  sectionCible?: string | null
}>(), { spec: null, targetEncoding: null, mode: 'figure', initiale: null, prereglages: () => FIGURE_PREREGLAGES, reference: () => [], territoire: null, conditionsDuCahier: () => LISTE_CONDITIONS_VIDE, utilisationsConditions: () => ({}), clefFigure: undefined, largeurFigure: LARGEUR_FIGURE_DEFAUT, hauteurFigure: HAUTEUR_FIGURE_DEFAUT, alignementFigure: ALIGNEMENT_FIGURE_DEFAUT, elementsFigure: undefined, sectionCible: null })

const emit = defineEmits<{
  save: [spec: CahierFigureSpec, options?: OptionsInsertionFigure, liste?: ListeConditionsCahier]
  /** Mode variable : la Cellule choisie, rendue directement (jamais une Figure). */
  choisirVariable: [cellule: FigureCell]
  cancel: []
  retry: []
}>()

/** « Nue » (#1607) : option d'insertion seulement, jamais pour une Figure existante. */
const figureNue = ref(false)
const peutChoisirFigureNue = computed(() => !props.spec && props.mode === 'figure')

/* ---------------------------------------------- état du brouillon */

type MarqueBrouillon = FigureMark

/** Le descripteur de repli (premier enregistré) : aucune liste de marques en dur dans l'hôte. */
const DESCRIPTEUR_DEFAUT = descripteurMarqueParDefaut()
const MARQUE_DEFAUT = DESCRIPTEUR_DEFAUT.mark
const PANEL_DEFAUT = DESCRIPTEUR_DEFAUT.panel

function prereglagePourMarque(mark: FigureMark): FigurePrereglage {
  return FIGURE_PREREGLAGES.find((p) => p.mark === mark) ?? FIGURE_PREREGLAGES[0]!
}

/** Une marque inconnue du registre retombe sur la marque par défaut. */
function marqueConnue(mark: FigureMark): FigureMark {
  return descripteurMarqueOptionnel(mark) ? mark : MARQUE_DEFAUT
}

function brouillonVidePour(prereglage: FigurePrereglage, level: FigureLevel): CahierFigureSpec {
  const d = descripteurMarqueOptionnel(prereglage.mark)
  if (d) return d.brouillonVide(prereglage, level)
  // Marque inconnue : délègue au descripteur par défaut (jamais de literal de spec).
  return DESCRIPTEUR_DEFAUT.brouillonVide(prereglage, level)
}

function brouillonsInitiaux(): Record<MarqueBrouillon, CahierFigureSpec> {
  const out = {} as Record<MarqueBrouillon, CahierFigureSpec>
  for (const desc of descripteursMarques()) {
    out[desc.mark] = brouillonVidePour(prereglagePourMarque(desc.mark), 'commune')
  }
  return out
}

const brouillons = ref<Record<MarqueBrouillon, CahierFigureSpec>>(brouillonsInitiaux())
const marqueActive = ref<MarqueBrouillon>(MARQUE_DEFAUT)
const brouillonActif = computed(() => brouillons.value[marqueActive.value])
/** Le brouillon actif ramené au repère de son orientation courante pour les lectures des panneaux. */
const brouillonLecture = computed(() => brouillonEnRepereCourant(brouillonActif.value, props.spec))

/** Écrit le brouillon actif via une opération nommée (jamais de mutation directe). */
function appliquerAuBrouillonActif(operation: (spec: CahierFigureSpec) => CahierFigureSpec): void {
  const marque = marqueActive.value
  brouillons.value = { ...brouillons.value, [marque]: operation(brouillons.value[marque]) }
}

/* ---------------------------------------------- présentation du brouillon (#1666)
 * La présentation entre dans le même Brouillon : sa part spec (espacement,
 * axes, couleurs, style, repères, drapeaux de toile) passe par les opérations
 * de figure sur le brouillon actif ; sa part documentaire (présence des
 * éléments de texte, largeur/hauteur/alignement de la Mise en page) est
 * portée ici, par marque comme les brouillons, et remise au commit dans les
 * options de « Valider » — un seul pas d'annulation côté document. Annuler
 * jette tout, présentation comprise. */
const elementsParMarque = ref<Record<string, Set<string>>>({})
function elementsDeMarque(marque: FigureMark): Set<string> {
  const existant = elementsParMarque.value[marque]
  if (existant) return existant
  const initial = props.spec && marqueConnue(props.spec.mark) === marque && props.elementsFigure !== undefined
    ? new Set(props.elementsFigure)
    : new Set(elementsTextePourMarque(marque))
  elementsParMarque.value = { ...elementsParMarque.value, [marque]: initial }
  return initial
}
const elementsPresents = computed(() => elementsDeMarque(marqueActive.value))
function remplacerElementsMarque(marque: FigureMark, elements: ReadonlySet<string>): void {
  elementsParMarque.value = { ...elementsParMarque.value, [marque]: new Set(elements) }
}
const largeurBrouillon = ref<LargeurFigure>(props.largeurFigure)
const hauteurBrouillon = ref<HauteurFigure>(props.hauteurFigure)
const alignementBrouillon = ref<AlignementFigure>(props.alignementFigure)
/** La présentation commise au « Valider » avec la spec active (#1666). */
function presentationBrouillon(): PresentationFigureBrouillon {
  return {
    elements: [...elementsDeMarque(marqueActive.value)],
    largeur: largeurBrouillon.value,
    hauteur: hauteurBrouillon.value,
    alignement: alignementBrouillon.value,
  }
}

const activeEncoding = ref<FigureEncoding | null>(null)
/**
 * Le brouillon du filtre de population (#1654) : l'expression et la liste
 * des Conditions, portées en copie — rien n'entre dans le Cahier avant
 * Valider, où la liste est rendue avec la Figure dans un seul commit.
 */
const draftExpression = ref('')
const draftListe = ref<ListeConditionsCahier>(clonerListeConditions(LISTE_CONDITIONS_VIDE))
/** Le filtre résolu du brouillon courant, pour les panneaux et l'aperçu (jamais stocké). */
const filtreResoluCourant = computed<FiltreSpecData>(() =>
  resoudreFiltreDepuisListe(draftExpression.value, draftListe.value).filtre)
const onglet = ref<'donnees' | 'filtre' | 'territoire'>('donnees')
/**
 * Les sections ouvertes de l'Éditeur (#1663 revue) : SOURCE UNIQUE de ce qui
 * rend dans la colonne de droite — ni l'ancien onglet unique des panneaux ni
 * le squelette ne décident plus de la visibilité des corps. Population et
 * Territoire(s) hébergent tous deux un `FiltreEditor` : ils sont mutuellement
 * exclusifs (ouvrir l'un ferme l'autre), seule exception au multi-ouvert,
 * pour ne jamais monter deux éditeurs de filtre sur le même brouillon.
 */
const sectionsOuvertes = ref<ReadonlySet<string>>(new Set())
/**
 * La section ciblée à l'ouverture (#1666) en attente du premier watcher de
 * dimension active : sans elle, l'avancement initial (ex. l'encodage X) rouvre
 * sa section catalogue et referme la cible (ex. Couleurs) par l'exclusivité.
 * Consommée au premier passage du watcher, puis levée au tick suivant.
 */
const cibleOuvertureInitiale = ref<string | null>(null)
/** Les sections dont le corps est le catalogue partagé (liste + détail) de l'hôte. */
const SECTIONS_CATALOGUE: ReadonlySet<string> = new Set(['toile', 'x', 'y', 'size', 'colour', 'variable'])
function ouvrirSection(id: string): void {
  const next = new Set(sectionsOuvertes.value)
  next.add(id)
  if (id === 'filtre') next.delete('territoire')
  if (id === 'territoire') next.delete('filtre')
  // Un seul catalogue à la fois : les sections de catalogue partagent la même
  // liste et le même détail (état de l'hôte) — les autres restent en en-têtes
  // résumés, jamais en corps dupliqués.
  if (SECTIONS_CATALOGUE.has(id)) {
    for (const autre of SECTIONS_CATALOGUE) {
      if (autre !== id) next.delete(autre)
    }
  }
  sectionsOuvertes.value = next
}
function fermerSection(id: string): void {
  const next = new Set(sectionsOuvertes.value)
  next.delete(id)
  sectionsOuvertes.value = next
}
/** Instantané du brouillon pour l'aperçu du filtre, rafraîchi avec un court délai (250 ms). */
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
const searchQuery = ref('')
const detailFilters = ref<Record<string, string>>({})
const mobileStep = ref<'list' | 'details'>('list')
/** Le bloc détail du catalogue, cible du défilement téléphone (#1663) : sur
 * téléphone liste et détail sont empilés dans la colonne des sections, choisir
 * une ressource fait donc défiler la colonne jusqu'à son détail. */
const detailCatalogue = ref<HTMLElement | null>(null)
watch(mobileStep, (step) => {
  if (step !== 'details' || !estTelephone()) return
  void nextTick(() => { detailCatalogue.value?.scrollIntoView?.({ block: 'start' }) })
})

const prereglage = computed<FigurePrereglage>(() =>
  props.prereglages.find((p) => p.id === brouillonActif.value.prereglage) ?? props.prereglages[0]!)

const requiredEncodings = computed<readonly FigureEncoding[]>(() => prereglage.value.encodings)
function isRequired(enc: FigureEncoding): boolean { return requiredEncodings.value.includes(enc) }

const niveauActif = computed<FigureLevel>(() => brouillonActif.value.rows.level)
const encodagesActifs = computed(() => brouillonActif.value.encodings)

const descActif = computed(() => descripteurMarqueOptionnel(marqueActive.value))
const panelActif = computed<IdPanneau>(() => descActif.value?.panel ?? PANEL_DEFAUT)

const draftCohorts = ref<AdmittedCohort[]>([])
const valeursChargement = ref(false)

/** La ressource sélectionnée dans le panneau de droite. */
const selectedResource = computed(() =>
  selectedResourceId.value ? props.discovery.find((r) => r.resource_id === selectedResourceId.value) ?? null : null)

const selectedLabel = computed(() => {
  if (!selectedResource.value) return null
  return celluleLabel(selectedResource.value, {
    resource: selectedResource.value.resource_id,
    coordinates: draftCoords.value,
  })
})

function resetDetail(): void {
  annulerClicDiffere()
  selectedResourceId.value = null
  draftCoords.value = {}
  searchQuery.value = ''
  detailFilters.value = {}
  mobileStep.value = 'list'
  for (const c of controleurs.values()) c.reinitialiserDetail?.()
}

/* ---------------------------------------------- filtre partagé */

/** Erreur d'expression de filtre (buffer UI) : un filtre invalide ne doit jamais être commis. */
function erreurExpressionFiltre(): { message: string } | null {
  const active = resoudreFiltreDepuisListe(draftExpression.value, draftListe.value).erreur
  if (active) return active
  return controleurActif.value.erreurFiltreSupplementaire?.() ?? null
}

/** Le brouillon du filtre de la figure : celui du panneau (portée segments) ou le buffer courant. */
function filtreFigureActif(): FiltreSpecData {
  return controleurActif.value.filtreFigure?.() ?? filtreResoluCourant.value
}

/** Commit le buffer de filtre dans le brouillon actif (figure, puis segments du panneau actif). */
function commettreBufferFiltreDansBrouillon(): void {
  // Un filtre invalide ne doit jamais atteindre le brouillon (ADR-0058 / #1538).
  if (erreurExpressionFiltre()) return
  const filtreFigure = filtreFigureActif()
  appliquerAuBrouillonActif((spec) => {
    const next = definirFiltreFigure(spec, expressionDepuisFiltreResolu(filtreFigure) ?? null)
    return controleurActif.value.appliquerFiltresSegments?.(next) ?? next
  })
}

/** Le brouillon du filtre de figure tel que l'onglet Territoire(s) doit le compter. */
const filtreFigureTerritoire = computed<FiltreSpecData>(() => copieFiltre(filtreFigureActif()))
/** Le filtre effectif de chaque segment (Barres) pour l'aperçu du dialogue Développer. */
const filtresSegmentsTerritoire = computed<Record<string, FiltreSpecData>>(() =>
  controleurActif.value.filtresSegmentsTerritoire?.() ?? {})

/**
 * Les usages donnés aux éditeurs de filtre (#1654 revue) : les usages stockés
 * de toutes les portées SAUF celle de la figure en édition (son brouillon la
 * remplace — l'éditeur compte son expression courante), PLUS les brouillons de
 * segments/parts de cette session, qui comptent comme des usages à part entière.
 */
const utilisationsEditeur = computed<Record<string, UtilisationCondition[]>>(() => {
  const libelleBrouillon = panelActif.value === 'anneau'
    ? FIGURE_FILTRE_PARTIE_BROUILLON_LABEL
    : FIGURE_FILTRE_SEGMENT_BROUILLON_LABEL
  const brouillons: SourceUtilisationCondition[] = []
  for (const [cle, filtre] of Object.entries(filtresSegmentsTerritoire.value)) {
    const expression = expressionDepuisFiltreResolu(filtre)
    if (expression) brouillons.push({ clef: `${props.clefFigure ?? 'figure'}:brouillon:${cle}`, libelle: libelleBrouillon, expression })
  }
  return utilisationsHorsPortee(props.utilisationsConditions, props.clefFigure, brouillons)
})
/** Les territoires résolus des segments (Barres) ou séries (Courbe), jamais le niveau de lignes. */
const territoiresSegments = computed<Territoire[]>(() => controleurActif.value.territoiresSegments?.() ?? [])
/** Le niveau commun des segments, s'il est unique : celui contre lequel l'effet se juge ; null = mixte. */
const niveauSegmentBarres = computed<FigureLevel | null>(() => {
  const niveaux = new Set(territoiresSegments.value.map((t) => t.type as FigureLevel))
  return niveaux.size === 1 ? [...niveaux][0]! : null
})

/** Spécule un brouillon pour l'aperçu : brouillon actif + buffer de filtre (jamais commis). */
function specApercu(): CahierFigureSpec {
  let spec = brouillonActif.value
  // Overlay du buffer de filtre (UI) pour l'aperçu live, sans commettre dans le brouillon.
  spec = definirFiltreFigure(spec, expressionDepuisFiltreResolu(filtreFigureActif()) ?? null)
  return controleurActif.value.appliquerApercu?.(spec) ?? spec
}

/** Le brouillon actif (source unique). */
function specBrouillonActif(): CahierFigureSpec {
  return specApercu()
}

/** Le brouillon résolu du modèle rendu (même résolution que la composition, jamais une seconde). */
const specResolueBrouillon = computed(() =>
  resoudreSpecFigure(brouillonEnRepereCourant(specBrouillonActif(), props.spec), draftListe.value))

/** Le modèle rendu du brouillon : la toile montre de vraies valeurs, triées, jamais un zéro. */
const modeleBrouillon = computed<FigureModel | null>(() => {
  if (props.mode === 'variable') return null
  return composeFigure({
    spec: specResolueBrouillon.value,
    reference: props.reference,
    cohorts: draftCohorts.value,
    discovery: props.discovery,
    cahierTerritory: props.territoire,
  })
})

/** Le compte sous l'onglet Filtre : celui du modèle composé du brouillon (débouncé), jamais un second calcul. */
const modeleApercuFiltre = computed<FigureModel | null>(() => {
  if (props.mode === 'variable' || !brouillonApercu.value) return null
  return composeFigure({
    spec: resoudreSpecFigure(brouillonEnRepereCourant(brouillonApercu.value, props.spec), draftListe.value),
    reference: props.reference,
    cohorts: draftCohorts.value,
    discovery: props.discovery,
    cahierTerritory: props.territoire,
  })
})
const apercuFiltreBrouillon = computed<string | null>(() => {
  const modele = modeleApercuFiltre.value
  const special = controleurActif.value.apercuFiltre?.(modele, brouillonApercu.value)
  if (special !== undefined) return special
  return texteAppercuFiltre(modele)
})
/** Erreur d'expression qui empêcherait Valider : portée active, figure et segments modifiés de la session. */
const erreurFiltreBrouillon = computed(() => erreurExpressionFiltre())
/** Verbalisation du filtre actif de la portée courante, ou null s'il n'y a aucune condition active. */
const resumeFiltrePortee = computed<string | null>(() => {
  const resolu = filtreResoluCourant.value
  const conditions = Object.entries(resolu.conditions)
  const sansBorne = conditions.filter(([, c]) => c.libre).map(([lettre]) => lettre)
  const actives = conditions.length - sansBorne.length
  if (!conditions.length) return null
  // Des Conditions actives : leur verbalisation ; sinon l'expression elle-même, jamais « aucun ».
  const texte = (actives
    ? verbaliserFiltre(resolu, { discovery: props.discovery, reference: props.reference })
    : null) ?? (draftExpression.value || sansBorne.join(' ET '))
  return sansBorne.length ? filtreSansBorneLabel(texte, sansBorne, !actives) : texte
})
const resumeFiltreBrouillon = computed(() => resumeFiltrePortee.value ?? FIGURE_FILTRE_AUCUN_LABEL)

/** Le contexte FiltreEditor partagé entre l'onglet Filtre et le panneau Territoire(s). */
const contexteFiltreTerritoire = computed(() => ({
  niveauLignes: niveauActif.value,
  niveauSegment: niveauSegmentBarres.value,
  territoiresSegments: territoiresSegments.value,
  mode: panelActif.value,
  discovery: props.discovery,
  reference: props.reference,
  cohorts: draftCohorts.value,
  chargement: valeursChargement.value,
  apercu: apercuFiltreBrouillon.value,
  territoire: props.territoire,
  conditionsDuCahier: draftListe.value,
  utilisations: utilisationsEditeur.value,
  lettresCommises: props.conditionsDuCahier.allouees,
}))

const ongletsActifs = computed<readonly OngletDonnee[]>(() => controleurActif.value.onglets)
const niveauVisible = computed(() => controleurActif.value.niveauVisible)
function estModeTerritoire(mode: string): mode is ModeTerritoire {
  return (MODES_TERRITOIRE as readonly string[]).includes(mode)
}
const modeTerritoireActif = computed<ModeTerritoire | null>(() =>
  estModeTerritoire(panelActif.value) ? panelActif.value : null)
const partieBarsActive = computed<FigureBarsSpec>(() => controleurActif.value.partieBars ?? partieBarsVide())
const partieCourbeActive = computed<FigureCourbeSpec>(() => controleurActif.value.partieCourbe ?? partieCourbeVide())
const partieAnneauActive = computed<FigureAnneauSpec>(() => controleurActif.value.partieAnneau ?? partieAnneauVide())
const celluleCouranteTerritoire = computed<FigureCell | null>(() => controleurActif.value.celluleCourante?.() ?? null)
const sourcesCouleur = computed(() => controleurActif.value.sourcesCouleur ?? [])
const couleurEstDefautMarque = computed(() => controleurActif.value.couleurEstDefaut ?? false)
const panneauComposantActif = computed(() => PANNEAUX[panelActif.value].composant)

function surOnglet(id: string): void {
  controleurActif.value.surOnglet(id)
}
function surDraftFiltre(expression: string): void {
  draftExpression.value = expression
  controleurActif.value.surDraftFiltre?.(filtreResoluCourant.value)
}
function surDraftListe(liste: ListeConditionsCahier): void {
  draftListe.value = liste
  controleurActif.value.surDraftFiltre?.(filtreResoluCourant.value)
}
function surSelectionTerritoireFiltre(clesSegments: readonly string[]): void {
  controleurActif.value.surSelectionTerritoireFiltre?.(clesSegments)
}
function surBars(bars: FigureBarsSpec): void {
  controleurActif.value.surPartieBars?.(bars)
}
function surCourbe(courbe: FigureCourbeSpec): void {
  controleurActif.value.surPartieCourbe?.(courbe)
}
function surAnneau(anneau: FigureAnneauSpec): void {
  controleurActif.value.surPartieAnneau?.(anneau)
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
  // Barres et Courbes : les Cellules utilisables d'abord, dans leur ordre de
  // parcours habituel ; les grisées suivent dessous, avec leur raison.
  // L'éligibilité du clic simple se juge contre la figure seule, sans la
  // sélection en attente (#1578) : une autre unité reste cliquable pour la
  // remplacer.
  const utilisables: typeof groups = []
  const grisees: typeof groups = []
  for (const group of groups) {
    const ok = group.items.filter((hit) => !raisonLigne(hit))
    const non = group.items.filter((hit) => raisonLigne(hit))
    if (ok.length) utilisables.push({ ...group, items: ok })
    if (non.length) grisees.push({ ...group, id: `${group.id}__grisees`, items: non })
  }
  return [...utilisables, ...grisees]
})

/** La raison de griser un indicateur de la liste (figure seule, sans la sélection en attente). */
function raisonLigne(hit: { resource: FigureDiscoveryResource }): string | null {
  if (activeEncoding.value === 'colour') return null
  const controleur = controleurActif.value
  if (controleur.raisonIndisponibleHorsSelection) return controleur.raisonIndisponibleHorsSelection(hit.resource)
  return controleur.raisonIndisponible?.(hit.resource) ?? null
}

/**
 * La sélection multiple du panneau actif (#1574) : absente d'une marque à choix
 * unique (Nuage), d'une Couleur ou du mode variable. La capacité appartient au
 * panneau ; l'hôte ne fait qu'afficher la bascule, le compte et l'action.
 */
const selectionMultiple = computed<SelectionMultiplePanneau | null>(() => {
  if (props.mode === 'variable' || activeEncoding.value === 'colour') return null
  return controleurActif.value.selectionMultiple ?? null
})

/**
 * La sélection catalogue pour la LOGIQUE de validation, indépendamment de son
 * affichage : l'onglet Couleur ou le mode remplacement d'une Courbe masquent
 * la barre et les ticks, mais les ticks en attente survivent (#1574 C2) et
 * Valider doit les commettre — jamais les perdre en silence (#1578 suite).
 */
const selectionLogique = computed<SelectionMultiplePanneau | null>(() => {
  if (props.mode === 'variable') return null
  return controleurActif.value.selectionValidation ?? controleurActif.value.selectionMultiple ?? null
})

/**
 * Le message de retour d'un ajout refusé par le panneau (ex. groupe d'anneaux
 * plein, remplacement de Courbe multi-Cellules) : rendu dès qu'il existe,
 * même sans aucun tick en attente et même quand la barre de sélection est
 * masquée (Couleur, remplacement) — un refus ne doit jamais être muet.
 */
const retourAjoutRefuse = computed<string | null>(() =>
  controleurActif.value.retourAjoutRefuse?.() ?? null)

/**
 * Fenêtre de double-clic (#1578) : cliquer un membre déjà sélectionné d'une
 * sélection multiple attend cette fenêtre avant de réduire la sélection à lui
 * (et d'ouvrir son détail), pour qu'un vrai double-clic (clic, clic, dblclick)
 * commette la sélection entière ; le dblclick annule la réduction.
 */
const DELAI_DOUBLE_CLIC_MS = 500
let minuteurClicDiffere: ReturnType<typeof setTimeout> | undefined
function annulerClicDiffere(): void {
  if (minuteurClicDiffere === undefined) return
  clearTimeout(minuteurClicDiffere)
  minuteurClicDiffere = undefined
}
function différerApresDoubleClic(action: () => void): void {
  annulerClicDiffere()
  minuteurClicDiffere = setTimeout(() => {
    minuteurClicDiffere = undefined
    if (props.open) action()
  }, DELAI_DOUBLE_CLIC_MS)
}
onBeforeUnmount(annulerClicDiffere)

/** Le nom lecteur d'un choix catalogue : le libellé de la Cellule à ses valeurs par défaut. */
function libelleHit(hit: ResourceHit): string {
  const lbl = celluleLabel(hit.resource, {
    resource: hit.resource.resource_id,
    coordinates: hit.resource.cellule?.default_point ?? {},
  })
  return lbl.resourceLabel || lbl.coordinateLabels.join(' · ')
}

/** Le nom lecteur d'une Cellule retenue : ses valeurs comprises (jamais le seul nom de la ressource). */
function libelleCelluleSelectionnee(cell: FigureCell): string {
  const resource = props.discovery.find((r) => r.resource_id === cell.resource)
  return celluleTexte(resource, cell) || resource?.label || cell.resource
}

/** Vrai quand la Cellule est exactement au point par défaut déclaré de sa ressource. */
function celluleEstParDefaut(cell: FigureCell): boolean {
  const resource = props.discovery.find((r) => r.resource_id === cell.resource)
  const point = resource?.cellule?.default_point
  if (!point) return false
  return (resource?.cellule?.coordinates ?? []).every((coord) => point[coord.name] === cell.coordinates[coord.name])
}

/** L'infobulle de la barre de compte : toutes les Cellules retenues, nommées par leur valeur. */
const libelleSelection = computed(() => (selectionMultiple.value?.cellules ?? [])
  .map((cell) => libelleCelluleSelectionnee(cell))
  .join(' ; '))

/** Les Cellules retenues hors du point par défaut, nommées dans la barre de compte. */
const libelleSelectionHorsDefaut = computed(() => (selectionMultiple.value?.cellules ?? [])
  .filter((cell) => !celluleEstParDefaut(cell))
  .map((cell) => libelleCelluleSelectionnee(cell))
  .join(' ; '))

interface LigneCatalogue {
  readonly hit: ResourceHit
  readonly raisonLigne: string | null
  readonly raisonBascule: string | null
  readonly selectionne: boolean
  readonly libelleBascule: string
}

/** Une seule évaluation par ligne : raisons, état coché et libellé de bascule. */
const groupesAffiches = computed(() => filteredGroups.value.map((group) => ({
  id: group.id,
  label: group.label,
  items: group.items.map((hit): LigneCatalogue => {
    const selection = selectionMultiple.value
    const raison = raisonLigne(hit)
    const cellulesSelectionnees = selection?.cellules
      .filter((cell) => cell.resource === hit.resource.resource_id) ?? []
    const selectionne = cellulesSelectionnees.length > 0
    const raisonBascule = selection ? selection.raisonNonSelectionnable(hit) : null
    const libelleBascule = selectionne
      ? figureDeselectionnerLabel(cellulesSelectionnees.map((cell) => libelleCelluleSelectionnee(cell)).join(' ; '))
      : figureSelectionnerLabel(libelleHit(hit))
    return { hit, raisonLigne: raison, raisonBascule, selectionne, libelleBascule }
  }),
})))

function ajouterSelection(): void {
  annulerClicDiffere()
  selectionMultiple.value?.ajouter()
}
function viderSelection(): void {
  annulerClicDiffere()
  selectionMultiple.value?.vider()
}
function basculerLigne(hit: ResourceHit): void {
  annulerClicDiffere()
  selectionMultiple.value?.basculer(hit)
}

/**
 * Le clic simple d'une ligne de la liste : sélectionne seul dans le modèle
 * partagé (#1578) si le panneau en a un, puis ouvre le détail. La garde
 * d'éligibilité est celle du panneau (figure seule) ou du descripteur.
 */
function chooseResource(hit: ResourceHit): void {
  const selection = selectionMultiple.value
  if (selection) {
    if (raisonLigne(hit)) return
    selection.clic(hit, SANS_MODIFS, ordreCatalogue.value)
  } else if (activeEncoding.value !== 'colour' && (descActif.value?.raisonRessourceIneligible(hit.resource) ?? null)) {
    return
  }
  detailFilters.value = {}
  controleurActif.value.choisirRessource(hit)
}

/** L'ordre affiché du catalogue (groupes et lignes tels que dessinés) pour les plages Maj (#1578). */
const ordreCatalogue = computed<ResourceHit[]>(() =>
  groupesAffiches.value.flatMap((group) => group.items.map((ligne) => ligne.hit)))

const listeCatalogue = ref<HTMLElement | null>(null)
function focusLigneCatalogue(cle: string): void {
  const elements = listeCatalogue.value?.querySelectorAll<HTMLElement>('[data-ligne-cle]') ?? []
  for (const element of elements) {
    if (element.dataset.ligneCle === cle) { element.focus(); return }
  }
}
function surClicLigne(hit: ResourceHit, event: MouseEvent): void {
  const selection = selectionMultiple.value
  annulerClicDiffere()
  if (!selection) {
    chooseResource(hit)
    return
  }
  const modifs = { ctrl: event.ctrlKey || event.metaKey, shift: event.shiftKey }
  if (modifs.ctrl || modifs.shift) {
    selection.clic(hit, modifs, ordreCatalogue.value)
    return
  }
  // Un clic simple sur un membre d'une sélection multiple la réduit à lui et
  // ouvre son détail ; s'il fait partie d'un double-clic réel, la réduction
  // attend la fenêtre de double-clic, que dblclick annule (#1578).
  if (selection.estSelectionne(hit) && selection.nombre > 1) {
    différerApresDoubleClic(() => chooseResource(hit))
    return
  }
  chooseResource(hit)
}
function surDoubleClicLigne(hit: ResourceHit): void {
  annulerClicDiffere()
  selectionMultiple.value?.doubleClic(hit)
}
function surToucheLigne(hit: ResourceHit, event: KeyboardEvent): void {
  annulerClicDiffere()
  const selection = selectionMultiple.value
  if (!selection) return
  if (event.key === ' ' || event.key === 'Spacebar') {
    event.preventDefault()
    selection.touche(hit, ' ', ordreCatalogue.value)
    return
  }
  if (event.key === 'Enter') {
    event.preventDefault()
    selection.touche(hit, 'Enter', ordreCatalogue.value)
    return
  }
  if (event.shiftKey && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
    event.preventDefault()
    const ordre = ordreCatalogue.value
    const voisin = selection.voisin(hit, event.key, ordre)
    if (!voisin) return
    selection.touche(hit, event.key, ordre, { shift: true })
    focusLigneCatalogue(voisin.resource.resource_id)
  }
}
function surToucheTick(hit: ResourceHit, event: KeyboardEvent): void {
  if (event.key !== 'Enter') return
  event.preventDefault()
  annulerClicDiffere()
  selectionMultiple.value?.touche(hit, 'Enter', ordreCatalogue.value)
}
/** La Cellule retenue d'une ligne sélectionnée suit les valeurs choisies au détail (#1578). */
function synchroniserSelectionDepuisDetail(): void {
  const selection = selectionMultiple.value
  const res = selectedResource.value
  if (!selection || !res) return
  selection.actualiserCellules({ resource: res }, controleurActif.value.cellulesDetailEnCours?.() ?? [])
}
function surClicAilleurs(): void {
  annulerClicDiffere()
  selectionMultiple.value?.clicAilleurs()
  controleurActif.value.clicValeursAilleurs?.()
}
/**
 * « Clic ailleurs » DANS une liste (#1578 suite) : tout clic qui ne vient pas
 * d'un bouton de la liste (ligne, tick) vide la sélection — y compris le
 * padding d'un `<li>` ou d'un titre de groupe, que `@click.self` manquait
 * (la cible n'est alors ni la liste ni le `<ul>`).
 */
function surClicAilleursListe(event: MouseEvent): void {
  if ((event.target as Element | null)?.closest?.('button')) return
  surClicAilleurs()
}
function surClicAilleursValeursListe(coordName: string, event: MouseEvent): void {
  if ((event.target as Element | null)?.closest?.('button')) return
  surClicAilleursValeurs(coordName)
}
function surClicAilleursValeurs(coordName: string): void {
  annulerClicDiffere()
  if (!selectionMultiple.value) return
  controleurActif.value.clicValeursAilleurs?.(coordName)
  synchroniserSelectionDepuisDetail()
}
function ordreValeurs(coordName: string): string[] {
  return detailValues(coordName).map((v) => v.value)
}
function appliquerClicValeur(
  coordName: string,
  valeur: string,
  modifs: { ctrl: boolean; shift: boolean },
  ordre: readonly string[],
): void {
  controleurActif.value.clicValeur?.(coordName, valeur, modifs, ordre)
  synchroniserSelectionDepuisDetail()
}
function surClicValeur(coordName: string, valeur: string, event: MouseEvent): void {
  annulerClicDiffere()
  if (!selectionMultiple.value) { setCoord(coordName, valeur); return }
  const modifs = { ctrl: event.ctrlKey || event.metaKey, shift: event.shiftKey }
  if (!modifs.ctrl && !modifs.shift) {
    const choisies = controleurActif.value.valeursChoisies(coordName)
    if (choisies.includes(valeur) && choisies.length > 1) {
      différerApresDoubleClic(() => appliquerClicValeur(
        coordName, valeur, modifs, ordreValeurs(coordName),
      ))
      return
    }
  }
  appliquerClicValeur(coordName, valeur, modifs, ordreValeurs(coordName))
}
function surDoubleClicValeur(coordName: string, valeur: string): void {
  annulerClicDiffere()
  if (!selectionMultiple.value) return
  controleurActif.value.doubleClicValeur?.(coordName, valeur)
  synchroniserSelectionDepuisDetail()
}
function surToucheValeur(coordName: string, valeur: string, event: KeyboardEvent): void {
  annulerClicDiffere()
  if (!selectionMultiple.value) return
  const ordre = ordreValeurs(coordName)
  if (event.key === ' ' || event.key === 'Spacebar') {
    event.preventDefault()
    controleurActif.value.toucheValeur?.(coordName, valeur, ' ', ordre)
    synchroniserSelectionDepuisDetail()
    return
  }
  if (event.key === 'Enter') {
    event.preventDefault()
    controleurActif.value.toucheValeur?.(coordName, valeur, 'Enter', ordre)
    synchroniserSelectionDepuisDetail()
    return
  }
  if (event.shiftKey && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
    event.preventDefault()
    const voisin = controleurActif.value.voisinValeur?.(coordName, valeur, event.key, ordre) ?? null
    const tete = event.currentTarget as HTMLElement | null
    controleurActif.value.toucheValeur?.(coordName, valeur, event.key, ordre, { shift: true })
    synchroniserSelectionDepuisDetail()
    if (voisin === null) return
    const boutons = tete?.closest('ul')?.querySelectorAll<HTMLElement>('.choix-donnees__valeur') ?? []
    for (const bouton of boutons) {
      if (bouton.dataset.valeurCle === voisin) { bouton.focus(); return }
    }
  }
}

/* ---------------------------------------------- encodages (onglets Données) */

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

/** Le prochain encodage après `after` dans l'ordre déclaré. */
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
  if (estChoixSourceCouleur(cell)) return true
  // Une référence vaut par son attribut du registre, au niveau courant (#1369 r17).
  if (estReferenceCouleur(cell)) {
    const attribut = attributReference(cell.attribute)
    return Boolean(attribut && attribut.niveaux.includes(niveau))
  }
  const resource = props.discovery.find((r) => r.resource_id === cell.resource)
  if (!resource) return false
  if (!niveauAutorise(resource, niveau)) return false
  // must have all declared coordinates
  const coords = resource.cellule?.coordinates ?? []
  return coords.every((c) => typeof cell.coordinates[c.name] === 'string' && cell.coordinates[c.name] !== '')
}

/** Les attributs de référence offerts pour la Couleur au niveau courant (#1369 r17). */
const referencesCouleur = computed(() => {
  const niveaux = controleurActif.value.niveauxCiblesCouleur(brouillonActif.value)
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
  return estReferenceCouleur(cell) ? cell.attribute : null
})
function choisirReference(attribute: string): void {
  appliquerAuBrouillonActif((spec) => definirEncodage(spec, 'colour', { kind: 'reference', attribute }))
  resetDetail()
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

function loadEncodingIntoDetail(enc: FigureEncoding | null): void {
  resetDetail()
  if (!enc) return
  const cell = encodagesActifs.value[enc]
  if (!cell || estChoixSourceCouleur(cell) || estReferenceCouleur(cell)) return
  const res = props.discovery.find((r) => r.resource_id === cell.resource)
  if (!res || !niveauAutorise(res, niveauActif.value)) return
  selectedResourceId.value = res.resource_id
  draftCoords.value = { ...cell.coordinates }
}

function detailValues(coordName: string) {
  const res = selectedResource.value
  const coord = res?.cellule?.coordinates.find((c) => c.name === coordName)
  if (!coord) return []
  const q = detailFilters.value[coordName] ?? ''
  if (!q.trim()) return coord.values
  return coord.values.filter((v) => matchesText(q, `${v.label ?? ''} ${v.value}`))
}

function setCoord(name: string, value: string): void {
  annulerClicDiffere()
  controleurActif.value.surCoord(name, value)
  synchroniserSelectionDepuisDetail()
}

function estValeurChoisie(coordName: string, value: string): boolean {
  return controleurActif.value.valeursChoisies(coordName).includes(value)
}

const aideAxe = computed<string | null>(() => controleurActif.value.aideAxe?.() ?? null)
const aideMulti = computed<string | null>(() => controleurActif.value.aideMulti?.() ?? null)
function estCoordAxe(coordName: string): boolean { return controleurActif.value.estCoordAxe?.(coordName) ?? false }
function texteCoordAxe(coordName: string): string | null { return controleurActif.value.texteCoordAxe?.(coordName) ?? null }
function peutChoisirAxe(coordName: string): boolean { return controleurActif.value.peutChoisirAxe?.(coordName) ?? false }
const libelleChoisirAxe = computed<string | null>(() => controleurActif.value.libelleChoisirAxe?.() ?? null)
function choisirAxeCourbe(nom: string): void {
  annulerClicDiffere()
  controleurActif.value.choisirAxe?.(nom)
  synchroniserSelectionDepuisDetail()
}

function encodingStateLabel(enc: FigureEncoding): string {
  const cell = encodagesActifs.value[enc]
  if (!cell) return FIGURE_CHOISIR_LABEL
  if (estReferenceCouleur(cell)) return attributReference(cell.attribute)?.label ?? FIGURE_CHOISIR_LABEL
  if (estChoixSourceCouleur(cell)) {
    return cell.par === 'territoire' ? FIGURE_COULEUR_PAR_TERRITOIRE_LABEL : FIGURE_COULEUR_PAR_INDICATEUR_LABEL
  }
  const res = props.discovery.find((r) => r.resource_id === cell.resource)
  if (!res) return FIGURE_CHOISIR_LABEL
  const lbl = celluleLabel(res, cell)
  return lbl.resourceLabel || lbl.coordinateLabels.join(' · ') || FIGURE_CHOISIR_LABEL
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

const nextAfterActive = computed(() => nextEncoding(activeEncoding.value))
const primaryActionLabel = computed(() => {
  if (props.mode === 'variable') return FIGURE_VALIDER_LABEL
  if (activeEncoding.value !== 'colour') {
    const libellePanneau = controleurActif.value.libelleAction?.()
    if (libellePanneau !== undefined) return libellePanneau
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

function confirmEncoding(): void {
  if (activeEncoding.value !== 'colour') {
    const resultat = controleurActif.value.confirmer()
    if (resultat === 'valider') validate()
    return
  }
  if (!applyCurrentToEncoding()) return
  const next = nextEncoding(activeEncoding.value)
  if (next) selectEncoding(next)
  else validate()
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

/**
 * Une sélection catalogue en attente (ticks, sans « Ajouter ») compte comme
 * un choix complet pour Valider : Valider la commet avant de sauver, comme
 * le détail en attente (#1578 suite — sinon les ticks étaient perdus dès que
 * la figure avait déjà des éléments et que Valider s'activait).
 */
const selectionCataloguePendante = computed(() => (selectionLogique.value?.nombre ?? 0) > 0)

/** Couleur : une ressource est choisie mais ses coordonnées ne sont pas toutes fixées. */
const selectionCouleurIncomplet = computed(() => {
  if (activeEncoding.value !== 'colour' || !selectedResource.value) return false
  return !(selectedResource.value.cellule?.coordinates ?? []).every((c) => !!draftCoords.value[c.name])
})

/**
 * La première Condition incomplète du brouillon (valeur sans borne, territoire
 * sans territoire choisi ou Rang sans champ, citée ou non par une expression) :
 * la liste entière est stockée au Valider, et une telle Condition ne se stocke
 * jamais (le validateur la refuse, le rechargement jetterait le Cahier).
 * Loi partagée unique `premiereConditionIncomplete` (revues #1675/#1656).
 */
const conditionIncompleteBrouillon = computed(() => (props.mode === 'variable' ? null : premiereConditionIncomplete(draftListe.value)))

const canValidate = computed(() => {
  const expressionDansLaBorne = draftExpression.value.length <= FIGURE_FILTRE_EXPRESSION_MAX_LENGTH
  if (erreurFiltreBrouillon.value || !expressionDansLaBorne) return false
  if (conditionIncompleteBrouillon.value) return false
  if (selectionCouleurIncomplet.value) return false
  if (props.mode === 'variable') return celluleValide(effectiveCell('colour'))
  return controleurActif.value.estCompletPourValider(specBrouillonActif()) || selectionCataloguePendante.value
})

const validationReason = computed(() => {
  if (props.mode === 'variable') {
    if (selectionCouleurIncomplet.value) return FIGURE_COULEUR_COORDONNEES_INCOMPLETES_LABEL
    return canValidate.value ? null : FIGURE_REPERE_CHOISIR_VARIABLE_LABEL
  }
  if (selectionCouleurIncomplet.value) return FIGURE_COULEUR_COORDONNEES_INCOMPLETES_LABEL
  if (conditionIncompleteBrouillon.value) return conditionIncompleteBrouillon.value.raison
  const draft = specBrouillonActif()
  const desc = descripteurMarqueOptionnel(marqueActive.value)
  const raisonVide = desc?.raisonVide(draft) ?? null
  if (raisonVide) {
    if (!(controleurActif.value.selectionPendanteComplete?.() ?? false) && !selectionCataloguePendante.value) return raisonVide
  }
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
    const cell = brouillons.value[MARQUE_DEFAUT].encodings.colour
    if (!cell || estChoixSourceCouleur(cell) || estReferenceCouleur(cell) || !celluleValide(cell)) return
    emit('choisirVariable', cell)
    return
  }
  // La présentation du brouillon voyage dans le même commit (#1666) : un seul
  // « Valider » pour les données et la présentation.
  const presentation = presentationBrouillon()
  // Le buffer de filtre est de l'UI : commit unique dans le brouillon au moment de Valider.
  if (erreurExpressionFiltre()) return
  if (conditionIncompleteBrouillon.value) return
  if (selectionCouleurIncomplet.value) return
  // L'ordre des deux commits en attente compte (#1578 suite) : le détail
  // d'abord — son commit ne retire de la sélection catalogue que sa propre
  // entrée (les ticks des autres ressources restent en attente) — puis la
  // sélection catalogue elle-même, pour que les deux ensembles entrent dans
  // le brouillon. Un ajout catalogue refusé (ex. groupe d'anneaux plein)
  // garde le dialogue ouvert avec son message, rien n'est perdu en silence.
  annulerClicDiffere()
  if (!controleurActif.value.commettreAvantValider()) return
  const selection = selectionLogique.value
  if (selection && selection.nombre > 0 && !selection.ajouter()) return
  commettreBufferFiltreDansBrouillon()
  const draft = brouillons.value[marqueActive.value]
  if (!controleurActif.value.estCompletPourValider(draft)) return
  // « Nue » n'accompagne que l'insertion : une Figure existante ne la reçoit jamais.
  const listeComise = clonerListeConditions(draftListe.value)
  if (peutChoisirFigureNue.value && figureNue.value) emit('save', draft, { nue: true, presentation }, listeComise)
  else emit('save', draft, { presentation }, listeComise)
}

function onCancel(): void { emit('cancel') }

function clearEncoding(enc: FigureEncoding): void {
  controleurActif.value.effacerEncodage(enc)
  if (activeEncoding.value === enc) resetDetail()
}

/** L'action « − Retirer » d'une variable dans la bande des encodages. */
function retirerEncodage(enc: FigureEncoding): void {
  clearEncoding(enc)
  if (activeEncoding.value === enc) {
    const next = nextRequiredEmpty(enc)
    if (next) selectEncoding(next)
  }
}

/* ---------------------------------------------- préréglage / type */

function brouillonDepuisSpec(spec: CahierFigureSpec): CahierFigureSpec {
  const copie = JSON.parse(JSON.stringify(spec)) as CahierFigureSpec
  // Restaure les ids stables des parts Barres/Courbe (parité main / S2c), dans le panneau de la marque.
  const mark = marqueConnue(copie.mark)
  return controleurPourMarque(mark).normaliserBrouillon?.(copie) ?? copie
}

function onPrereglageChange(id: string): void {
  const next = props.prereglages.find((p) => p.id === id) ?? props.prereglages[0]!
  const markAvant = marqueActive.value
  const markApres = marqueConnue(next.mark)

  if (markApres !== markAvant) {
    // Quitter la portée segments AVANT le report : le panneau range son buffer.
    controleurActif.value.quitterMarque?.()
    const filtreCourant = copieFiltre(filtreFigureActif())
    // Changement de marque (ADR-0058 décision 8) : report via opération nommée.
    const source = brouillons.value[markAvant]
    const cibleBase = brouillons.value[markApres]
    const cible = reporterVersMarque(cibleBase, source)
    brouillons.value = { ...brouillons.value, [markApres]: cible }
    marqueActive.value = markApres
    draftExpression.value = expressionDepuisFiltreResolu(filtreCourant) ?? ''
    for (const c of controleurs.values()) c.synchroniserFiltreFigure?.(copieFiltre(filtreCourant))
    // Entrée dans la marque : resets d'UI et encodage initial appartiennent au panneau.
    controleurActif.value.entrerMarque(next)
    return
  }

  // Même marque : change le préréglage sur le brouillon actif (opération nommée).
  controleurActif.value.changerPrereglageAuSeinMarque(next)
}

function startInsert(): void {
  // move from type selection to first encoding
  const first = requiredEncodings.value[0] ?? 'x'
  selectEncoding(first)
}

const isInsertStart = computed(() => !props.spec && activeEncoding.value === null && !(descActif.value?.aTerritoire ?? false))

/** La section Territoire(s) existe quand la marque la déclare (#1663). */
const territoireVisible = computed(() =>
  props.mode === 'figure' && modeTerritoireActif.value !== null && (descActif.value?.aTerritoire ?? false))

/* ---------------------------------------------- sections de présentation (#1666)
 * Les corps des sections de présentation déclarées par la marque : les blocs
 * de l'ancien dialogue Présentation (#1608-#1613) déplacés ici sans réécriture
 * — mêmes tables (`elementsTexte`, `axesPresentation`, `couleursPresentation`,
 * `miseEnPageStyle`) et mêmes composants (`AxePresentationDetail`,
 * `CouleursPresentationFigure`, `BlocRepere`) — mais chaque écriture passe par
 * une opération de figure sur le brouillon actif (ou l'état porté de la Mise
 * en page), jamais par le document directement. Lecture sur le brouillon
 * ramené au repère courant (`brouillonLecture`), comme les panneaux ;
 * l'écriture des axes retraduit l'axe dans le repère d'origine du brouillon,
 * que le commit échangera une seule fois (`orientationAxesBrouillon`). */

const LIBELLE_PAR_CLE_TEXTE: Readonly<Record<CleLigneTextes, string>> = {
  title: FIGURE_ELEMENT_TITRE_LABEL,
  subtitle: FIGURE_ELEMENT_SOUS_TITRE_LABEL,
  axisX: FIGURE_ELEMENT_TITRE_AXE_X_LABEL,
  axisY: FIGURE_ELEMENT_TITRE_AXE_Y_LABEL,
  groupNames: FIGURE_ELEMENT_NOMS_GROUPE_LABEL,
  legend: FIGURE_LEGENDE_LABEL,
  sources: SOURCES_LABEL,
}
const LIBELLE_PAR_CLE_CANVAS: Readonly<Record<CleLigneCanvas, string>> = {
  points: FIGURE_POINTS_LABEL,
  names: FIGURE_ELEMENT_NOMS_BARRES_LABEL,
}

interface LigneElements {
  id: string
  label: string
  summary: string
  actif: boolean
  element?: string
  cleCanvas?: CleLigneCanvas
}

const lignesElements = computed<LigneElements[]>(() => {
  const marque = marqueActive.value
  const presents = elementsPresents.value
  const disp = brouillonLecture.value.display
  const rows: LigneElements[] = clesTextesPourMarque(marque).map((cle) => {
    const element = ELEMENT_PAR_CLE_TEXTE[cle]
    const actif = presents.has(element)
    return {
      id: cle,
      label: LIBELLE_PAR_CLE_TEXTE[cle],
      summary: actif ? FIGURE_PRESENTATION_AFFICHE_LABEL : FIGURE_PRESENTATION_MASQUE_LABEL,
      actif,
      element,
    }
  })
  for (const cle of clesCanvasPourMarque(marque)) {
    const actif = canvasActif(cle, disp)
    rows.push({
      id: cle,
      label: LIBELLE_PAR_CLE_CANVAS[cle],
      summary: actif ? FIGURE_PRESENTATION_AFFICHE_LABEL : FIGURE_PRESENTATION_MASQUE_LABEL,
      actif,
      cleCanvas: cle,
    })
  }
  const nue = estFigureNue(marque, presents)
  rows.push({
    id: 'nue',
    label: FIGURE_NUE_LABEL,
    summary: nue ? FIGURE_PRESENTATION_FIGURE_NUE_LABEL : FIGURE_PRESENTATION_TEXTES_AFFICHES_LABEL,
    actif: nue,
  })
  return rows
})

function basculerLigneElements(ligne: LigneElements): void {
  const marque = marqueActive.value
  if (ligne.id === 'nue') {
    remplacerElementsMarque(marque, ligne.actif
      ? new Set(elementsTextePourMarque(marque))
      : new Set())
    return
  }
  if (ligne.cleCanvas) {
    const cle = ligne.cleCanvas
    const prochain = !ligne.actif
    appliquerAuBrouillonActif((spec) => definirAffichage(spec, cle, prochain))
    return
  }
  if (ligne.element) {
    const element = ligne.element
    const next = new Set(elementsPresents.value)
    if (ligne.actif) next.delete(element)
    else next.add(element)
    remplacerElementsMarque(marque, next)
  }
}

const resumeElementsSection = computed<string>(() => {
  const marque = marqueActive.value
  if (estFigureNue(marque, elementsPresents.value)) return FIGURE_NUE_LABEL
  const { actifs, total } = compterTextesAffiches(marque, elementsPresents.value, brouillonLecture.value.display)
  return figurePresentationResumeTextes(actifs, total)
})

/* Axes */

interface LigneAxeSection {
  axe: FigureAxisKey
  kind: FigureAxisKind
  label: string
  summary: string
  presentation: FigureAxisPresentationResolue
  categories: FigureCategorieAxe[]
  domaineNaturel?: { minimum: number; maximum: number }
  horsEtendue?: { bas: number; haut: number }
  etendueIgnoree?: boolean
}

const lignesAxesSection = computed<LigneAxeSection[]>(() => {
  const s = brouillonLecture.value
  const modele = modeleBrouillon.value
  return axesApplicables(s).map(({ axe, kind }) => {
    const presentation = resoudrePresentationAxe(s, axe, kind)
    const categories = kind === 'categorie' ? categoriesAxe(s, axe, modele) : []
    const axeModele = kind === 'numerique' ? modele?.axes[axe] : undefined
    const summary = kind === 'numerique'
      ? figurePresentationResumeAxeNumerique(
        axeModele?.etendueIgnoree
          ? { ...presentation, minimum: undefined, maximum: undefined }
          : presentation,
      )
      : figurePresentationResumeAxeCategorie({
        ...presentation,
        renommes: categories.filter((categorie) => categorie.renomme).length,
      })
    const domaineNaturel = axeModele && axeModele.naturelMinimum !== undefined && axeModele.naturelMaximum !== undefined
      ? { minimum: axeModele.naturelMinimum, maximum: axeModele.naturelMaximum }
      : undefined
    return {
      axe,
      kind,
      label: figurePresentationAxeLabel(axe, kind),
      summary,
      presentation,
      categories,
      domaineNaturel,
      horsEtendue: axeModele?.horsEtendue,
      etendueIgnoree: axeModele?.etendueIgnoree,
    }
  })
})

const resumeAxesSection = computed<string>(() =>
  figurePresentationResumeAxes(lignesAxesSection.value.map((ligne) => ({ axe: ligne.axe, summary: ligne.summary }))))

/** L'axe lu dans le repère courant retraduit dans le repère d'origine du brouillon (écriture). */
function axePourEcritureBrouillon(axe: FigureAxisKey): FigureAxisKey {
  const brouillon = brouillonActif.value
  if (!brouillon.bars) return axe
  const origine = orientationAxesBrouillon(brouillon, props.spec)
  const courant = brouillon.bars?.orientation
  if (!origine || !courant || origine === courant) return axe
  return axe === 'x' ? 'y' : 'x'
}

function changerPresentationAxe(axe: FigureAxisKey, change: ChangementPresentationAxe): void {
  appliquerAuBrouillonActif((spec) => definirPresentationAxe(spec, axePourEcritureBrouillon(axe), change))
}

function renommerCategorieAxe(axe: FigureAxisKey, cle: string, libelle: string | null): void {
  appliquerAuBrouillonActif((spec) => definirLibelleCategorie(spec, axePourEcritureBrouillon(axe), cle, libelle))
}

/* Ligne de repère (le bloc de la boîte à outils, déplacé ici) */

// Les axes de repère : les axes de valeurs de la marque (les deux pour un
// Nuage, l'axe de mesure seul pour Barres/Courbe, aucun sans axe de valeurs).
const axesRepereSection = computed<readonly FigureRepereAxis[]>(() =>
  axesApplicables(brouillonLecture.value)
    .filter((entree) => entree.kind === 'numerique')
    .map((entree) => entree.axe))

function repereSectionDe(axe: FigureRepereAxis): FigureRepere | null {
  return repereDe(brouillonLecture.value, axe) ?? null
}

function etendueRepereSection(axe: FigureRepereAxis): { minimum: number; maximum: number } | null {
  const axeModele = modeleBrouillon.value?.axes?.[axe]
  return axeModele && typeof axeModele.minimum === 'number' && typeof axeModele.maximum === 'number'
    ? { minimum: axeModele.minimum, maximum: axeModele.maximum }
    : null
}

function uniteRepereSection(axe: FigureRepereAxis): string | null {
  const s = brouillonLecture.value
  if (s.bars) return uniteVerrouillee(s.bars, props.discovery)
  if (s.courbe) return uniteCourbeVerrouillee(s.courbe, props.discovery)
  const cellule = s.encodings[axe]
  if (!cellule || !('resource' in cellule)) return null
  return celluleUnit(props.discovery.find((r) => r.resource_id === cellule.resource), cellule)
}

function libelleCelluleRepereSection(axe: FigureRepereAxis): string | null {
  const repere = repereSectionDe(axe)
  if (!repere || !('cellule' in repere)) return null
  const ressource = props.discovery.find((r) => r.resource_id === repere.cellule.resource)
  return celluleTexte(ressource, repere.cellule)
}

const resumeRepereSection = computed<string>(() => figureRepereResumeLabel(
  axesRepereSection.value.flatMap((axe) => {
    const repere = repereSectionDe(axe)
    if (!repere) return []
    const titre = axe === 'x' ? FIGURE_REPERE_AXE_X_LABEL : FIGURE_REPERE_AXE_Y_LABEL
    return ['value' in repere
      ? `${titre} : ${formaterNombreFR(repere.value)}`
      : `${titre} : ${libelleCelluleRepereSection(axe) ?? FIGURE_REPERE_SOURCE_VARIABLE_LABEL}`]
  }),
))

function basculerRepereSection(axe: FigureRepereAxis): void {
  const actuel = repereSectionDe(axe)
  appliquerAuBrouillonActif((spec) => definirRepere(spec, axe,
    actuel ? null : { value: valeurRepereParDefaut(etendueRepereSection(axe)), axis: axe }))
}

function changerRepereSection(axe: FigureRepereAxis, repere: FigureRepere | null): void {
  appliquerAuBrouillonActif((spec) => definirRepere(spec, axe, repere))
}

const ICONES_ALIGNEMENT = { left: AlignLeft, center: AlignCenter, right: AlignRight } as const
const ICONES_ORIENTATION = { colonnes: ChartColumn, lignes: ChartBar } as const

const repereVariableEnChoix = ref<FigureRepereAxis | null>(null)
const celluleRepereEnChoix = computed<FigureCell | null>(() => {
  const axe = repereVariableEnChoix.value
  if (!axe) return null
  const repere = repereSectionDe(axe)
  return repere && 'cellule' in repere ? repere.cellule : null
})
function appliquerVariableRepereSection(cellule: FigureCell): void {
  const axe = repereVariableEnChoix.value
  if (!axe) return
  const actuel = repereSectionDe(axe)
  appliquerAuBrouillonActif((spec) => definirRepere(spec, axe, {
    cellule,
    axis: axe,
    ...(actuel?.label ? { label: actuel.label } : {}),
  }))
  repereVariableEnChoix.value = null
}

/* Mise en page */

const resumeMiseEnPageSection = computed<string>(() => figurePresentationResumeMiseEnPage(
  FIGURE_MISE_EN_PAGE_LARGEUR_LABELS[largeurBrouillon.value] ?? '',
  FIGURE_MISE_EN_PAGE_HAUTEUR_LABELS[hauteurBrouillon.value] ?? '',
  FIGURE_MISE_EN_PAGE_ALIGNEMENT_LABELS[alignementBrouillon.value] ?? '',
  FIGURE_MISE_EN_PAGE_ESPACEMENT_LABELS[resoudreEspacementFigure(brouillonLecture.value)] ?? '',
))

function changerEspacementSection(espacement: FigureSpacing): void {
  appliquerAuBrouillonActif((spec) => definirEspacement(spec, espacement))
}

/**
 * « Réinitialiser la présentation » (#1608, revenue dans l'Éditeur en #1666 revue) :
 * la présentation du Brouillon revient aux défauts par l'opération existante
 * (`reinitialiserPresentationFigure`, lue sur le repère courant puis remise
 * dans le repère d'origine du brouillon), les éléments présents redeviennent
 * ceux de l'insertion et la Mise en page ses défauts — commise seulement au
 * « Valider », jetée par « Annuler ». Les données ne bougent pas.
 */
function reinitialiserPresentationBrouillon(): void {
  const brouillon = brouillonActif.value
  const remise = reinitialiserPresentationFigure(brouillonEnRepereCourant(brouillon, props.spec))
  const orientationOrigine = orientationAxesBrouillon(brouillon, props.spec)
  let remiseFinale = remise
  if (remise.bars && orientationOrigine && remise.bars.orientation !== orientationOrigine) {
    remiseFinale = brouillonEnRepereCourant(remise, {
      ...remise,
      bars: { ...remise.bars, orientation: orientationOrigine },
    })
  }
  brouillons.value = { ...brouillons.value, [marqueActive.value]: remiseFinale }
  remplacerElementsMarque(marqueActive.value, new Set(elementsTextePourMarque(marqueActive.value)))
  largeurBrouillon.value = LARGEUR_FIGURE_DEFAUT
  hauteurBrouillon.value = HAUTEUR_FIGURE_DEFAUT
  alignementBrouillon.value = ALIGNEMENT_FIGURE_DEFAUT
}

/* Style */

const clesStyleSection = computed<CleLigneStyle[]>(() =>
  clesStylePourMarque(marqueActive.value, brouillonLecture.value, props.discovery))
const etatStyleSection = computed(() => etatStyle(brouillonLecture.value))
const nomSourceStyleCourant = computed<FigureBarNameSource>(() =>
  brouillonLecture.value.courbe ? etatStyleSection.value.nomSourceCourbe : etatStyleSection.value.nomSourceBarres)

const resumeStyleSection = computed<string>(() => {
  const cles = clesStyleSection.value
  if (!cles.length) return FIGURE_STYLE_AUCUN_REGLAGE_LABEL
  const etat = etatStyleSection.value
  // L'orientation n'existe que pour les Barres : sa ligne signe le résumé complet.
  if (cles.includes('style-orientation')) {
    return figurePresentationResumeStyle([
      FIGURE_STYLE_ORIENTATION_LABELS[etat.orientation] ?? '',
      FIGURE_STYLE_LARGEUR_LABELS[etat.largeurBarres] ?? '',
      FIGURE_STYLE_SOURCE_LABELS[etat.nomSourceBarres] ?? '',
      etat.percentScale ? FIGURE_STYLE_ECHELLE_RESUME_LABEL : null,
    ])
  }
  return figurePresentationResumeStyle([
    FIGURE_STYLE_SOURCE_LABELS[etat.nomSourceCourbe] ?? '',
  ])
})

function choisirNomSourceStyle(source: FigureBarNameSource): void {
  appliquerAuBrouillonActif((spec) =>
    spec.courbe
      ? changerPartieCourbe(spec, { nameSource: source })
      : changerPartieBarres(spec, { nameSource: source }))
}

/* Couleurs : le « comment » de la section Couleur unique (le « quoi » reste le catalogue) */

const contexteCouleursSection = computed<ContexteCouleursFigure>(() => ({
  categories: categoriesFigure(brouillonLecture.value, modeleBrouillon.value),
  colourType: typeCouleurFigure(brouillonLecture.value, modeleBrouillon.value),
  markColor: couleurRepereFigure(brouillonLecture.value),
}))
const domaineCouleursSection = computed(() =>
  domaineCouleurFigure(brouillonLecture.value, modeleBrouillon.value))
const rangeesCouleursSection = computed<CleLigneCouleurs[]>(() =>
  rangeesCouleursDisponibles(brouillonLecture.value, contexteCouleursSection.value))
/** La catégorie à déplier dans la rangée des catégories (raccourci « Personnalisé… »). */
const focusCategorieCouleurs = ref<string | null>(null)

function libelleRangeeCouleurs(cle: CleLigneCouleurs): string {
  if (cle === 'mark') return FIGURE_COULEUR_FIGURE_LABEL
  if (cle === 'teintes') return libelleEchelleCouleursFigure(contexteCouleursSection.value)
  return FIGURE_COULEURS_PAR_CATEGORIE_LABEL
}

function definirCouleurMarqueBrouillon(couleur: string | null): void {
  appliquerAuBrouillonActif((spec) => definirCouleurMarque(spec, couleur))
}
function definirCouleurCategorieBrouillon(cle: string, couleur: string | null): void {
  appliquerAuBrouillonActif((spec) => definirCouleurCategorie(spec, cle, couleur))
}
function definirCouleursBrouillon(changement: ChangementCouleurs): void {
  appliquerAuBrouillonActif((spec) => definirCouleurs(spec, changement))
}

function resumeRangeeCouleurs(cle: CleLigneCouleurs): string {
  const contexte = contexteCouleursSection.value
  if (cle === 'mark') return resumeCouleurRepere(contexte.markColor)
  if (cle === 'teintes') return resumeTeintesFigure(brouillonLecture.value, contexte)
  return resumePaletteCategorielle(contexte.categories)
}

/* ---------------------------------------------- les sections déclarées par la marque (#1666)
 * L'ordre vient du descripteur d'édition de la marque (`sections`) : l'hôte ne
 * connaît aucune liste en dur. Les sections de données gardent leur onglet de
 * panneau (résumé, actif, requis…) renommé pour le lecteur (Filtre → Population,
 * toile → Données, Couleur → Couleurs) ; les sections de présentation portent
 * leur libellé et leur résumé de la couche contenu. Le tiroir Type reste le
 * premier tiroir, hors déclaration. */
const sectionsDeclarees = computed<readonly CleSectionFigure[]>(() => descActif.value?.sections ?? [])

const LIBELLE_SECTION_PRESENTATION: Readonly<Record<string, string>> = {
  axes: FIGURE_DIMENSION_AXES_LABEL,
  repere: FIGURE_BARRES_REPERE_LABEL,
  elements: FIGURE_SECTION_ELEMENTS_LABEL,
  'mise-en-page': FIGURE_DIMENSION_MISE_EN_PAGE_LABEL,
  style: FIGURE_DIMENSION_STYLE_LABEL,
}

function resumeSectionPresentation(id: string): string {
  switch (id) {
    case 'axes': return resumeAxesSection.value
    case 'repere': return resumeRepereSection.value
    case 'elements': return resumeElementsSection.value
    case 'mise-en-page': return resumeMiseEnPageSection.value
    case 'style': return resumeStyleSection.value
    default: return ''
  }
}

const sectionsAffichees = computed<readonly OngletDonnee[]>(() =>
  sectionsDeclarees.value.map((id) => {
    const onglet = ongletsActifs.value.find((entree) => entree.id === id)
    if (onglet) {
      return {
        ...onglet,
        label: id === 'filtre'
          ? FIGURE_SECTION_POPULATION_LABEL
          : id === 'toile'
            ? FIGURE_SECTION_DONNEES_LABEL
            : id === 'colour'
              ? FIGURE_DIMENSION_COULEURS_LABEL
              : onglet.label,
        actif: onglet.actif || (isInsertStart.value && id === sectionsDeclarees.value[0]),
        ouvert: sectionsOuvertes.value.has(id),
        icone: FIGURE_SECTION_ICONE[id],
      }
    }
    return {
      id,
      label: LIBELLE_SECTION_PRESENTATION[id] ?? id,
      choix: resumeSectionPresentation(id),
      actif: false,
      ouvert: sectionsOuvertes.value.has(id),
      icone: FIGURE_SECTION_ICONE[id],
    }
  }))

/** La dimension active parmi les sections (le tiroir Type n'est jamais actif). */
const sectionActiveId = computed<string | null>(() =>
  props.mode === 'variable' ? 'variable' : (sectionsAffichees.value.find((s) => s.actif)?.id ?? null))

/** Le tiroir Type (#1663 revue) : premier tiroir de la colonne, résumé = le Type courant. */
const sectionType = computed<OngletDonnee>(() => ({
  id: 'type',
  label: FIGURE_TYPE_LABEL,
  choix: prereglage.value.label,
  actif: false,
  ouvert: sectionsOuvertes.value.has('type'),
  icone: 'type',
}))

/** Mode variable (#1663) : une seule section, le catalogue de la Cellule choisie. */
const sectionVariable = computed<readonly OngletDonnee[]>(() => [{
  id: 'variable',
  label: FIGURE_SECTION_DONNEES_LABEL,
  choix: encodingStateLabel('colour'),
  actif: true,
  ouvert: sectionsOuvertes.value.has('variable'),
  icone: 'donnees',
}])
const sectionsPourSquelette = computed(() =>
  props.mode === 'variable' ? sectionVariable.value : [sectionType.value, ...sectionsAffichees.value])

/**
 * La toile est toujours là en mode figure (#1663 revue round 4) : seule le mode
 * variable — choisir une Cellule sans figure — n'a pas de colonne de toile.
 */
const sansToile = computed(() => props.mode === 'variable')

/* La taille de la figure dans la toile (#1663 revue round 10, ADR-0062 §5 ;
   addendum téléphone round 12) : SEULE la figure (le dessin de la marque,
   `data-figure-contenu`) est disposée puis réduite uniformément
   (`colonneEtEchelleToileFigure`) pour tenir dans la hauteur restant après la barre
   d'outils (`data-figure-outils`, à 1:1) — jamais reflowée, jamais rognée.
   La disposition (`largeurDispositionFigure`, loi unique de `dialogue/toile.ts`) :
   taille réelle du Format sur bureau ; sur téléphone, la colonne disponible
   × fraction, comme la page — seule la hauteur peut encore réduire.
   Les éditeurs par ligne sous la figure restent à 1:1 et défilent avec la
   colonne. On observe et on mesure le PARENT (la colonne de gauche) et le
   CORPS, pas la toile elle-même. Sans ResizeObserver (tests), l'échelle vaut
   1 et la figure prend sa largeur de disposition. */
/** Le palier téléphone réactif (#1663 revue round 12, addendum propriétaire) : breakpoint partagé, disposition à la largeur de colonne. */
const telephone = useMediaQuery(REQUETE_TELEPHONE)
/**
 * Le Format d'aperçu de la toile (#1667, décision propriétaire 2026-12-30) :
 * seuls les Formats disponibles de `FORMATS` (Web, Téléphone aujourd'hui),
 * défaut = Format courant du Cahier, réinitialisé à la fermeture — choix
 * d'aperçu seul, ni stocké, ni dans le Brouillon, sans effet sur le Cahier.
 * Sur téléphone le sélecteur est masqué : la disposition téléphone y est
 * déjà la loi (ci-dessous). L'icône suit le Format, jamais son libellé.
 */
const formatsApercu = formatsApercuDisponibles()
const formatApercu = ref(formatApercuParDefaut())
watch(() => props.open, (open) => { if (!open) formatApercu.value = formatApercuParDefaut() })
const ICONES_FORMAT_APERCU: Readonly<Record<string, Component>> = {
  web: Monitor,
  telephone: Smartphone,
  a4: FileText,
  diapositives: Presentation,
}
function iconeFormatApercu(idFormat: string): Component {
  return ICONES_FORMAT_APERCU[idFormat] ?? Monitor
}
const zoneToile = ref<HTMLElement | null>(null)
const contenuToile = ref<HTMLElement | null>(null)
const tailleZoneToile = ref<{ largeur: number; hauteur: number; largeurCorps: number; hauteurCorps: number }>({ largeur: 0, hauteur: 0, largeurCorps: 0, hauteurCorps: 0 })
const hauteurFigureToile = ref(0)
const hauteurOutilsToile = ref(0)
let observateurZone: ResizeObserver | null = null
let observateurCorps: ResizeObserver | null = null
let observateurContenu: ResizeObserver | null = null
function mesurerZoneToile(): void {
  const parent = zoneToile.value?.parentElement
  const corps = parent?.parentElement
  const largeurCorps = corps?.clientWidth ?? 0
  tailleZoneToile.value = {
    // Sur téléphone la colonne de toile est en `display: contents` (sans boîte) :
    // sa largeur est celle du corps défilant, pas un clientWidth nul.
    largeur: parent?.clientWidth || largeurCorps,
    hauteur: parent?.clientHeight || (corps?.clientHeight ?? 0),
    largeurCorps,
    hauteurCorps: corps?.clientHeight ?? 0,
  }
}
function mesurerContenuToile(): void {
  // offsetHeight = la hauteur de disposition, insensible au transform d'échelle.
  // La hauteur d'outils retranchée est la distance du haut de l'ensemble
  // épinglable au haut de la boîte de la figure (rect.top : fiable aussi quand
  // les ancêtres sont en `display: contents` sur téléphone) — marges et
  // interstices de la barre d'outils compris, pas seulement sa hauteur propre.
  const racine = contenuToile.value
  const figure = racine?.querySelector<HTMLElement>('[data-figure-contenu]')
  hauteurFigureToile.value = figure?.offsetHeight ?? 0
  const boite = figure?.closest<HTMLElement>('.canvas-figure')
  const epingle = figure?.closest<HTMLElement>('.canvas-epingle')
  if (boite && epingle) {
    // Bureau (#1667) : le sélecteur de Format d'aperçu, au-dessus de l'ensemble
    // épinglable dans la toile, fait partie de la hauteur retranchée — on
    // mesure depuis le haut de la toile. Sur téléphone il est masqué et la
    // toile n'a pas de boîte (`display: contents`) : l'ensemble épinglable
    // reste la référence.
    const debut = !telephone.value && racine ? racine : epingle
    hauteurOutilsToile.value = Math.max(0, boite.getBoundingClientRect().top - debut.getBoundingClientRect().top)
  } else {
    let outils = 0
    racine?.querySelectorAll<HTMLElement>('[data-figure-outils]').forEach((el) => { outils += el.offsetHeight })
    hauteurOutilsToile.value = outils
  }
}
/**
 * La cible d'observation du contenu (#1663 revue round 14) : sur téléphone,
 * la colonne et le contenu de toile sont en `display: contents` (sans boîte),
 * un ResizeObserver dessus ne se déclenche jamais après le montage — quand la
 * barre de portée du filtre apparaît dans l'ensemble épinglable, la hauteur
 * d'outils restait périmée et l'ensemble dépassait son budget. On observe la
 * boîte réelle : `.canvas-epingle` sur téléphone, le contenu sur bureau.
 * Revue #1666 : on observe en priorité le DESSIN lui-même
 * (`[data-figure-contenu]`) — sa taille de disposition change quand le
 * brouillon grandit (hauteur, largeur, espacement, éléments présents), alors
 * que le wrapper ne prend que la taille de la boîte, c'est-à-dire la SORTIE de
 * la mesure : un changement de hauteur seul ne le redimensionnait jamais et
 * la boîte restait à l'ancienne hauteur, le dessin débordant sur les
 * éditeurs de ligne. Repli wrapper/épinglé quand le dessin n'est pas encore là.
 */
function cibleContenuToile(): HTMLElement | null {
  const racine = contenuToile.value
  if (!racine) return null
  return racine.querySelector<HTMLElement>('[data-figure-contenu]')
    ?? (telephone.value ? racine.querySelector<HTMLElement>('.canvas-epingle') : racine)
}
function rattacherObservateurContenu(): void {
  if (typeof ResizeObserver === 'undefined') return
  observateurContenu?.disconnect()
  observateurContenu = new ResizeObserver(mesurerContenuToile)
  const cible = cibleContenuToile()
  if (cible) observateurContenu.observe(cible)
}
function rattacherObservateurZone(): void {
  if (typeof ResizeObserver === 'undefined') return
  observateurZone?.disconnect()
  observateurZone = new ResizeObserver(mesurerZoneToile)
  const parent = zoneToile.value?.parentElement
  // Sur téléphone le parent est en `display: contents` (sans boîte) : le corps
  // défilant, observé séparément ci-dessous, porte alors la mesure de zone.
  if (parent && !telephone.value) observateurZone.observe(parent)
}
onMounted(() => {
  if (typeof ResizeObserver === 'undefined') return
  mesurerZoneToile()
  mesurerContenuToile()
  rattacherObservateurZone()
  // Le CORPS lui-même est observé (#1663 revue round 9) : un redimensionnement
  // de la fenêtre qui ne changerait pas la colonne de gauche doit quand même
  // recalculer la largeur de colonne (moitié du corps).
  observateurCorps = new ResizeObserver(mesurerZoneToile)
  const corps = zoneToile.value?.parentElement?.parentElement
  if (corps) observateurCorps.observe(corps)
  rattacherObservateurContenu()
})
// Changement de palier, de panneau ou d'onglet : l'ensemble épinglable rendu
// change (nouvelle boîte, bascule contents ↔ boîte, barre de portée du filtre
// qui apparaît avec Population) — on remesure et on ré-observe la boîte réelle.
watch([telephone, panneauComposantActif, onglet, formatApercu], async () => {
  await nextTick()
  mesurerZoneToile()
  mesurerContenuToile()
  rattacherObservateurZone()
  rattacherObservateurContenu()
})
// Tout changement du dessin du brouillon re-mesure la figure (#1666 revue) :
// hauteur/largeur du brouillon, sa spec (espacement, données) et ses éléments
// présents changent la taille disposée du dessin — le ResizeObserver sur le
// dessin la voit, et ce watcher couvre les montages sans RO (tests) comme les
// cas où l'élément observé vient d'être remplacé par le panneau.
watch([hauteurBrouillon, largeurBrouillon, elementsPresents, brouillonLecture], async () => {
  await nextTick()
  mesurerContenuToile()
  rattacherObservateurContenu()
})
onBeforeUnmount(() => {
  observateurZone?.disconnect(); observateurZone = null
  observateurCorps?.disconnect(); observateurCorps = null
  observateurContenu?.disconnect(); observateurContenu = null
})
/**
 * La largeur de disposition du dessin : sur téléphone (appareil), la colonne
 * disponible × fraction, comme la page (décision propriétaire) ; sur bureau,
 * la taille réelle dans le Format d'APERÇU choisi (#1667) — Web par défaut
 * (le Format courant, loi inchangée), Téléphone à la colonne téléphone de
 * `FORMATS`, même fraction — réduite ensuite pour tenir, jamais reflowée.
 */
// La largeur du Brouillon (#1666) nourrit la loi conjointe (#1686) : jamais
// la largeur commise — la toile suit la Mise en page en direct, dans le format
// d'aperçu choisi.
const largeurDispositionPx = computed(() => telephone.value
  ? largeurDispositionFigure(true, tailleZoneToile.value.largeur, largeurBrouillon.value)
  : largeurFigurePourFormat(formatApercu.value, largeurBrouillon.value))
/**
 * La disposition conjointe de la toile (#1667 revue, loi unique
 * `colonneEtEchelleToileFigure` de `dialogue/toile.ts`) : échelle uniforme et
 * largeur de colonne calculées ensemble depuis le corps et les hauteurs
 * mesurées — jamais depuis la colonne courante, qui dépend de la figure
 * réduite et piégeait la toile à la colonne téléphone après un aller-retour
 * d'aperçu. Hauteur disponible : sur bureau, la hauteur de la colonne de
 * gauche moins barre d'outils et sélecteur ; sur téléphone, le budget
 * épinglable du corps moins les outils (la disposition y épouse déjà la
 * largeur : seule la hauteur peut encore réduire). La hauteur du contenu ne
 * mesure que le dessin : les éditeurs sous la figure défilent dans la
 * colonne, hors budget.
 */
const dispositionToile = computed(() => colonneEtEchelleToileFigure({
  telephone: telephone.value,
  largeurCorpsPx: tailleZoneToile.value.largeurCorps,
  hauteurCorpsPx: tailleZoneToile.value.hauteurCorps,
  hauteurZonePx: tailleZoneToile.value.hauteur,
  hauteurOutilsPx: hauteurOutilsToile.value,
  largeurDispositionPx: largeurDispositionPx.value,
  hauteurContenuPx: hauteurFigureToile.value,
}))
/** L'échelle uniforme de tenue de la FIGURE dans la zone restante. */
const echelleToile = computed(() => dispositionToile.value.echelle)
/** La place exacte de la figure réduite dans la colonne (largeur × échelle). */
const largeurFigureReduitePx = computed(() => Math.floor(largeurDispositionPx.value * echelleToile.value))
/** La place exacte de la figure réduite dans la colonne (hauteur × échelle) :
 *  arrondie AU-DESSUS (#1663 revue round 14) — la boîte contient tout le dessin
 *  réduit, libellés d'axe compris, jamais rognée d'un pixel d'arrondi. */
const hauteurFigureReduitePx = computed(() => Math.ceil(hauteurFigureToile.value * echelleToile.value))
/**
 * La largeur de la colonne de toile (#1663 revue round 9, #1667 revue) : la
 * colonne de la disposition conjointe ci-dessus — le CSS ne fait que
 * consommer la variable. Le téléphone ignore la variable (règle d'empilement
 * dédiée). Sans mesure (tests), repli CSS du squelette.
 */
const styleCorpsToile = computed<Record<string, string> | undefined>(() => {
  const px = dispositionToile.value.largeurColonnePx
  return px > 0 ? { '--choix-toile-largeur': `${px}px` } : undefined
})
/** Le corps d'une section est-il le catalogue partagé ? */
function estSectionCatalogue(id: string): boolean { return SECTIONS_CATALOGUE.has(id) }

/**
 * Clic sur un en-tête de section (#1663 revue round 2) : chaque en-tête est un
 * basculeur de SON état ouvert — un en-tête ouvert se referme, quelle que soit
 * la dimension active (le tiroir Type, jamais actif, se replie donc comme les
 * autres). Un en-tête fermé s'ouvre (avec l'exclusivité Population /
 * Territoire(s)) et active sa dimension chez le panneau ; le tiroir Type et le
 * mode variable n'ont pas de dimension à activer.
 */
function surSelectSection(id: string): void {
  if (sectionsOuvertes.value.has(id)) {
    fermerSection(id)
    return
  }
  ouvrirSection(id)
  if (id === 'type' || props.mode === 'variable') return
  // Une section de présentation (#1666) n'a pas de dimension de panneau à activer.
  if (!ongletsActifs.value.some((onglet) => onglet.id === id)) return
  if (sectionActiveId.value !== id) surOnglet(id)
}

/**
 * Interaction dans le catalogue d'une section ouverte (#1663 revue) : la section
 * devient la dimension active avant que le choix ne s'applique, pour que le
 * catalogue visible dans Données (ou dans Couleur) agisse toujours sur sa propre
 * dimension, quelle que soit la dernière section activée.
 */
function activerSectionCatalogue(id: string): void {
  if (props.mode === 'variable' || sectionActiveId.value === id) return
  ouvrirSection(id)
  surOnglet(id)
}

/** Le mode du corps du squelette : état (chargement / erreur) ou sections. */
const modeCorps = computed<'sections' | 'etat'>(() =>
  props.loading || props.error ? 'etat' : 'sections')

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

/* ---------------------------------------------- hôte ↔ panneaux */

const env: EnvironnementPanneau = {
  discovery: () => props.discovery,
  reference: () => props.reference,
  territoire: () => props.territoire,
  targetEncoding: () => props.targetEncoding,
  brouillonActif: () => brouillonActif.value,
  specOrigine: () => props.spec ?? null,
  selectedResourceId: () => selectedResourceId.value,
  setSelectedResourceId: (id) => { selectedResourceId.value = id },
  selectedResource: () => selectedResource.value,
  draftCoords: () => draftCoords.value,
  setDraftCoords: (coords) => { draftCoords.value = coords },
  detailFiltersReset: () => { detailFilters.value = {} },
  activeEncoding: () => activeEncoding.value,
  setActiveEncoding: (enc) => { activeEncoding.value = enc },
  onglet: () => onglet.value,
  setOnglet: (o) => { onglet.value = o },
  niveauActif: () => niveauActif.value,
  requiredEncodings: () => requiredEncodings.value,
  encodagesActifs: () => encodagesActifs.value,
  celluleValide: (cell, level) => celluleValide(cell, level),
  etatEncodage: (enc) => encodingStateLabel(enc),
  resumeFiltre: () => resumeFiltreBrouillon.value,
  conditionsDuCahier: () => draftListe.value,
  draftFiltre: () => filtreResoluCourant.value,
  setDraftFiltre: (f) => { draftExpression.value = expressionDepuisFiltreResolu(f) ?? '' },
  appliquerAuBrouillon: (op) => appliquerAuBrouillonActif(op),
  resetDetail: () => resetDetail(),
  selectEncoding: (enc) => selectEncoding(enc),
  nextEncoding: (enc) => nextEncoding(enc),
  nextRequiredEmpty: (enc) => nextRequiredEmpty(enc),
  applyCurrentToEncoding: () => applyCurrentToEncoding(),
  chargerEncodageDansDetail: (enc) => loadEncodingIntoDetail(enc),
  isPhone: () => estTelephone(),
  setMobileStep: (step) => { mobileStep.value = step },
}

/** Un contrôleur par marque enregistrée, construit en itérant le registre des descripteurs. */
const controleurs = new Map<FigureMark, ControleurPanneau>()
for (const desc of descripteursMarques()) {
  controleurs.set(desc.mark, PANNEAUX[desc.panel].creer(env))
}

function controleurPourMarque(mark: FigureMark): ControleurPanneau {
  if (descripteurMarqueOptionnel(mark)) {
    const controleur = controleurs.get(mark)
    if (controleur) return controleur
  }
  const defaut = controleurs.get(DESCRIPTEUR_DEFAUT.mark)
  if (!defaut) throw new Error('registre des panneaux vide')
  return defaut
}
const controleurActif = computed<ControleurPanneau>(() => controleurPourMarque(marqueActive.value))

// La dimension active change (avancement d'encodage, changement de marque…,
// ouverture au clic déjà gérée) : sa section s'ouvre, avec l'exclusivité.
// Enregistré ici, après `controleurActif` : l'évaluation immédiate du watcher
// lit la dimension active dès l'enregistrement.
watch(sectionActiveId, (id) => {
  if (!id) return
  const cible = cibleOuvertureInitiale.value
  if (cible && cible !== id) {
    // Premier passage après l'ouverture : la cible gagne sur la dimension
    // active initiale (sinon l'exclusivité catalogue la referme aussitôt).
    ouvrirSection(cible)
    cibleOuvertureInitiale.value = null
    return
  }
  ouvrirSection(id)
})

/* ---------------------------------------------- ouverture du dialogue */

/** Les brouillons frais des marques enregistrées, niveau initial donné par le panneau de chacun. */
function creerBrouillons(niveau: FigureLevel): Record<MarqueBrouillon, CahierFigureSpec> {
  const out = {} as Record<MarqueBrouillon, CahierFigureSpec>
  for (const desc of descripteursMarques()) {
    out[desc.mark] = brouillonVidePour(
      prereglagePourMarque(desc.mark),
      controleurPourMarque(desc.mark).niveauInitial(niveau),
    )
  }
  return out
}

function initFromProps(): void {
  const s = props.spec
  const niveauInitial = props.level ?? 'commune'
  for (const c of controleurs.values()) c.reinitialiser?.()
  // Brouillons frais par marque (session de dialogue).
  brouillons.value = creerBrouillons(niveauInitial)
  // Présentation fraîche (#1666) : éléments et Mise en page repartent de la
  // figure commise (ou des défauts à l'insertion).
  elementsParMarque.value = {}
  largeurBrouillon.value = props.largeurFigure
  hauteurBrouillon.value = props.hauteurFigure
  alignementBrouillon.value = props.alignementFigure
  focusCategorieCouleurs.value = null
  repereVariableEnChoix.value = null

  // Mode variable (#1369 r18) : une seule Cellule, aucun type ni encodage montré.
  if (props.mode === 'variable') {
    const pVariable = props.prereglages.find((p) => p.mark === MARQUE_DEFAUT) ?? prereglagePourMarque(MARQUE_DEFAUT)
    let draftVariable = brouillonVidePour(pVariable, props.level)
    if (props.initiale) draftVariable = definirEncodage(draftVariable, 'colour', props.initiale)
    brouillons.value = { ...brouillons.value, [MARQUE_DEFAUT]: draftVariable }
    marqueActive.value = MARQUE_DEFAUT
    draftExpression.value = ''
    draftListe.value = clonerListeConditions(props.conditionsDuCahier)
    lettreFiltreSelectionnee.value = null
    onglet.value = 'donnees'
    activeEncoding.value = 'colour'
    sectionsOuvertes.value = new Set(['variable'])
    resetDetail()
    loadEncodingIntoDetail('colour')
    return
  }

  draftExpression.value = props.spec?.filtre ?? ''
  draftListe.value = clonerListeConditions(props.conditionsDuCahier)
  lettreFiltreSelectionnee.value = null
  for (const c of controleurs.values()) c.synchroniserFiltreFigure?.(copieFiltre(filtreResoluCourant.value))
  onglet.value = props.targetEncoding === 'filtre' ? 'filtre' : 'donnees'
  if (s) {
    const mark = marqueConnue(s.mark)
    marqueActive.value = mark
    brouillons.value = { ...brouillons.value, [mark]: brouillonDepuisSpec(s) }
    activeEncoding.value = controleurActif.value.encodageInitial?.(s, prereglage.value) ?? null
  } else {
    const first = props.prereglages[0] ?? FIGURE_PREREGLAGES[0]!
    const mark = marqueConnue(first.mark)
    marqueActive.value = mark
    brouillons.value = {
      ...brouillons.value,
      [mark]: brouillonVidePour(first, controleurPourMarque(mark).niveauInitial(niveauInitial)),
    }
    activeEncoding.value = controleurActif.value.encodageInitial?.(null, first) ?? null
  }
  const ouvertesInitiales = new Set<string>(sectionActiveId.value ? [sectionActiveId.value] : [])
  // La section ciblée par l'ouverture (#1666) s'ouvre en plus, avec les mêmes
  // exclusivités que le clic (un seul catalogue, Population ↔ Territoire(s)).
  const cibleSection = props.sectionCible
  cibleOuvertureInitiale.value = cibleSection && (sectionsDeclarees.value as readonly string[]).includes(cibleSection)
    ? cibleSection
    : null
  // Levée au tick suivant : le watcher ci-dessus (flush pré-rendu) a consommé la cible.
  void nextTick(() => { cibleOuvertureInitiale.value = null })
  const cible = cibleOuvertureInitiale.value
  if (cible) {
    if (SECTIONS_CATALOGUE.has(cible)) {
      for (const autre of SECTIONS_CATALOGUE) if (autre !== cible) ouvertesInitiales.delete(autre)
    }
    if (cible === 'filtre') ouvertesInitiales.delete('territoire')
    if (cible === 'territoire') ouvertesInitiales.delete('filtre')
    ouvertesInitiales.add(cible)
  }
  sectionsOuvertes.value = ouvertesInitiales
  resetDetail()
  // if editing, load the active encoding's current cell into detail
  if (s && activeEncoding.value) loadEncodingIntoDetail(activeEncoding.value)
  // Différé d'un tick : le watcher d'ouverture immédiat tourne avant les déclarations du bas du setup.
  void nextTick(() => {
    brouillonApercu.value = JSON.parse(JSON.stringify(specBrouillonActif())) as CahierFigureSpec
  })
}

let controleurValeurs: AbortController | null = null
let sequenceValeurs = 0
/**
 * La Condition dont le détail est ouvert dans l'éditeur de filtre (portée de
 * figure ou de segment) : sa Cellule est lue même quand aucune expression ne la
 * nomme — « Modifier » depuis la liste du Cahier, carte retirée —, sinon son
 * détail n'a aucune étendue à offrir (revue propriétaire BUG 1).
 */
const lettreFiltreSelectionnee = ref<string | null>(null)
function surSelectionFiltre(lettre: string | null): void { lettreFiltreSelectionnee.value = lettre }

/** La spec résolue du brouillon, plus la Condition sélectionnée si l'expression ne la nomme pas : pour le plan de lecture seulement. */
function specPourLectures(): CahierFigureSpecResolu {
  const resolue = resoudreSpecFigure(specBrouillonActif(), draftListe.value)
  const lettre = lettreFiltreSelectionnee.value
  const entree = lettre ? draftListe.value.entrees[lettre] : undefined
  if (!lettre || !entree) return resolue
  const convertie = entreeFiltreDepuisTest(entree.condition, { lettre, liste: draftListe.value })
  if (!convertie || resolue.filtre?.conditions[lettre]) return resolue
  return {
    ...resolue,
    filtre: {
      conditions: { ...(resolue.filtre?.conditions ?? {}), [lettre]: convertie },
      expression: resolue.filtre?.expression ?? '',
      auto: resolue.filtre?.auto ?? false,
    },
  }
}

async function acquerirValeurs(): Promise<void> {
  if (props.mode === 'variable') return
  const { missing, kept } = planifierLecturesFigures(
    [specPourLectures()], draftCohorts.value, props.territoire?.type ?? 'region', props.discovery,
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
    [specPourLectures()], [], props.territoire?.type ?? 'region', props.discovery,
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
    JSON.stringify(brouillonActif.value), JSON.stringify(filtreResoluCourant.value), JSON.stringify(draftListe.value), JSON.stringify(Object.fromEntries(
      Object.entries(encodagesActifs.value).map(([enc, cell]) => [enc, cell && 'resource' in cell ? cell : null]),
    )), niveauActif.value, props.open,
    controleurActif.value.signatureApercu?.() ?? '',
  ] as const,
  () => { if (props.open && props.mode === 'figure') programmerApercu() },
)

watch(() => props.open, (open) => {
  if (open) { initFromProps(); figureNue.value = false }
  else annulerClicDiffere()
}, { immediate: true })
</script>

<template>
  <SqueletteDialogueFigure
    v-if="open"
    role="dialog"
    aria-modal="true"
    :aria-label="FIGURE_SECTION_DONNEES_LABEL"
    :sections="sectionsPourSquelette"
    :sans-toile="sansToile"
    :corps-style="styleCorpsToile"
    :mode="modeCorps"
    @click.capture="annulerClicDiffere"
    @input.capture="annulerClicDiffere"
    @keydown.capture="annulerClicDiffere"
    @click.self="surClicAilleurs"
    @clic-ailleurs="surClicAilleurs"
    @select="surSelectSection"
    @retirer="(id: string) => retirerEncodage(id as FigureEncoding)"
  >

    <template #etat>
      <p v-if="props.loading" class="choix-donnees__etat" role="status">{{ FIGURE_CHARGEMENT_COURT_TEXT }}</p>
      <div v-else-if="props.error" class="choix-donnees__etat" role="alert">
        <p>{{ props.error }}</p>
        <button type="button" class="choix-donnees__retry" @click="emit('retry')">{{ FIGURE_RETENTER_LABEL }}</button>
      </div>
    </template>

    <template #toile>
      <div ref="zoneToile" class="choix-donnees__canvas">
        <div ref="contenuToile" class="choix-donnees__canvas-contenu">
        <!-- Format d'aperçu (#1667) : haut-droit de la toile, aperçu seul.
             Masqué sur téléphone (la disposition y est déjà celle du téléphone). -->
        <div
          v-if="!telephone && formatsApercu.length > 1"
          class="choix-donnees__canvas-format"
          role="group"
          :aria-label="FORMAT_APERCU_LABEL"
        >
          <button
            v-for="format in formatsApercu"
            :key="format.id"
            type="button"
            class="choix-donnees__canvas-format-btn"
            :data-format-apercu="format.id"
            :aria-pressed="format.id === formatApercu"
            @click="formatApercu = format.id"
          >
            <AppIcon :icone="iconeFormatApercu(format.id)" :taille="14" />
            {{ format.label }}
          </button>
        </div>
        <component
          :is="panneauComposantActif"
          :controleur="controleurActif"
          :brouillon="brouillonLecture"
          :spec-resolue="specResolueBrouillon"
          :hauteur-figure="hauteurBrouillon"
          :alignement-figure="alignementBrouillon"
          :largeur-figure-px="largeurDispositionPx"
          :echelle-figure="echelleToile"
          :largeur-figure-reduite-px="largeurFigureReduitePx"
          :hauteur-figure-reduite-px="hauteurFigureReduitePx"
          :modele="modeleBrouillon"
          :discovery="props.discovery"
          :reference="props.reference"
          :territoire="props.territoire"
          :loading="valeursChargement"
          :active-encoding="activeEncoding"
          :onglet="onglet"
          :cohorts="draftCohorts"
          :elements-presents="[...elementsPresents]"
        />
        </div>
      </div>
    </template>

    <template #section="{ id }">
      <div v-if="id === 'type'" class="choix-donnees__type-corps">
        <div class="choix-donnees__type-choix" role="group" :aria-label="FIGURE_TYPE_LABEL">
          <button
            v-for="p in props.prereglages"
            :key="p.id"
            type="button"
            class="choix-donnees__type-btn"
            :data-type-choix="p.id"
            :aria-pressed="p.id === brouillonActif.prereglage"
            @click="onPrereglageChange(p.id)"
          >
            <AppIcon :icone="iconeMarque(p.mark)" :taille="16" />
            {{ p.label }}
          </button>
        </div>
        <!-- Le niveau du Nuage vivait sous la rangée Type : il suit le tiroir Type,
             sa place naturelle dans la logique existante (niveauVisible du panneau). -->
        <label v-if="niveauVisible" class="choix-donnees__niveau">
          <span>{{ FIGURE_NIVEAU_LABEL }}</span>
          <select :value="niveauActif" @change="onLevelChange(($event.target as HTMLSelectElement).value as FigureLevel)">
            <option v-for="n in FIGURE_LEVELS" :key="n" :value="n">{{ NOMS_TYPES[n] }}</option>
          </select>
        </label>
      </div>
      <FiltreEditor
        v-else-if="id === 'filtre'"
        :model-value="draftExpression"
        :conditions="draftListe"
        :utilisations="utilisationsEditeur"
        @update:model-value="surDraftFiltre"
        @update:conditions="surDraftListe"
        @selectionnee="surSelectionFiltre"
        :lettres-commises="props.conditionsDuCahier.allouees"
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
      <OngletTerritoire
        v-else-if="id === 'territoire' && territoireVisible && modeTerritoireActif !== null"
        :mode="modeTerritoireActif"
        :bars="partieBarsActive"
        :courbe="partieCourbeActive"
        :anneau="partieAnneauActive"
        :modele-barres="modeleBrouillon?.bars ?? null"
        :modele-courbe="modeleBrouillon?.courbe ?? null"
        :modele-anneau="modeleBrouillon?.anneau ?? null"
        :reference="props.reference"
        :cahier="props.territoire"
        :discovery="props.discovery"
        :cohorts="draftCohorts"
        :filtre-figure="filtreFigureTerritoire"
        :filtres-segments="filtresSegmentsTerritoire"
        :expression-courante="draftExpression"
        :conditions-du-cahier="draftListe"
        :utilisations-conditions="utilisationsEditeur"
        :filtre-resume="resumeFiltrePortee"
        :contexte-filtre="contexteFiltreTerritoire"
        :loading="valeursChargement"
        :cellule-courante="celluleCouranteTerritoire"
        :selection-externe="controleurActif.selectionCiblesDepuisToile"
        @update:bars="surBars"
        @update:courbe="surCourbe"
        @update:anneau="surAnneau"
        @maj-filtre="surDraftFiltre"
        @maj-conditions="surDraftListe"
        @selection-filtre="surSelectionFiltre"
        @maj-portee-filtre="surSelectionTerritoireFiltre"
      />
      <div v-else-if="isInsertStart && id === sectionsAffichees[0]?.id" class="choix-donnees__debut">
        <p class="choix-donnees__debut-texte">{{ prereglage.description }}</p>
        <button type="button" class="choix-donnees__btn choix-donnees__btn--principal" @click="startInsert">{{ FIGURE_CHOISIR_LABEL }}</button>
      </div>
      <div v-else-if="id === 'axes'" class="choix-donnees__presentation">
        <div v-for="ligne in lignesAxesSection" :key="ligne.axe" class="choix-donnees__presentation-bloc">
          <p class="choix-donnees__label">{{ ligne.label }} — {{ ligne.summary }}</p>
          <AxePresentationDetail
            :axe="ligne.axe"
            :kind="ligne.kind"
            :presentation="ligne.presentation"
            :categories="ligne.categories"
            :domaine-naturel="ligne.domaineNaturel"
            :hors-etendue="ligne.horsEtendue"
            :etendue-ignoree="ligne.etendueIgnoree"
            @set-presentation="changerPresentationAxe"
            @rename-category="renommerCategorieAxe"
          />
        </div>
        <p v-if="!lignesAxesSection.length" class="choix-donnees__vide">{{ FIGURE_PRESENTATION_INDISPONIBLE_LABEL }}</p>
      </div>
      <div v-else-if="id === 'repere'" class="choix-donnees__presentation">
        <template v-for="axe in axesRepereSection" :key="axe">
          <div class="choix-donnees__presentation-ligne">
            <span class="choix-donnees__item-label">{{ axe === 'x' ? FIGURE_REPERE_AXE_X_LABEL : FIGURE_REPERE_AXE_Y_LABEL }}</span>
            <button
              type="button"
              class="choix-donnees__bascule"
              :data-repere-bascule="axe"
              :aria-pressed="repereSectionDe(axe) !== null"
              :aria-label="figurePresentationBasculeLabel(axe === 'x' ? FIGURE_REPERE_AXE_X_LABEL : FIGURE_REPERE_AXE_Y_LABEL, repereSectionDe(axe) !== null)"
              @click="basculerRepereSection(axe)"
            >
              <Check v-if="repereSectionDe(axe)" :size="14" aria-hidden="true" />
              <Plus v-else :size="14" aria-hidden="true" />
            </button>
          </div>
          <BlocRepere
            v-if="repereSectionDe(axe)"
            :titre="axe === 'x' ? FIGURE_REPERE_AXE_X_LABEL : FIGURE_REPERE_AXE_Y_LABEL"
            :repere="repereSectionDe(axe)!"
            :unite="uniteRepereSection(axe)"
            :axe="etendueRepereSection(axe)"
            :axis="axe"
            :libelle-cellule="libelleCelluleRepereSection(axe)"
            @change="(repere: FigureRepere | null) => changerRepereSection(axe, repere)"
            @choisir-variable="repereVariableEnChoix = axe"
          />
        </template>
        <p v-if="!axesRepereSection.length" class="choix-donnees__vide">{{ FIGURE_PRESENTATION_INDISPONIBLE_LABEL }}</p>
        <ChoixVariableRepere
          v-if="repereVariableEnChoix"
          :open="repereVariableEnChoix !== null"
          :discovery="props.discovery"
          :loading="props.loading"
          :error="props.error"
          :level="niveauActif"
          :initiale="celluleRepereEnChoix"
          :reference="props.reference"
          :territoire="props.territoire"
          @choisir="appliquerVariableRepereSection"
          @cancel="repereVariableEnChoix = null"
          @retry="emit('retry')"
        />
      </div>
      <div v-else-if="id === 'elements'" class="choix-donnees__presentation">
        <ul class="choix-donnees__items">
          <li v-for="ligne in lignesElements" :key="ligne.id" class="choix-donnees__ligne">
            <span class="choix-donnees__item choix-donnees__item--fixe">
              <span class="choix-donnees__item-label">{{ ligne.label }}</span>
              <span class="choix-donnees__item-detail">{{ ligne.summary }}</span>
            </span>
            <button
              type="button"
              class="choix-donnees__bascule"
              :data-presentation-bascule="ligne.id"
              :aria-pressed="ligne.actif"
              :aria-label="figurePresentationBasculeLabel(ligne.label, ligne.actif)"
              :title="figurePresentationBasculeLabel(ligne.label, ligne.actif)"
              @click="basculerLigneElements(ligne)"
            >
              <Check v-if="ligne.actif" :size="14" aria-hidden="true" />
              <Plus v-else :size="14" aria-hidden="true" />
            </button>
          </li>
        </ul>
      </div>
      <div v-else-if="id === 'mise-en-page'" class="choix-donnees__presentation">
        <div class="choix-donnees__presentation-bloc">
          <p class="choix-donnees__label">{{ FIGURE_MISE_EN_PAGE_LARGEUR_LABEL }}</p>
          <div class="choix-donnees__detail-actions" role="group" :aria-label="FIGURE_MISE_EN_PAGE_LARGEUR_LABEL" data-presentation-controle="mise-largeur">
            <button
              v-for="largeur in LARGEURS_FIGURE"
              :key="largeur"
              type="button"
              class="choix-donnees__btn choix-donnees__btn--secondaire"
              :data-presentation-option="largeur"
              :title="FIGURE_MISE_EN_PAGE_LARGEUR_TITRES[largeur]"
              :aria-label="FIGURE_MISE_EN_PAGE_LARGEUR_TITRES[largeur]"
              :aria-pressed="largeurBrouillon === largeur"
              @click="largeurBrouillon = largeur"
            >{{ FIGURE_MISE_EN_PAGE_LARGEUR_LABELS[largeur] }}</button>
          </div>
        </div>
        <div class="choix-donnees__presentation-bloc">
          <p class="choix-donnees__label">{{ FIGURE_MISE_EN_PAGE_HAUTEUR_LABEL }}</p>
          <div class="choix-donnees__detail-actions" role="group" :aria-label="FIGURE_MISE_EN_PAGE_HAUTEUR_LABEL" data-presentation-controle="mise-hauteur">
            <button
              v-for="hauteur in HAUTEURS_FIGURE"
              :key="hauteur"
              type="button"
              class="choix-donnees__btn choix-donnees__btn--secondaire"
              :data-presentation-option="hauteur"
              :title="FIGURE_MISE_EN_PAGE_HAUTEUR_LABELS[hauteur]"
              :aria-label="FIGURE_MISE_EN_PAGE_HAUTEUR_ACTIONS[hauteur]"
              :aria-pressed="hauteurBrouillon === hauteur"
              @click="hauteurBrouillon = hauteur"
            >{{ FIGURE_MISE_EN_PAGE_HAUTEUR_LABELS[hauteur] }}</button>
          </div>
        </div>
        <div class="choix-donnees__presentation-bloc">
          <p class="choix-donnees__label">{{ FIGURE_MISE_EN_PAGE_ESPACEMENT_LABEL }}</p>
          <div class="choix-donnees__detail-actions" role="group" :aria-label="FIGURE_MISE_EN_PAGE_ESPACEMENT_LABEL" data-presentation-controle="mise-espacement">
            <button
              v-for="espacement in FIGURE_SPACINGS"
              :key="espacement"
              type="button"
              class="choix-donnees__btn choix-donnees__btn--secondaire"
              :data-presentation-option="espacement"
              :title="FIGURE_MISE_EN_PAGE_ESPACEMENT_ACTIONS[espacement]"
              :aria-label="FIGURE_MISE_EN_PAGE_ESPACEMENT_ACTIONS[espacement]"
              :aria-pressed="resoudreEspacementFigure(brouillonLecture) === espacement"
              @click="changerEspacementSection(espacement)"
            >{{ FIGURE_MISE_EN_PAGE_ESPACEMENT_LABELS[espacement] }}</button>
          </div>
        </div>
        <div class="choix-donnees__presentation-bloc">
          <p class="choix-donnees__label">{{ FIGURE_MISE_EN_PAGE_ALIGNEMENT_LABEL }}</p>
          <div class="choix-donnees__detail-actions" role="group" :aria-label="FIGURE_MISE_EN_PAGE_ALIGNEMENT_LABEL" data-presentation-controle="mise-alignement">
            <button
              v-for="alignement in ALIGNEMENTS_FIGURE"
              :key="alignement"
              type="button"
              class="choix-donnees__btn choix-donnees__btn--secondaire"
              :data-presentation-option="alignement"
              :title="FIGURE_MISE_EN_PAGE_ALIGNEMENT_ACTIONS[alignement]"
              :aria-label="FIGURE_MISE_EN_PAGE_ALIGNEMENT_ACTIONS[alignement]"
              :aria-pressed="alignementBrouillon === alignement"
              @click="alignementBrouillon = alignement"
            >
              <component :is="ICONES_ALIGNEMENT[alignement]" :size="16" aria-hidden="true" />
            </button>
          </div>
        </div>
        <div class="choix-donnees__detail-actions">
          <button
            type="button"
            class="choix-donnees__btn choix-donnees__btn--secondaire"
            data-presentation-reinitialiser
            @click="reinitialiserPresentationBrouillon"
          >{{ FIGURE_PRESENTATION_REINITIALISER_LABEL }}</button>
        </div>
      </div>
      <div v-else-if="id === 'style'" class="choix-donnees__presentation">
        <div v-if="clesStyleSection.includes('style-orientation')" class="choix-donnees__presentation-bloc">
          <p class="choix-donnees__label">{{ FIGURE_BARRES_ORIENTATION_LABEL }}</p>
          <div class="choix-donnees__detail-actions" role="group" :aria-label="FIGURE_BARRES_ORIENTATION_LABEL" data-presentation-controle="style-orientation">
            <button
              v-for="orientation in FIGURE_BAR_ORIENTATIONS"
              :key="orientation"
              type="button"
              class="choix-donnees__btn choix-donnees__btn--secondaire"
              :data-presentation-option="orientation"
              :title="FIGURE_STYLE_ORIENTATION_LABELS[orientation]"
              :aria-label="FIGURE_STYLE_ORIENTATION_LABELS[orientation]"
              :aria-pressed="etatStyleSection.orientation === orientation"
              @click="appliquerAuBrouillonActif((spec) => changerPartieBarres(spec, { orientation }))"
            >
              <component :is="ICONES_ORIENTATION[orientation]" :size="16" aria-hidden="true" />
            </button>
          </div>
        </div>
        <div v-if="clesStyleSection.includes('style-largeur')" class="choix-donnees__presentation-bloc">
          <p class="choix-donnees__label">{{ FIGURE_BARRES_LARGEUR_LABEL }}</p>
          <div class="choix-donnees__detail-actions" role="group" :aria-label="FIGURE_BARRES_LARGEUR_LABEL" data-presentation-controle="style-largeur">
            <button
              v-for="largeur in FIGURE_BAR_WIDTHS"
              :key="largeur"
              type="button"
              class="choix-donnees__btn choix-donnees__btn--secondaire"
              :data-presentation-option="largeur"
              :aria-pressed="etatStyleSection.largeurBarres === largeur"
              @click="appliquerAuBrouillonActif((spec) => changerPartieBarres(spec, { barWidth: largeur }))"
            >{{ FIGURE_STYLE_LARGEUR_LABELS[largeur] }}</button>
          </div>
        </div>
        <div v-if="clesStyleSection.includes('style-nom-source')" class="choix-donnees__presentation-bloc">
          <p class="choix-donnees__label">{{ FIGURE_STYLE_NOM_SOURCE_LABEL }}</p>
          <div class="choix-donnees__detail-actions" role="group" :aria-label="FIGURE_STYLE_NOM_SOURCE_LABEL" data-presentation-controle="style-nom-source">
            <button
              v-for="source in FIGURE_BAR_NAME_SOURCES"
              :key="source"
              type="button"
              class="choix-donnees__btn choix-donnees__btn--secondaire"
              :data-presentation-option="source"
              :aria-pressed="nomSourceStyleCourant === source"
              @click="choisirNomSourceStyle(source)"
            >{{ FIGURE_STYLE_SOURCE_LABELS[source] }}</button>
          </div>
        </div>
        <div v-if="clesStyleSection.includes('style-echelle-pourcent')" class="choix-donnees__presentation-bloc">
          <p class="choix-donnees__label">{{ FIGURE_BARRES_ECHELLE_POURCENT_LABEL }}</p>
          <div class="choix-donnees__detail-actions" role="group" :aria-label="FIGURE_BARRES_ECHELLE_POURCENT_LABEL" data-presentation-controle="style-echelle-pourcent">
            <button
              type="button"
              class="choix-donnees__btn choix-donnees__btn--secondaire"
              data-presentation-option="echelle-pourcent"
              :aria-pressed="etatStyleSection.percentScale"
              @click="appliquerAuBrouillonActif((spec) => changerPartieBarres(spec, { percentScale: !etatStyleSection.percentScale }))"
            >{{ FIGURE_BARRES_ECHELLE_POURCENT_LABEL }}</button>
          </div>
        </div>
        <p v-if="!clesStyleSection.length" class="choix-donnees__vide">{{ FIGURE_STYLE_AUCUN_REGLAGE_LABEL }}</p>
      </div>
      <div
        v-else-if="estSectionCatalogue(id)"
        class="choix-donnees__catalogue"
        @click.capture="activerSectionCatalogue(id)"
        @focusin.capture="activerSectionCatalogue(id)"
      >
        <div class="choix-donnees__catalogue-liste">
      <div v-if="mode !== 'variable' && activeEncoding === 'colour' && sourcesCouleur.length" class="choix-donnees__references" data-couleur-source-choix>
        <button
          v-for="source in sourcesCouleur"
          :key="source.par"
          type="button"
          class="choix-donnees__item"
          :data-couleur-source="source.par"
          :aria-pressed="source.actif"
          @click="choisirCouleurSource(source.par)"
        >
          <span class="choix-donnees__item-label">{{ source.label }}</span>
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

      <div
        v-if="selectionMultiple && selectionMultiple.nombre > 0"
        class="choix-donnees__selection"
        role="group"
        :aria-label="FIGURE_SELECTION_MULTIPLE_LABEL"
        :title="libelleSelection || undefined"
        data-selection-multiple-barre
      >
        <p class="choix-donnees__selection-compte" role="status">
          {{ figureSelectionNombreLabel(selectionMultiple.nombre) }}
          <span v-if="libelleSelectionHorsDefaut" class="choix-donnees__selection-noms">{{ libelleSelectionHorsDefaut }}</span>
        </p>
        <div class="choix-donnees__selection-actions">
          <button
            type="button"
            class="choix-donnees__btn choix-donnees__btn--secondaire"
            data-selection-vider
            @click="viderSelection"
          >{{ FIGURE_SELECTION_VIDER_LABEL }}</button>
          <button
            type="button"
            class="choix-donnees__btn choix-donnees__btn--principal"
            data-selection-ajouter
            @click="ajouterSelection"
          >{{ selectionMultiple.libelleAjouter() }}</button>
        </div>
      </div>

      <p v-if="retourAjoutRefuse" class="choix-donnees__selection-refus" role="status" data-refus-ajout>
        {{ retourAjoutRefuse }}
      </p>

      <div ref="listeCatalogue" class="choix-donnees__liste" :aria-label="FIGURE_INDICATEURS_LABEL" @click="surClicAilleursListe">
        <button
          v-if="activeEncoding && !isRequired(activeEncoding) && encodagesActifs[activeEncoding] && !(activeEncoding === 'colour' && couleurEstDefautMarque)"
          type="button"
          class="choix-donnees__item choix-donnees__item--aucune"
          @click="retirerEncodage(activeEncoding!)"
        >
          <span class="choix-donnees__item-label">{{ FIGURE_RETIRER_VARIABLE_LABEL }}</span>
        </button>
        <div v-for="group in groupesAffiches" :key="group.id" class="choix-donnees__groupe">
          <p class="choix-donnees__theme">{{ group.label }}</p>
          <ul class="choix-donnees__items">
            <li v-for="ligne in group.items" :key="ligne.hit.resource.resource_id" class="choix-donnees__ligne">
              <button
                type="button"
                class="choix-donnees__item"
                :class="{ 'choix-donnees__item--grise': Boolean(ligne.raisonLigne) }"
                :aria-pressed="selectionMultiple ? ligne.selectionne : selectedResourceId === ligne.hit.resource.resource_id"
                :disabled="Boolean(ligne.raisonLigne)"
                :title="ligne.raisonLigne ?? undefined"
                :data-ligne-cle="ligne.hit.resource.resource_id"
                @click="surClicLigne(ligne.hit, $event)"
                @dblclick="surDoubleClicLigne(ligne.hit)"
                @keydown="surToucheLigne(ligne.hit, $event)"
              >
                <span class="choix-donnees__item-label">{{ libelleHit(ligne.hit) }}</span>
                <span v-if="ligne.hit.matchedDetail" class="choix-donnees__item-detail">{{ ligne.hit.matchedDetail }}</span>
                <span v-if="ligne.raisonLigne" class="choix-donnees__item-raison">{{ ligne.raisonLigne }}</span>
                <span
                  v-else-if="ligne.raisonBascule"
                  class="choix-donnees__item-raison"
                  data-raison-bascule
                >{{ ligne.raisonBascule }}</span>
              </button>
              <button
                v-if="selectionMultiple"
                type="button"
                class="choix-donnees__bascule"
                data-selection-multiple
                :aria-pressed="ligne.selectionne"
                :aria-label="ligne.libelleBascule"
                :title="ligne.raisonBascule ?? undefined"
                :disabled="ligne.raisonBascule !== null"
                @click.stop="basculerLigne(ligne.hit)"
                @keydown="surToucheTick(ligne.hit, $event)"
              >
                <Check v-if="ligne.selectionne" :size="14" aria-hidden="true" />
                <Plus v-else :size="14" aria-hidden="true" />
              </button>
            </li>
          </ul>
        </div>
        <p v-if="!groupesAffiches.length" class="choix-donnees__vide">{{ FIGURE_AUCUN_INDICATEUR_TEXT }}</p>
      </div>
        </div>
        <div ref="detailCatalogue" class="choix-donnees__catalogue-detail">
      <template v-if="selectedResource">
        <div class="choix-donnees__resultat">
          <p class="choix-donnees__label">{{ FIGURE_RESULTAT_LABEL }}</p>
          <p class="choix-donnees__resultat-nom">{{ selectedLabel?.resourceLabel || selectedLabel?.coordinateLabels.join(' · ') }}</p>
          <p v-if="selectedLabel?.resourceLabel && selectedLabel?.coordinateLabels.length" class="choix-donnees__resultat-coords">{{ selectedLabel?.coordinateLabels.join(' · ') }}</p>
          <p class="choix-donnees__resultat-unite">{{ selectedLabel?.unit ?? FIGURE_SANS_UNITE_TEXT }}</p>
        </div>

        <div class="choix-donnees__details" @click.self="surClicAilleurs">
          <p class="choix-donnees__label">{{ FIGURE_DETAILS_LABEL }}</p>
          <p v-if="aideAxe" class="choix-donnees__axe-aide" data-aide-axe>{{ aideAxe }}</p>
          <p v-if="aideMulti" class="choix-donnees__axe-aide" data-aide-multi>{{ aideMulti }}</p>
          <div v-for="coord in (selectedResource.cellule?.coordinates ?? [])" :key="coord.name" class="choix-donnees__detail">
            <label v-if="!estCoordAxe(coord.name)" class="choix-donnees__detail-label" :for="`detail-filter-${id}-${coord.name}`">{{ celluleCoordinateName(selectedResource, coord.name) || FIGURE_DETAILS_LABEL }}</label>
            <span v-else class="choix-donnees__detail-label">{{ celluleCoordinateName(selectedResource, coord.name) || FIGURE_DETAILS_LABEL }}</span>
            <!-- Courbe (#1471) : la coordonnée d'axe est celle de la FIGURE, jamais une valeur par série. -->
            <template v-if="estCoordAxe(coord.name)">
              <p class="choix-donnees__axe" data-axe-serie>{{ texteCoordAxe(coord.name) }}</p>
            </template>
            <template v-else>
              <input
                :id="`detail-filter-${id}-${coord.name}`"
                v-model="detailFilters[coord.name]"
                class="choix-donnees__champ choix-donnees__champ--detail"
                type="search"
                autocomplete="off"
                :placeholder="celluleCoordinateName(selectedResource, coord.name) || FIGURE_DETAILS_LABEL"
              />
              <ul class="choix-donnees__valeurs" @click="surClicAilleursValeursListe(coord.name, $event)">
                <li v-for="v in detailValues(coord.name)" :key="v.value" class="choix-donnees__ligne-valeur">
                  <button
                    type="button"
                    class="choix-donnees__valeur"
                    :aria-pressed="estValeurChoisie(coord.name, v.value)"
                    :data-valeur-cle="v.value"
                    @click="surClicValeur(coord.name, v.value, $event)"
                    @dblclick="surDoubleClicValeur(coord.name, v.value)"
                    @keydown="surToucheValeur(coord.name, v.value, $event)"
                  >{{ celluleCoordinateLabel(selectedResource, coord.name, v.value) }}</button>
                  <button
                    v-if="selectionMultiple"
                    type="button"
                    class="choix-donnees__bascule"
                    data-selection-valeur
                    :aria-pressed="estValeurChoisie(coord.name, v.value)"
                    :aria-label="estValeurChoisie(coord.name, v.value)
                      ? figureDeselectionnerLabel(celluleCoordinateLabel(selectedResource, coord.name, v.value))
                      : figureSelectionnerLabel(celluleCoordinateLabel(selectedResource, coord.name, v.value))"
                    :title="estValeurChoisie(coord.name, v.value)
                      ? figureDeselectionnerLabel(celluleCoordinateLabel(selectedResource, coord.name, v.value))
                      : figureSelectionnerLabel(celluleCoordinateLabel(selectedResource, coord.name, v.value))"
                    @click.stop="setCoord(coord.name, v.value)"
                  >
                    <Check v-if="estValeurChoisie(coord.name, v.value)" :size="14" aria-hidden="true" />
                    <Plus v-else :size="14" aria-hidden="true" />
                  </button>
                </li>
              </ul>
              </template>
            <button
              v-if="peutChoisirAxe(coord.name)"
              type="button"
              class="choix-donnees__valeur choix-donnees__valeur--axe"
              :data-choisir-axe="coord.name"
              @click="choisirAxeCourbe(coord.name)"
            >{{ libelleChoisirAxe }}</button>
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
        <!-- Le « comment » des Couleurs (#1666) : la section Couleur unique porte
             le catalogue (« quoi ») ci-dessus et ces réglages (palette,
             dégradé, couleurs par catégorie) en dessous, sur le même brouillon. -->
        <div v-if="id === 'colour' && rangeesCouleursSection.length" class="choix-donnees__presentation">
          <div v-for="rangee in rangeesCouleursSection" :key="rangee" class="choix-donnees__presentation-bloc">
            <p class="choix-donnees__label">{{ libelleRangeeCouleurs(rangee) }} — {{ resumeRangeeCouleurs(rangee) }}</p>
            <CouleursPresentationFigure
              :row="rangee"
              :spec="brouillonLecture"
              :figure-mark-color="contexteCouleursSection.markColor ?? null"
              :figure-categories="contexteCouleursSection.categories"
              :figure-colour-type="contexteCouleursSection.colourType"
              :figure-colour-domain="domaineCouleursSection"
              :focus-categorie="focusCategorieCouleurs"
              @set-figure-mark-color="definirCouleurMarqueBrouillon"
              @set-figure-category-color="definirCouleurCategorieBrouillon"
              @set-figure-colours="definirCouleursBrouillon"
              @ouvrir-categorie="(cle: string) => { focusCategorieCouleurs = cle }"
            />
          </div>
        </div>
      </div>
    </template>

    <template #pied>
      <p v-if="validationReason" class="choix-donnees__raison" role="status">{{ validationReason }}</p>
      <div class="choix-donnees__actions">
        <button v-if="peutChoisirFigureNue" type="button" class="choix-donnees__btn choix-donnees__btn--secondaire" data-figure-nue :aria-pressed="figureNue" @click="figureNue = !figureNue">{{ FIGURE_NUE_LABEL }}</button>
        <button type="button" class="choix-donnees__btn choix-donnees__btn--secondaire" @click="onCancel">{{ ANNULER_LABEL }}</button>
        <button type="button" class="choix-donnees__btn choix-donnees__btn--principal" :disabled="!canValidate" @click="validate">{{ FIGURE_VALIDER_LABEL }}</button>
      </div>
    </template>
  </SqueletteDialogueFigure>
</template>

