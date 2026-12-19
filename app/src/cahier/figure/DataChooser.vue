<script setup lang="ts">
/**
 * Choix des données d'une Figure (#1327, #1556).
 *
 * Un seul choix pour toute la figure : type, puis les onglets partagés
 * (Données / Filtre / Territoire(s) / Couleur). Le parcours de sélection de
 * chaque marque vit dans son panneau (`PanneauNuage`, `PanneauBarres`,
 * `PanneauCourbe`) ; ce composant n'est que l'hôte : le sélecteur de type, le
 * brouillon actif, les onglets partagés, le commit unique au « Valider » et la
 * recherche partagée du catalogue. Le choix n'entre dans le document qu'au
 * « Valider ».
 */
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { Check, Plus } from 'lucide-vue-next'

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
  FIGURE_SECTION_DONNEES_LABEL, FIGURE_THEME_AUTRES_LABEL, FIGURE_TYPE_LABEL,
  FIGURE_SANS_UNITE_TEXT, FIGURE_SUIVANT_LABEL, FIGURE_VALIDER_LABEL, figureManqueLabel,
  figureReferenceIndisponiblePourNiveauxText,
  FIGURE_FILTRE_AUCUN_LABEL, FIGURE_FILTRE_EXPRESSION_MAX_LENGTH,
  FIGURE_SELECTION_MULTIPLE_LABEL, FIGURE_SELECTION_VIDER_LABEL,
  figureDeselectionnerLabel, figureSelectionNombreLabel, figureSelectionnerLabel,
} from '@/cahier/content'
import { NOMS_THEMES } from '@/fiche/onglets'
import { THEMES_CANONIQUES } from '@/payload/types'
import { NOMS_TYPES } from '@/fiche/onglets'
import { matchesText } from './search'
import { niveauAutorise, type FigureDiscoveryResource } from './discovery'
import { FIGURE_PREREGLAGES, type FigurePrereglage } from './prereglages'
import type {
  CahierFigureSpec, FigureBarsSpec, FigureCell, FigureColourSource, FigureCourbeSpec, FigureEncoding,
  FigureLevel, FigureMark,
} from './types'
import type { FigureAnneauSpec } from './anneau/types'
import { FIGURE_ENCODINGS, FIGURE_LEVELS } from './types'
import { ATTRIBUTS_REFERENCE, attributDisponiblePourNiveaux, attributPorteParReference, attributReference } from './referencesCouleur'
import { descripteurMarqueOptionnel, descripteurMarqueParDefaut, descripteursMarques } from './operations/registreMarques'
import {
  definirEncodage, definirFiltreFigure, definirNiveau, reporterVersMarque, retirerEncodage as retirerEncodageSpec,
} from './operations'
import { composeFigure, type FigureModel } from './grammar'
import FiltreEditor from './filtre/FiltreEditor.vue'
import OngletsDonnees, { type OngletDonnee } from './OngletsDonnees.vue'
import OngletTerritoire from './territoire/OngletTerritoire.vue'
import {
  texteAppercuFiltre, verbaliserFiltre, type FiltreSpecData,
} from './core/filtre'
import { estChoixSourceCouleur, estReferenceCouleur } from './core/source'
import {
  copieFiltre, erreurExpressionDeFiltre, filtreVide, partieAnneauVide, partieBarsVide, partieCourbeVide,
} from './panneaux'
import { MODES_TERRITOIRE, type ModeTerritoire } from './core/territoireOnglet'
import { PANNEAUX, type IdPanneau } from './panneaux/registre'
import { SANS_MODIFS, type ControleurPanneau, type EnvironnementPanneau, type SelectionMultiplePanneau } from './panneaux'
import './toile/toile.css'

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

/** Écrit le brouillon actif via une opération nommée (jamais de mutation directe). */
function appliquerAuBrouillonActif(operation: (spec: CahierFigureSpec) => CahierFigureSpec): void {
  const marque = marqueActive.value
  brouillons.value = { ...brouillons.value, [marque]: operation(brouillons.value[marque]) }
}

const activeEncoding = ref<FigureEncoding | null>(null)
/** Le brouillon du filtre de population (#1089 revue) : rien n'entre dans le document avant Valider. */
const draftFiltre = ref<FiltreSpecData>(filtreVide())
const onglet = ref<'donnees' | 'filtre' | 'territoire'>('donnees')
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
function isPhone() { return typeof window !== 'undefined' && window.matchMedia('(max-width: 760px)').matches }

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
  const active = erreurExpressionDeFiltre(draftFiltre.value)
  if (active) return active
  return controleurActif.value.erreurFiltreSupplementaire?.() ?? null
}

/** Le brouillon du filtre de la figure : celui du panneau (portée segments) ou le buffer courant. */
function filtreFigureActif(): FiltreSpecData {
  return controleurActif.value.filtreFigure?.() ?? draftFiltre.value
}

/** Commit le buffer de filtre dans le brouillon actif (figure, puis segments du panneau actif). */
function commettreBufferFiltreDansBrouillon(): void {
  // Un filtre invalide ne doit jamais atteindre le brouillon (ADR-0058 / #1538).
  if (erreurExpressionFiltre()) return
  const filtreFigure = filtreFigureActif()
  appliquerAuBrouillonActif((spec) => {
    const next = definirFiltreFigure(spec, filtreFigure)
    return controleurActif.value.appliquerFiltresSegments?.(next) ?? next
  })
}

/** Le brouillon du filtre de figure tel que l'onglet Territoire(s) doit le compter. */
const filtreFigureTerritoire = computed<FiltreSpecData>(() => copieFiltre(filtreFigureActif()))
/** Le filtre effectif de chaque segment (Barres) pour l'aperçu du dialogue Développer. */
const filtresSegmentsTerritoire = computed<Record<string, FiltreSpecData>>(() =>
  controleurActif.value.filtresSegmentsTerritoire?.() ?? {})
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
  spec = definirFiltreFigure(spec, filtreFigureActif())
  return controleurActif.value.appliquerApercu?.(spec) ?? spec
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
  const special = controleurActif.value.apercuFiltre?.(modele, brouillonApercu.value)
  if (special !== undefined) return special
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
  mode: panelActif.value,
  discovery: props.discovery,
  reference: props.reference,
  cohorts: draftCohorts.value,
  chargement: valeursChargement.value,
  apercu: apercuFiltreBrouillon.value,
  territoire: props.territoire,
}))

const ongletsActifs = computed<readonly OngletDonnee[]>(() => controleurActif.value.onglets)
const ariaLabelOnglets = computed<string | undefined>(() => controleurActif.value.ariaLabelOnglets)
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
const cibleGroupeTerritoire = computed<string | null>(() => controleurActif.value.cibleGroupe?.() ?? null)
const cibleNouvelleTerritoire = computed<boolean>(() => controleurActif.value.cibleNouvelle?.() ?? false)
const sourcesCouleur = computed(() => controleurActif.value.sourcesCouleur ?? [])
const couleurEstDefautMarque = computed(() => controleurActif.value.couleurEstDefaut ?? false)
const panneauComposantActif = computed(() => PANNEAUX[panelActif.value].composant)

function surOnglet(id: string): void {
  controleurActif.value.surOnglet(id)
}
function surDraftFiltre(next: FiltreSpecData): void {
  draftFiltre.value = next
  controleurActif.value.surDraftFiltre?.(next)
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
function surCiblerGroupe(groupeId: string): void {
  controleurActif.value.definirCibleGroupe?.(groupeId)
}
function surCiblerNouvelle(): void {
  controleurActif.value.definirCibleNouvelle?.()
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

/** Le message de retour d'un ajout refusé par le panneau (ex. groupe d'anneaux plein). */
const retourAjoutRefuse = computed<string | null>(() => (selectionMultiple.value && selectionMultiple.value.nombre > 0
  ? (controleurActif.value.retourAjoutRefuse?.() ?? null)
  : null))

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
  return controleurActif.value.estCompletPourValider(specBrouillonActif())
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
    if (!(controleurActif.value.selectionPendanteComplete?.() ?? false)) return raisonVide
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
  // Le buffer de filtre est de l'UI : commit unique dans le brouillon au moment de Valider.
  if (erreurExpressionFiltre()) return
  if (selectionCouleurIncomplet.value) return
  controleurActif.value.commettreAvantValider()
  commettreBufferFiltreDansBrouillon()
  const draft = brouillons.value[marqueActive.value]
  if (!controleurActif.value.estCompletPourValider(draft)) return
  emit('save', draft)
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
    draftFiltre.value = copieFiltre(filtreCourant)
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
  draftFiltre: () => draftFiltre.value,
  setDraftFiltre: (f) => { draftFiltre.value = f },
  appliquerAuBrouillon: (op) => appliquerAuBrouillonActif(op),
  resetDetail: () => resetDetail(),
  selectEncoding: (enc) => selectEncoding(enc),
  nextEncoding: (enc) => nextEncoding(enc),
  nextRequiredEmpty: (enc) => nextRequiredEmpty(enc),
  applyCurrentToEncoding: () => applyCurrentToEncoding(),
  chargerEncodageDansDetail: (enc) => loadEncodingIntoDetail(enc),
  isPhone: () => isPhone(),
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

  // Mode variable (#1369 r18) : une seule Cellule, aucun type ni encodage montré.
  if (props.mode === 'variable') {
    const pVariable = props.prereglages.find((p) => p.mark === MARQUE_DEFAUT) ?? prereglagePourMarque(MARQUE_DEFAUT)
    let draftVariable = brouillonVidePour(pVariable, props.level)
    if (props.initiale) draftVariable = definirEncodage(draftVariable, 'colour', props.initiale)
    brouillons.value = { ...brouillons.value, [MARQUE_DEFAUT]: draftVariable }
    marqueActive.value = MARQUE_DEFAUT
    draftFiltre.value = filtreVide()
    onglet.value = 'donnees'
    activeEncoding.value = 'colour'
    resetDetail()
    loadEncodingIntoDetail('colour')
    return
  }

  draftFiltre.value = props.spec?.filtre ? copieFiltre(props.spec.filtre) : filtreVide()
  for (const c of controleurs.values()) c.synchroniserFiltreFigure?.(copieFiltre(draftFiltre.value))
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
    JSON.stringify(brouillonActif.value), JSON.stringify(draftFiltre.value), JSON.stringify(Object.fromEntries(
      Object.entries(encodagesActifs.value).map(([enc, cell]) => [enc, cell && 'resource' in cell ? cell : null]),
    )), niveauActif.value, props.open,
    controleurActif.value.signatureApercu?.() ?? '',
  ] as const,
  () => { if (props.open && props.mode === 'figure') programmerApercu() },
)

watch(() => props.open, (open) => {
  if (open) initFromProps()
  else annulerClicDiffere()
}, { immediate: true })
</script>

<template>
  <div
    v-if="open"
    class="choix-donnees"
    role="dialog"
    aria-modal="true"
    :aria-label="FIGURE_SECTION_DONNEES_LABEL"
    @click.capture="annulerClicDiffere"
    @input.capture="annulerClicDiffere"
    @keydown.capture="annulerClicDiffere"
    @click.self="surClicAilleurs"
  >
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
        v-if="mode !== 'variable'"
        :onglets="ongletsActifs"
        :aria-label="ariaLabelOnglets"
        @select="surOnglet"
        @retirer="(id: string) => retirerEncodage(id as FigureEncoding)"
      />

      <label v-if="niveauVisible && mode !== 'variable'" class="choix-donnees__niveau">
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

    <div v-else class="choix-donnees__corps" @click.self="surClicAilleurs">
      <component
        :is="panneauComposantActif"
        :controleur="controleurActif"
        :brouillon="brouillonActif"
        :modele="modeleBrouillon"
        :discovery="props.discovery"
        :reference="props.reference"
        :territoire="props.territoire"
        :loading="valeursChargement"
        :active-encoding="activeEncoding"
        :onglet="onglet"
        :cohorts="draftCohorts"
      />
      <template v-if="onglet === 'filtre' && mode === 'figure'">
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
      <template v-else-if="onglet === 'territoire' && mode === 'figure' && modeTerritoireActif !== null && (descActif?.aTerritoire ?? false)">
        <OngletTerritoire
          class="choix-donnees__territoire"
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
          :filtre-courant="draftFiltre"
          :filtre-resume="resumeFiltrePortee"
          :contexte-filtre="contexteFiltreTerritoire"
          :loading="valeursChargement"
          :cellule-courante="celluleCouranteTerritoire"
          :cible-groupe="cibleGroupeTerritoire"
          :cible-nouvelle="cibleNouvelleTerritoire"
          @update:bars="surBars"
          @update:courbe="surCourbe"
          @update:anneau="surAnneau"
          @maj-filtre="surDraftFiltre"
          @maj-portee-filtre="surSelectionTerritoireFiltre"
          @cibler-groupe="surCiblerGroupe"
          @cibler-nouvelle="surCiblerNouvelle"
        />
      </template>
      <div v-else-if="isInsertStart" class="choix-donnees__debut">
        <p class="choix-donnees__debut-texte">{{ prereglage.description }}</p>
        <button type="button" class="choix-donnees__btn choix-donnees__btn--principal" @click="startInsert">{{ FIGURE_CHOISIR_LABEL }}</button>
      </div>

      <template v-else>
        <div class="choix-donnees__gauche" :class="{ 'choix-donnees__pane--hidden-mobile': mobileStep === 'details' }" @click.self="surClicAilleurs">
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
            <p v-if="retourAjoutRefuse" class="choix-donnees__selection-refus" role="status" data-refus-ajout>
              {{ retourAjoutRefuse }}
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

          <div ref="listeCatalogue" class="choix-donnees__liste" :aria-label="FIGURE_INDICATEURS_LABEL" @click.self="surClicAilleurs">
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
              <ul class="choix-donnees__items" @click.self="surClicAilleurs">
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

        <div class="choix-donnees__droite" :class="{ 'choix-donnees__pane--hidden-mobile': mobileStep === 'list' }" @click.self="surClicAilleurs">
          <button v-if="isPhone()" type="button" class="choix-donnees__back" @click="mobileStep = 'list'">← {{ FIGURE_INDICATEUR_LABEL }}</button>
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
                <label v-if="!estCoordAxe(coord.name)" class="choix-donnees__detail-label" :for="`detail-filter-${coord.name}`">{{ celluleCoordinateName(selectedResource, coord.name) || FIGURE_DETAILS_LABEL }}</label>
                <span v-else class="choix-donnees__detail-label">{{ celluleCoordinateName(selectedResource, coord.name) || FIGURE_DETAILS_LABEL }}</span>
                <!-- Courbe (#1471) : la coordonnée d'axe est celle de la FIGURE, jamais une valeur par série. -->
                <template v-if="estCoordAxe(coord.name)">
                  <p class="choix-donnees__axe" data-axe-serie>{{ texteCoordAxe(coord.name) }}</p>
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
                  <ul class="choix-donnees__valeurs" @click.self="surClicAilleursValeurs(coord.name)">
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
.choix-donnees__niveau { display: inline-grid; gap: 2px; justify-self: start; font: var(--type-figure-label); color: var(--text-secondary); }
.choix-donnees__niveau select { min-height: 2rem; padding: 0.2rem 0.4rem; border: 1px solid color-mix(in srgb, var(--cahier-default) 30%, transparent); background: transparent; color: var(--cahier-default); font: 500 0.9rem/1.3 var(--font-body); }
.choix-donnees__corps { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: var(--space-4); min-width: 0; min-height: 0; overflow-y: auto; overflow-x: hidden; align-items: start; }
.choix-donnees__etat { min-height: 0; overflow-y: auto; }
.choix-donnees__gauche, .choix-donnees__droite { min-width: 0; display: grid; gap: var(--space-3); }
.choix-donnees__references { display: grid; gap: 4px; }
.choix-donnees__champ { box-sizing: border-box; width: 100%; min-height: 2.4rem; padding: 0.4rem 0.55rem; border: 1px solid color-mix(in srgb, var(--cahier-default) 30%, transparent); background: transparent; color: inherit; font: 400 0.95rem/1.35 var(--font-body); }
.choix-donnees__champ--detail { min-height: 2rem; font-size: 0.85rem; }
.choix-donnees__liste { max-height: 360px; overflow: auto; border-top: 1px solid var(--red-soft); padding-top: 4px; }
.choix-donnees__selection { display: grid; gap: 6px; padding: 0.4rem 0.5rem; border: 1px solid color-mix(in srgb, var(--red) 35%, transparent); min-width: 0; }
.choix-donnees__selection-compte { margin: 0; font: 600 0.85rem/1.3 var(--font-body); }
.choix-donnees__selection-noms { display: block; margin-top: 2px; color: var(--text-secondary); font: var(--type-figure-legend); }
.choix-donnees__selection-refus { margin: 0; color: var(--red); font: var(--type-figure-legend); }
.choix-donnees__selection-actions { display: flex; flex-wrap: wrap; gap: 6px; }
.choix-donnees__ligne { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: stretch; }
.choix-donnees__bascule { width: 2.2rem; min-height: 2rem; border: 0; border-bottom: 1px solid var(--red-soft); background: transparent; color: var(--text-secondary); cursor: pointer; display: inline-flex; align-items: center; justify-content: center; }
.choix-donnees__bascule:hover, .choix-donnees__bascule:focus-visible { background: color-mix(in srgb, var(--ink) 5%, transparent); }
.choix-donnees__bascule[aria-pressed="true"] { background: color-mix(in srgb, var(--red) 8%, transparent); color: var(--red); }
.choix-donnees__bascule:disabled { opacity: 0.45; cursor: not-allowed; }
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
.choix-donnees__ligne-valeur { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: stretch; }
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
