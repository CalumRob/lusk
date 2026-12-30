<script setup lang="ts">
/**
 * L'onglet Territoire(s) des Barres, des Courbes et de l'Anneau (#1488,
 * #1575) : la toile et sa liste sélectionnent des segments (Barres), des séries
 * (Courbe) ou des parts (Anneau) par clics basculants ; le panneau règle leur
 * rattachement collectif via le menu partagé, développe un rattachement
 * au-dessus de la commune dans un dialogue d'aperçu, ou replie un générateur
 * sur sa source unique.
 *
 * Aucune écriture avant « Valider » : tout passe par les ops du brouillon ;
 * le dialogue ne charge rien et « Annuler » n'écrit rien.
 */
import { computed, nextTick, ref, watch } from 'vue'

import type { Territoire } from '@/payload/types'
import type { AdmittedCohort } from '@/atelier/types'
import {
  ANNULER_LABEL,
  FIGURE_TERRITOIRE_ALPHA_LABEL,
  FIGURE_TERRITOIRE_ALPHA_MIXTE_PLACEHOLDER,
  FIGURE_TERRITOIRE_ALPHA_PLUSIEURS_VALEURS_LABEL,
  FIGURE_TERRITOIRE_ALPHA_UNITE_LABEL,
  FIGURE_TERRITOIRE_AUCUN_RETENU_TEXT,
  FIGURE_TERRITOIRE_AVERTISSEMENT_CRENEAU_TEXT,
  FIGURE_TERRITOIRE_CANVAS_AIDE_TEXT,
  FIGURE_TERRITOIRE_CHOISIR_LABEL,
  FIGURE_TERRITOIRE_CONFIRMER_LABEL,
  FIGURE_TERRITOIRE_DEVELOPPER_INDISPONIBLE_TEXT,
  FIGURE_TERRITOIRE_DEVELOPPER_LABEL,
  FIGURE_TERRITOIRE_DIALOGUE_LABEL,
  FIGURE_TERRITOIRE_FILTRE_FIGURE_LABEL,
  FIGURE_TERRITOIRE_FILTRE_FIGURE_SCOPE_LABEL,
  FIGURE_TERRITOIRE_FILTRE_VIDE_TEXT,
  FIGURE_TERRITOIRE_LISTE_SEGMENTS_LABEL,
  FIGURE_TERRITOIRE_LISTE_SERIES_LABEL,
  FIGURE_TERRITOIRE_NIVEAU_LABEL,
  FIGURE_TERRITOIRE_PANNEAU_LABEL,
  FIGURE_TERRITOIRE_PANNEAU_VIDE_TEXT,
  FIGURE_TERRITOIRE_PLACEMENT_DANS_GROUPE_LABEL,
  FIGURE_TERRITOIRE_PLACEMENT_LABEL,
  FIGURE_TERRITOIRE_PLACEMENT_NOUVEAUX_GROUPES_LABEL,
  FIGURE_TERRITOIRE_REPLIER_LABEL,
  FIGURE_TERRITOIRE_SEUIL_BARRES_FIGURE,
  FIGURE_TERRITOIRE_SEUIL_MEMBRES_CRENEAU,
  PLURIELS_NIVEAUX,
  figureFiltreRetenusLabel,
  figureBarresSousBarreLabel,
  figureTerritoireAvertissementTotalLabel,
  figureTerritoireCahierLabel,
  figureTerritoireFiltreSegmentLabel,
  figureTerritoireFiltreSegmentScopeLabel,
  figureTerritoireFiltreSegmentsScopeLabel,
  figureTerritoireGroupeCompteLabel,
  figureTerritoireListePartsLabel,
  figureTerritoireMotifBloqueLabel,
  figureTerritoirePileRepliqueeLabel,
  figureTerritoireSelectionPartsLabel,
  figureTerritoireSelectionSegmentsLabel,
  figureTerritoireSelectionSeriesLabel,
  figureTerritoireSourceLabel,
  figureTerritoireSourcesLabel,
} from '@/cahier/content'
import type { FigureDiscoveryResource } from '@/cahier/figure/discovery'
import { resoudreFiltre, type FiltreSpecData } from '@/cahier/figure/core/filtre'
import { expressionDepuisFiltreResolu, resoudrePartBarres, type ListeConditionsCahier, type UtilisationCondition } from '@/cahier/conditions/listeCahier'
import { alphaEffectif, FIGURE_ALPHA_DEFAUT } from '@/cahier/figure/core/alpha'
import { indexCohorts } from '@/cahier/figure/core/cohortes'
import {
  compterMembresGenerateur, deployerBarres, libelleTerritoireBinding, memeSourceTerritoire, sourceDeBinding,
} from '@/cahier/figure/core/generateur'
import { nomBarreEcrite } from '@/cahier/figure/core/noms'
import {
  assignerAlphaAnneau,
  assignerAlphaSegments,
  assignerAlphaSeries,
  assignerTerritoireAnneau,
  assignerTerritoireSegments,
  assignerTerritoireSeries,
  cibleAnneauDepuisModele,
  cibleModeleDepuisSegment,
  cibleSerieDepuisModele,
  compterNiveauGenerateur,
  developperPartsAnneau,
  developperSegments,
  developperSeries,
  filtreEffectif,
  grouperCiblesDialogue,
  listerCiblesAnneau,
  listerCiblesSegments,
  listerCiblesSeries,
  niveauCourantGenerateurs,
  nomTerritoireSource,
  parserCibleSegment,
  placementCourantGenerateurs,
  replierPartsAnneau,
  replierSegments,
  replierSeries,
  selectionModeleDepuisAnneau,
  selectionModeleDepuisSegments,
  selectionModeleDepuisSeries,
  sourceResolueAuDessusCommune,
  niveauxSousSource,
  type CiblePartAnneau,
  type CibleSegment,
  type CibleTerritoire,
  type ModeTerritoire,
} from '@/cahier/figure/core/territoireOnglet'
import { cleCibleSegment, idBarre, idGroupe, sousBarres } from '@/cahier/figure/barres/types'
import type {
  FigureBarPlacement, FigureBarsModel, FigureBarsSpec, FigureTerritoryBinding, FigureTerritorySource,
} from '@/cahier/figure/barres/types'
import {
  appliquerFiltreSegments, definirAlphaSegment, definirTerritoire, definirTerritoireBarres,
} from '@/cahier/figure/barres/brouillon'
import type { FigureCell, FigureLevel } from '@/cahier/figure/types'
import type { FigureCourbeModel, FigureCourbeSpec } from '@/cahier/figure/courbe/types'
import {
  type FigureAnneauModel, type FigureAnneauRing, type FigureAnneauSpec,
} from '@/cahier/figure/anneau/types'
import {
  anneauxPlats, clePartAnneau, definirAlphaPart, definirTerritoirePart, definirTourComplet,
  idGroupeAnneau, nomGroupeAnneau, parserClePartAnneau,
} from '@/cahier/figure/anneau/brouillon'
import { figureAnneauLabel } from '@/cahier/content'
import { memeTerritoireBinding } from '@/cahier/figure/core/segment'
import type { LigneTerritoireItem } from './types'
import '../toile/toile.css'
import EnteteGroupeTerritoire from './EnteteGroupeTerritoire.vue'
import LigneTerritoire from './LigneTerritoire.vue'
import ControlesCercleComplet from '../anneau/ControlesCercleComplet.vue'
import MenuTerritoire from '@/cahier/MenuTerritoire.vue'
import FiltreEditor from '@/cahier/figure/filtre/FiltreEditor.vue'
import CahierBarChart from '@/cahier/figure/marks/CahierBarChart.vue'
import CahierLineChart from '@/cahier/figure/marks/CahierLineChart.vue'
import CahierAnneauChart from '@/cahier/figure/anneau/CahierAnneauChart.vue'
import CahierDialog from '@/fiche/prototype/CahierDialog.vue'

const props = withDefaults(defineProps<{
  mode: ModeTerritoire
  bars: FigureBarsSpec
  courbe: FigureCourbeSpec
  anneau: FigureAnneauSpec
  modeleBarres: FigureBarsModel | null
  modeleCourbe: FigureCourbeModel | null
  modeleAnneau: FigureAnneauModel | null
  reference: readonly Territoire[]
  cahier: Territoire | null
  discovery: readonly FigureDiscoveryResource[]
  cohorts: readonly AdmittedCohort[]
  filtreFigure: FiltreSpecData | null
  /** Filtres effectifs par SEGMENT écrit, clé `barId::rang` (#1488). */
  filtresSegments: Readonly<Record<string, FiltreSpecData>>
  /** L'expression du brouillon de filtre de la portée courante, possédée par DataChooser (#1654). */
  expressionCourante: string
  /** La liste des Conditions du Cahier en brouillon (#1654). */
  conditionsDuCahier: ListeConditionsCahier
  /** Les utilisations stockées des lettres (#1654). */
  utilisationsConditions?: Readonly<Record<string, readonly UtilisationCondition[]>>
  /** Verbalisation du filtre actif de la portée courante, ou null. */
  filtreResume: string | null
  /** Le contexte FiltreEditor partagé avec l'onglet Filtre (mêmes données, même moteur). */
  contexteFiltre: {
    niveauLignes: FigureLevel
    niveauSegment: FigureLevel | null
    territoiresSegments: readonly Territoire[]
    mode: 'barres' | 'courbe' | 'nuage' | 'anneau'
    discovery: readonly FigureDiscoveryResource[]
    reference: readonly Territoire[]
    cohorts: readonly AdmittedCohort[]
    chargement: boolean
    apercu: string | null
    territoire: Territoire | null
    conditionsDuCahier?: ListeConditionsCahier
    utilisations?: Readonly<Record<string, readonly UtilisationCondition[]>>
  }
  loading: boolean
  /** La Cellule de l'indicateur choisi dans le catalogue, pour « Utiliser l'indicateur choisi ». */
  celluleCourante?: FigureCell | null
}>(), {
  celluleCourante: null,
})

const emit = defineEmits<{
  'update:bars': [spec: FigureBarsSpec]
  'update:courbe': [spec: FigureCourbeSpec]
  'update:anneau': [spec: FigureAnneauSpec]
  'maj-filtre': [expression: string]
  'maj-conditions': [liste: ListeConditionsCahier]
  /** La Condition dont le détail est ouvert : l'hôte lit sa Cellule même hors expression. */
  'selection-filtre': [lettre: string | null]
  'maj-portee-filtre': [clesSegments: string[]]
}>()

/* --------------------------------------------------- sélection */

const cibles = computed<CibleTerritoire[]>(() => {
  if (props.mode === 'barres') return listerCiblesSegments(props.bars, props.discovery)
  if (props.mode === 'anneau') return listerCiblesAnneau(props.anneau, props.discovery)
  return listerCiblesSeries(props.courbe, props.discovery, props.modeleCourbe)
})

const selection = ref<string[]>([])

function basculerCible(cle: string): void {
  const ensemble = new Set(selection.value)
  if (ensemble.has(cle)) ensemble.delete(cle)
  else ensemble.add(cle)
  selection.value = cibles.value.map((cible) => cible.key).filter((candidate) => ensemble.has(candidate))
}

const ciblesChoisies = computed(() => cibles.value.filter((cible) => selection.value.includes(cible.key)))

function libelleCible(cible: CibleTerritoire): string {
  return libelleTerritoireBinding(cible.binding, props.reference)
}

const ciblesSegmentsChoisies = computed<CibleSegment[]>(() => (props.mode === 'barres'
  ? selection.value.map(parserCibleSegment).filter((cible): cible is CibleSegment => cible !== null)
  : []))

const ciblesAnneauAffichees = computed(() => (props.mode === 'anneau'
  ? listerCiblesAnneau(props.anneau, props.discovery)
  : []))

const ciblesAnneauChoisies = computed<CiblePartAnneau[]>(() => ciblesAnneauAffichees.value
  .filter((cible) => selection.value.includes(cible.key)))

/* --------------------------------------------------- lignes partagées Barres / Anneau (#1581) */

interface LigneTerritoireVue {
  id: string
  titre: string
  items: LigneTerritoireItem[]
  bindingCommun: FigureTerritoryBinding | null
  alphaCommun: number | null
  attributsLigne: Record<string, string>
  attributsMenuLigne: Record<string, string>
  attributsAlphaLigne: Record<string, string>
  anneauSpec?: FigureAnneauRing
}

interface GroupeLignesTerritoire {
  id: string
  nom: string
  lignes: LigneTerritoireVue[]
}

function bindingCommunDe(items: readonly LigneTerritoireItem[]): FigureTerritoryBinding | null {
  if (!items.length) return null
  const premier = items[0]!.binding
  return items.every((item) => memeTerritoireBinding(item.binding, premier)) ? premier : null
}

function alphaCommunDe(items: readonly LigneTerritoireItem[]): number | null {
  if (!items.length) return FIGURE_ALPHA_DEFAUT
  const valeurs = items.map((item) => alphaEffectif(item.alpha))
  return valeurs.every((valeur) => valeur === valeurs[0]) ? valeurs[0]! : null
}

function ligneVue(
  id: string,
  titre: string,
  items: LigneTerritoireItem[],
  marque: 'barre' | 'anneau',
  anneauSpec?: FigureAnneauRing,
): LigneTerritoireVue {
  return {
    id,
    titre,
    items,
    bindingCommun: bindingCommunDe(items),
    alphaCommun: alphaCommunDe(items),
    attributsLigne: { 'data-territoire-ligne': id, 'data-ligne-marque': marque },
    attributsMenuLigne: { 'data-territoire-ligne-menu': id },
    attributsAlphaLigne: { 'data-alpha-ligne': id },
    ...(anneauSpec ? { anneauSpec } : {}),
  }
}

const lignesBarres = computed<GroupeLignesTerritoire[]>(() => {
  if (props.mode !== 'barres') return []
  const parId = new Map(cibles.value.map((cible) => [cible.key, cible]))
  const groupes = new Map<string, GroupeLignesTerritoire>()
  for (const sous of sousBarres(props.bars)) {
    const barId = idBarre(sous.barre, sous.indexPlat)
    const groupeId = idGroupe(sous.groupe, sous.indexGroupe)
    let entree = groupes.get(groupeId)
    if (!entree) {
      const nom = props.modeleBarres?.groupes?.find((groupe) => groupe.id === groupeId)?.name
        ?? sous.groupe.libelle?.trim()
        ?? figureBarresSousBarreLabel(sous.indexGroupe + 1)
      entree = {
        id: groupeId,
        nom,
        lignes: [],
      }
      groupes.set(groupeId, entree)
    }
    const items: LigneTerritoireItem[] = sous.barre.segments.map((segment, segmentIndex) => {
      const key = cleCibleSegment(barId, segmentIndex)
      return {
        key,
        label: parId.get(key)?.label ?? '',
        binding: segment.territory,
        ...(segment.alpha !== undefined ? { alpha: segment.alpha } : {}),
      }
    })
    entree.lignes.push(ligneVue(barId, libelleSousBarre(barId), items, 'barre'))
  }
  return [...groupes.values()]
})

const lignesAnneau = computed<GroupeLignesTerritoire[]>(() => {
  if (props.mode !== 'anneau') return []
  const parId = new Map(cibles.value.map((cible) => [cible.key, cible]))
  const groupes: GroupeLignesTerritoire[] = []
  const parGroupe = new Map<string, GroupeLignesTerritoire>()
  props.anneau.groupes.forEach((groupe, indexGroupe) => {
    const groupeId = idGroupeAnneau(groupe, indexGroupe)
    const modeleGroupe = props.modeleAnneau?.groupes?.find((candidat) => candidat.id === groupeId)
    const nom = nomGroupeAnneau(indexGroupe, modeleGroupe?.rings[0]?.label ?? groupe.rings[0]?.label)
    const entree: GroupeLignesTerritoire = {
      id: groupeId,
      nom,
      lignes: [],
    }
    groupes.push(entree)
    parGroupe.set(groupeId, entree)
  })
  for (const plat of anneauxPlats(props.anneau)) {
    const items: LigneTerritoireItem[] = plat.anneau.parts.map((part, partIndex) => {
      const key = clePartAnneau(plat.anneauId, partIndex)
      return {
        key,
        label: parId.get(key)?.label ?? '',
        binding: part.territory,
        ...(part.alpha !== undefined ? { alpha: part.alpha } : {}),
      }
    })
    const titre = props.modeleAnneau?.rings.find((ring) => ring.id === plat.anneauId)?.label
      ?? plat.anneau.label?.trim()
      ?? figureAnneauLabel(plat.indexPlat + 1)
    parGroupe.get(plat.groupeId)?.lignes.push(ligneVue(plat.anneauId, titre, items, 'anneau', plat.anneau))
  }
  return groupes.filter((groupe) => groupe.lignes.length > 0)
})

function ciblesSegmentsBarre(barId: string): CibleSegment[] {
  const sous = sousBarres(props.bars).find((entree) => idBarre(entree.barre, entree.indexPlat) === barId)
  if (!sous) return []
  return sous.barre.segments.map((_, segmentIndex) => ({
    barId, segmentIndex, key: cleCibleSegment(barId, segmentIndex),
  }))
}

function ciblesPartsAnneau(anneauId: string): CiblePartAnneau[] {
  return ciblesAnneauAffichees.value.filter((cible) => cible.anneauId === anneauId)
}

/** Les opérations d'un mode sur les lignes, la sélection et le dialogue Développer. */
interface AdaptateurTerritoire {
  lignes: GroupeLignesTerritoire[]
  changerTerritoireLigne(ligne: LigneTerritoireVue, binding: FigureTerritoryBinding): void
  changerAlphaLigne(ligne: LigneTerritoireVue, valeur: number): void
  changerTerritoireItem(cle: string, binding: FigureTerritoryBinding): void
  changerAlphaItem(cle: string, valeur: number): void
  replierLigne(ligne: LigneTerritoireVue): void
  replierSelection(): void
  assignerSelection(binding: FigureTerritoryBinding): void
  appliquerAlphaSelection(valeur: number): void
  confirmerDeveloppement(cibles: readonly CibleTerritoire[], niveau: FigureLevel): void
}

function adaptateurBarres(): AdaptateurTerritoire {
  return {
    lignes: lignesBarres.value,
    changerTerritoireLigne(ligne, binding) {
      const next = definirTerritoireBarres(props.bars, [ligne.id], binding)
      if (next !== props.bars) emit('update:bars', next)
    },
    changerAlphaLigne(ligne, valeur) {
      const next = assignerAlphaSegments(props.bars, ciblesSegmentsBarre(ligne.id), valeur)
      if (next !== props.bars) emit('update:bars', next)
    },
    changerTerritoireItem(cle, binding) {
      const cible = parserCibleSegment(cle)
      if (!cible) return
      const next = definirTerritoire(props.bars, cible.barId, cible.segmentIndex, binding)
      if (next !== props.bars) emit('update:bars', next)
    },
    changerAlphaItem(cle, valeur) {
      const cible = parserCibleSegment(cle)
      if (!cible) return
      const next = definirAlphaSegment(props.bars, cible.barId, cible.segmentIndex, valeur)
      if (next !== props.bars) emit('update:bars', next)
    },
    replierLigne(ligne) {
      const next = replierSegments(props.bars, ciblesSegmentsBarre(ligne.id))
      if (next !== props.bars) emit('update:bars', next)
    },
    replierSelection() {
      const next = replierSegments(props.bars, ciblesSegmentsChoisies.value)
      if (next !== props.bars) emit('update:bars', next)
    },
    assignerSelection(binding) {
      const next = assignerTerritoireSegments(props.bars, ciblesSegmentsChoisies.value, binding)
      if (next !== props.bars) emit('update:bars', next)
    },
    appliquerAlphaSelection(valeur) {
      const next = assignerAlphaSegments(props.bars, ciblesSegmentsChoisies.value, valeur)
      if (next !== props.bars) emit('update:bars', next)
    },
    confirmerDeveloppement(cibles, niveau) {
      const segments = cibles
        .map((cible) => parserCibleSegment(cible.key))
        .filter((cible): cible is CibleSegment => cible !== null)
      const next = developperSegments(props.bars, segments, { level: niveau, placement: placementChoisi.value })
      if (next !== props.bars) emit('update:bars', next)
    },
  }
}

function adaptateurAnneau(): AdaptateurTerritoire {
  return {
    lignes: lignesAnneau.value,
    changerTerritoireLigne(ligne, binding) {
      const next = assignerTerritoireAnneau(props.anneau, ciblesPartsAnneau(ligne.id), binding, props.discovery)
      if (next !== props.anneau) emit('update:anneau', next)
    },
    changerAlphaLigne(ligne, valeur) {
      const next = assignerAlphaAnneau(props.anneau, ciblesPartsAnneau(ligne.id), valeur)
      if (next !== props.anneau) emit('update:anneau', next)
    },
    changerTerritoireItem(cle, binding) {
      const cible = parserClePartAnneau(cle)
      if (!cible) return
      const next = definirTerritoirePart(props.anneau, cible.anneauId, cible.partIndex, binding, props.discovery)
      if (next !== props.anneau) emit('update:anneau', next)
    },
    changerAlphaItem(cle, valeur) {
      const cible = parserClePartAnneau(cle)
      if (!cible) return
      const next = definirAlphaPart(props.anneau, cible.anneauId, cible.partIndex, valeur)
      if (next !== props.anneau) emit('update:anneau', next)
    },
    replierLigne(ligne) {
      const next = replierPartsAnneau(props.anneau, ciblesPartsAnneau(ligne.id))
      if (next !== props.anneau) emit('update:anneau', next)
    },
    replierSelection() {
      const next = replierPartsAnneau(props.anneau, ciblesAnneauChoisies.value)
      if (next !== props.anneau) emit('update:anneau', next)
    },
    assignerSelection(binding) {
      const next = assignerTerritoireAnneau(props.anneau, ciblesAnneauChoisies.value, binding, props.discovery)
      if (next !== props.anneau) emit('update:anneau', next)
    },
    appliquerAlphaSelection(valeur) {
      const next = assignerAlphaAnneau(props.anneau, ciblesAnneauChoisies.value, valeur)
      if (next !== props.anneau) emit('update:anneau', next)
    },
    confirmerDeveloppement(cibles, niveau) {
      const parts = ciblesAnneauAffichees.value.filter((cible) => cibles.some((choisie) => choisie.key === cible.key))
      const next = developperPartsAnneau(props.anneau, parts, niveau)
      if (next !== props.anneau) emit('update:anneau', next)
    },
  }
}

function adaptateurCourbe(): AdaptateurTerritoire {
  return {
    lignes: [],
    changerTerritoireLigne() {},
    changerAlphaLigne() {},
    changerTerritoireItem() {},
    changerAlphaItem() {},
    replierLigne() {},
    replierSelection() {
      const next = replierSeries(props.courbe, selection.value)
      if (next !== props.courbe) emit('update:courbe', next)
    },
    assignerSelection(binding) {
      const next = assignerTerritoireSeries(props.courbe, selection.value, binding)
      if (next !== props.courbe) emit('update:courbe', next)
    },
    appliquerAlphaSelection(valeur) {
      const next = assignerAlphaSeries(props.courbe, selection.value, valeur)
      if (next !== props.courbe) emit('update:courbe', next)
    },
    confirmerDeveloppement(cibles, niveau) {
      const next = developperSeries(props.courbe, cibles.map((cible) => cible.key), { level: niveau })
      if (next !== props.courbe) emit('update:courbe', next)
    },
  }
}

const adaptateur = computed<AdaptateurTerritoire>(() => {
  if (props.mode === 'barres') return adaptateurBarres()
  if (props.mode === 'anneau') return adaptateurAnneau()
  return adaptateurCourbe()
})

function surBindingLigne(ligne: LigneTerritoireVue, binding: FigureTerritoryBinding): void {
  adaptateur.value.changerTerritoireLigne(ligne, binding)
}

function surAlphaLigne(ligne: LigneTerritoireVue, valeur: number): void {
  adaptateur.value.changerAlphaLigne(ligne, valeur)
}

function surBindingItem(cle: string, binding: FigureTerritoryBinding): void {
  adaptateur.value.changerTerritoireItem(cle, binding)
}

function surAlphaItem(cle: string, valeur: number): void {
  adaptateur.value.changerAlphaItem(cle, valeur)
}

function surTourAnneau(anneauId: string, tour: import('../anneau/types').FigureAnneauTourComplet): void {
  const next = definirTourComplet(props.anneau, anneauId, tour, props.discovery)
  if (next !== props.anneau) emit('update:anneau', next)
}

function lignePeutDevelopper(ligne: LigneTerritoireVue): boolean {
  return ligne.items.length > 0
    && ligne.items.every((item) => sourceResolueAuDessusCommune(item.binding, props.cahier, props.reference))
}
function lignePeutReplier(ligne: LigneTerritoireVue): boolean {
  return ligne.items.some((item) => item.binding.kind === 'generator')
}
function ouvrirDialogueLigne(ligne: LigneTerritoireVue): void {
  if (!lignePeutDevelopper(ligne)) return
  const cles = new Set(ligne.items.map((item) => item.key))
  ouvrirDialoguePour(cibles.value.filter((cible) => cles.has(cible.key)))
}
function replierLigne(ligne: LigneTerritoireVue): void {
  if (!lignePeutReplier(ligne)) return
  adaptateur.value.replierLigne(ligne)
}

/** Les unités choisies (segments de Barres ou parts Anneau), clés écrites, dans l'ordre écrit. */
const segmentsSelectionnes = computed<string[]>(() => {
  if (props.mode === 'courbe') return []
  const choisies = new Set(selection.value)
  return cibles.value.map((cible) => cible.key).filter((cle) => choisies.has(cle))
})

/** La sélection Territoire(s) pilote la portée du filtre dans DataChooser (même brouillon). */
watch(
  () => `${props.mode}::${selection.value.join('|')}`,
  () => emit('maj-portee-filtre', segmentsSelectionnes.value),
)

/** Libellé lecteur d'une unité : sa cellule et, quand elle diffère, le nom de sa barre — jamais d'id brut. */
function libelleSegmentCible(cle: string): string {
  const cible = cibles.value.find((candidat) => candidat.key === cle)
  if (props.mode === 'anneau') return cible?.label?.trim() || cle
  const barId = parserCibleSegment(cle)?.barId
  const barre = barId ? libelleSousBarre(barId) : ''
  const cellule = cible?.label?.trim() ?? ''
  if (!cellule || cellule === barre) return cellule || barre
  return `${cellule} (${barre})`
}

const porteeFiltreLibelle = computed<string>(() => {
  if (props.mode === 'courbe') return FIGURE_TERRITOIRE_FILTRE_FIGURE_SCOPE_LABEL
  const cles = segmentsSelectionnes.value
  if (cles.length === 1) return figureTerritoireFiltreSegmentScopeLabel(libelleSegmentCible(cles[0]!))
  if (cles.length > 1) return figureTerritoireFiltreSegmentsScopeLabel(cles.map((cle) => libelleSegmentCible(cle)))
  return FIGURE_TERRITOIRE_FILTRE_FIGURE_SCOPE_LABEL
})

function majFiltre(expression: string): void {
  emit('maj-filtre', expression)
}
function majConditions(liste: ListeConditionsCahier): void {
  emit('maj-conditions', liste)
}

const selectionModeleBarres = computed(() => selectionModeleDepuisSegments(props.bars, props.modeleBarres, ciblesSegmentsChoisies.value))
const selectionModeleSeries = computed(() => selectionModeleDepuisSeries(props.courbe, props.modeleCourbe, selection.value))
const selectionModeleAnneau = computed(() => selectionModeleDepuisAnneau(props.modeleAnneau, ciblesAnneauChoisies.value))

function surSegmentModele(modelBarId: string, modelSegmentIndex: number): void {
  const cible = cibleModeleDepuisSegment(props.bars, props.modeleBarres, modelBarId, modelSegmentIndex)
  if (cible) basculerCible(cible.key)
}

function surSerieModele(modelSerieId: string): void {
  const cle = cibleSerieDepuisModele(props.modeleCourbe, modelSerieId)
  if (cle) basculerCible(cle)
}

function surPartModele(occurrenceKey: string): void {
  const cible = cibleAnneauDepuisModele(props.modeleAnneau, occurrenceKey)
  if (cible) basculerCible(cible.key)
}

/* --------------------------------------------------- assignation collective */

const libelleCahier = computed(() => figureTerritoireCahierLabel(props.cahier?.nom))
const menuOuvert = ref(false)
const menuAncre = ref<HTMLElement | null>(null)

const territoireCollectifCahier = computed(() => ciblesChoisies.value.length > 0
  && ciblesChoisies.value.every((cible) => cible.binding.kind === 'cahier'))
const territoireCollectifFixe = computed<string | null>(() => {
  if (!ciblesChoisies.value.length) return null
  const ids = ciblesChoisies.value.map((cible) => (cible.binding.kind === 'fixed' ? cible.binding.id : null))
  return ids.every((id): id is string => id !== null && id === ids[0]) ? ids[0]! : null
})

function assigner(binding: FigureTerritoryBinding): void {
  menuOuvert.value = false
  if (!selection.value.length) return
  adaptateur.value.assignerSelection(binding)
}

/* --------------------------------------------------- alpha collectif (#1489) */

/**
 * L'alpha commun de la sélection : une valeur quand tous les choix partagent le
 * même alpha effectif (absent = défaut), `null` quand ils diffèrent — l'état
 * indéterminé ne montre jamais une valeur pleine inventée.
 */
const alphaSelection = computed<number | null>(() => {
  const valeurs = ciblesChoisies.value.map((cible) => alphaEffectif(cible.alpha))
  if (!valeurs.length) return FIGURE_ALPHA_DEFAUT
  return valeurs.every((valeur) => valeur === valeurs[0]) ? valeurs[0]! : null
})

/** L'unique écriture collective d'alpha, partagée par le curseur et la saisie exacte (#1489). */
function appliquerAlpha(valeur: number): void {
  if (!selection.value.length) return
  adaptateur.value.appliquerAlphaSelection(valeur)
}

function surAlpha(event: Event): void {
  const valeur = Number((event.target as HTMLInputElement).value)
  if (!Number.isFinite(valeur)) return
  appliquerAlpha(valeur)
}

/**
 * La saisie exacte de l'alpha (%) à côté du curseur (#1489 ronde 2) : le texte
 * suit la valeur commune de la sélection dans les deux sens (curseur compris),
 * vide quand elle est mixte. Frapper ne commet rien ; `change` (perte de focus)
 * ou Entrée commettent la valeur bornée 0–100 en une seule écriture collective,
 * vide ou invalide = retour à la valeur stockée.
 */
const alphaSaisieTexte = ref('')
watch(
  alphaSelection,
  (valeur) => { alphaSaisieTexte.value = valeur === null ? '' : String(valeur) },
  { immediate: true },
)

function validerAlphaSaisie(event: Event): void {
  const brut = (event.target as HTMLInputElement).value.trim()
  const valeur = Number(brut)
  if (brut === '' || !Number.isFinite(valeur)) {
    alphaSaisieTexte.value = alphaSelection.value === null ? '' : String(alphaSelection.value)
    return
  }
  const bornee = Math.max(0, Math.min(100, Math.round(valeur)))
  if (bornee === alphaSelection.value) {
    alphaSaisieTexte.value = String(bornee)
    return
  }
  appliquerAlpha(bornee)
}

function surAlphaSaisieEntree(event: KeyboardEvent): void {
  if (event.key !== 'Enter') return
  event.preventDefault()
  validerAlphaSaisie(event)
}

/* --------------------------------------------------- développer / replier */

const peutDevelopper = computed(() => ciblesChoisies.value.length > 0
  && ciblesChoisies.value.every((cible) => sourceResolueAuDessusCommune(cible.binding, props.cahier, props.reference)))
const peutReplier = computed(() => ciblesChoisies.value.some((cible) => cible.binding.kind === 'generator'))

function replierSelection(): void {
  if (!peutReplier.value) return
  adaptateur.value.replierSelection()
}

const dialogueOuvert = ref(false)
const ciblesDialogue = ref<CibleTerritoire[]>([])
const niveauChoisi = ref<FigureLevel | null>(null)
const placementChoisi = ref<FigureBarPlacement>('dans-groupe')
const boutonDevelopper = ref<HTMLButtonElement | null>(null)
const boutonAnnulerDialogue = ref<HTMLButtonElement | null>(null)

watch(
  () => [props.mode, cibles.value.map((cible) => cible.key).join('|')] as const,
  () => {
    const cles = new Set(cibles.value.map((cible) => cible.key))
    const restantes = selection.value.filter((cle) => cles.has(cle))
    if (restantes.length !== selection.value.length) selection.value = restantes
    if (dialogueOuvert.value && !ciblesDialogue.value.every((cible) => cles.has(cible.key))) fermerDialogue()
  },
  { immediate: true },
)

/** Focus du dialogue Développer : « Annuler » à l'ouverture, retour au déclencheur à la fermeture. */
watch(
  dialogueOuvert,
  (ouvert) => {
    void nextTick(() => {
      if (ouvert) boutonAnnulerDialogue.value?.focus()
      else boutonDevelopper.value?.focus()
    })
  },
  { flush: 'post' },
)

function niveauxPourCibles(liste: readonly CibleTerritoire[]): FigureLevel[] {
  if (!liste.length) return []
  const listes = liste.map((cible) => niveauxSousSource(cible.binding, props.cahier, props.reference))
  if (listes.some((niveaux) => !niveaux.length)) return []
  return listes[0]!.filter((niveau) => listes.every((autres) => autres.includes(niveau)))
}

function ouvrirDialoguePour(liste: readonly CibleTerritoire[]): void {
  if (!liste.length) return
  if (!liste.every((cible) => sourceResolueAuDessusCommune(cible.binding, props.cahier, props.reference))) return
  ciblesDialogue.value = liste.map((cible) => ({ ...cible }))
  const niveaux = niveauxPourCibles(ciblesDialogue.value)
  if (!niveaux.length) { ciblesDialogue.value = []; return }
  const niveauActuel = niveauCourantGenerateurs(ciblesDialogue.value)
  niveauChoisi.value = niveauActuel !== null && niveaux.includes(niveauActuel) ? niveauActuel : niveaux[0]!
  placementChoisi.value = placementCourantGenerateurs(ciblesDialogue.value) ?? 'dans-groupe'
  dialogueOuvert.value = true
}

function ouvrirDialogue(): void {
  if (!peutDevelopper.value) return
  ouvrirDialoguePour(ciblesChoisies.value)
}

function fermerDialogue(): void {
  dialogueOuvert.value = false
  ciblesDialogue.value = []
  niveauChoisi.value = null
}

const niveauxDialogue = computed<FigureLevel[]>(() => niveauxPourCibles(ciblesDialogue.value))

const sourcesDialogue = computed<string[]>(() => {
  const noms: string[] = []
  for (const cible of ciblesDialogue.value) {
    const nom = nomTerritoireSource(sourceDeBinding(cible.binding), props.cahier, props.reference)
    if (nom && !noms.includes(nom)) noms.push(nom)
  }
  return noms
})

const groupesDialogue = computed(() => grouperCiblesDialogue(
  ciblesDialogue.value,
  props.mode,
  props.filtreFigure,
  props.filtresSegments,
))

function libelleSousBarre(barId: string): string {
  const plats = sousBarres(props.bars)
  const rang = plats.findIndex((sous) => idBarre(sous.barre, sous.indexPlat) === barId)
  const repli = figureBarresSousBarreLabel(Math.max(1, rang + 1))
  return nomBarreEcrite(props.bars, props.modeleBarres, barId, {
    discovery: props.discovery,
    repli,
  }).nom || repli
}

function nomSource(source: FigureTerritorySource): string {
  return nomTerritoireSource(source, props.cahier, props.reference)
    ?? (source.kind === 'fixed' ? source.id : figureTerritoireCahierLabel())
}

function porteeFiltre(segmentKey: string | null): string {
  return segmentKey === null
    ? FIGURE_TERRITOIRE_FILTRE_FIGURE_LABEL
    : figureTerritoireFiltreSegmentLabel(libelleSegmentCible(segmentKey))
}

interface CompteGroupeDialogue {
  key: string
  barId: string | null
  source: string
  portee: string
  retenus: number
  eligibles: number
  motif: string | null
}

interface ComptesNiveau {
  groupes: CompteGroupeDialogue[]
  motif: string | null
  confirmable: boolean
}

const indexCohortes = computed(() => indexCohorts(props.cohorts))
const comptesParNiveau = computed<Partial<Record<FigureLevel, ComptesNiveau>>>(() => {
  const out: Partial<Record<FigureLevel, ComptesNiveau>> = {}
  for (const niveau of niveauxDialogue.value) {
    const groupes = groupesDialogue.value.map<CompteGroupeDialogue>((groupe) => {
      const comptes = compterNiveauGenerateur(groupe.source, niveau, groupe.filtre, props.reference, {
        cahier: props.cahier,
        cohorts: indexCohortes.value,
        discovery: props.discovery,
      })
      return {
        key: groupe.key,
        barId: groupe.segmentKey ? parserCibleSegment(groupe.segmentKey)?.barId ?? null : null,
        source: nomSource(groupe.source),
        portee: porteeFiltre(groupe.segmentKey),
        retenus: comptes.retenus,
        eligibles: comptes.eligibles,
        motif: comptes.motif,
      }
    })
    const bloques = groupes.filter((groupe) => groupe.retenus === 0)
    const motif = bloques.length
      ? bloques
        .map((groupe) => figureTerritoireMotifBloqueLabel(
          groupe.source,
          groupe.portee,
          groupe.motif ?? FIGURE_TERRITOIRE_AUCUN_RETENU_TEXT,
        ))
        .join(' ; ')
      : null
    out[niveau] = { groupes, motif, confirmable: groupes.length > 0 && bloques.length === 0 }
  }
  return out
})

const comptesCourants = computed<ComptesNiveau | null>(() => (niveauChoisi.value
  ? comptesParNiveau.value[niveauChoisi.value] ?? null
  : null))
const motifBlocage = computed(() => (comptesCourants.value && !comptesCourants.value.confirmable
  ? comptesCourants.value.motif
  : null))
const peutConfirmer = computed(() => dialogueOuvert.value
  && niveauChoisi.value !== null
  && sourcesDialogue.value.length > 0
  && Boolean(comptesCourants.value?.confirmable))

interface PileRepliquee {
  barId: string
  libelle: string
}

/**
 * Les sous-barres dont la sélection couvre TOUS les segments avec une même
 * source : leur développement réplique la pile par membre.
 */
const pilesRepliquees = computed<PileRepliquee[]>(() => {
  if (props.mode !== 'barres' || !ciblesDialogue.value.length) return []
  const parBarre = new Map<string, CibleTerritoire[]>()
  for (const cible of ciblesDialogue.value) {
    const barId = parserCibleSegment(cible.key)?.barId
    if (!barId) continue
    const liste = parBarre.get(barId) ?? []
    liste.push(cible)
    parBarre.set(barId, liste)
  }
  const out: PileRepliquee[] = []
  for (const sous of sousBarres(props.bars)) {
    const barId = idBarre(sous.barre, sous.indexPlat)
    const choisies = parBarre.get(barId)
    if (!choisies || choisies.length !== sous.barre.segments.length) continue
    const source = sourceDeBinding(choisies[0]!.binding)
    if (!choisies.every((cible) => memeSourceTerritoire(sourceDeBinding(cible.binding), source))) continue
    out.push({ barId, libelle: libelleSousBarre(barId) })
  }
  return out
})

const pilesRepliqueesComptees = computed(() => {
  const niveau = niveauChoisi.value
  if (niveau === null) return []
  const contexte = {
    cahier: props.cahier, cohorts: indexCohortes.value, discovery: props.discovery, territoireFocal: props.cahier,
  }
  return pilesRepliquees.value.flatMap((pile) => {
    // Union des membres retenus par les filtres de chaque segment source (#1488).
    const membres = new Set<string>()
    for (const sous of sousBarres(props.bars)) {
      if (idBarre(sous.barre, sous.indexPlat) !== pile.barId) continue
      sous.barre.segments.forEach((segment, segmentIndex) => {
        const filtre = filtreEffectif(props.filtreFigure, props.filtresSegments[cleCibleSegment(pile.barId, segmentIndex)])
        if (filtre.erreur) return
        const retenus = compterMembresGenerateur(
          sourceDeBinding(segment.territory), niveau, filtre.arbre, props.reference, contexte,
        ).retenus
        for (const membre of retenus) membres.add(membre.territoire)
      })
    }
    return membres.size ? [{ key: pile.barId, libelle: pile.libelle, membres: membres.size }] : []
  })
})

const avertissementCreneau = computed(() => {
  if (props.mode !== 'barres' || placementChoisi.value !== 'dans-groupe') return false
  const comptes = comptesCourants.value
  if (!comptes) return false
  const pilesParBarre = new Set(pilesRepliquees.value.map((pile) => pile.barId))
  const membresParBarre = new Map<string, number>()
  for (const groupe of comptes.groupes) {
    if (groupe.barId === null || pilesParBarre.has(groupe.barId)) continue
    membresParBarre.set(groupe.barId, (membresParBarre.get(groupe.barId) ?? 0) + groupe.retenus)
  }
  for (const { key, membres } of pilesRepliqueesComptees.value) membresParBarre.set(key, membres)
  return [...membresParBarre.values()].some((membres) => membres > FIGURE_TERRITOIRE_SEUIL_MEMBRES_CRENEAU)
})

/** Le nombre total de barres composées après l'opération (filtres de session compris). */
const totalBarresApresOperation = computed<number | null>(() => {
  if (props.mode !== 'barres' || niveauChoisi.value === null) return null
  const segments = ciblesDialogue.value
    .map((cible) => parserCibleSegment(cible.key))
    .filter((cible): cible is CibleSegment => cible !== null)
  if (!segments.length) return null
  let bars = developperSegments(props.bars, segments, {
    level: niveauChoisi.value,
    placement: placementChoisi.value,
  })
  for (const [cle, filtre] of Object.entries(props.filtresSegments)) {
    bars = appliquerFiltreSegments(bars, [cle], expressionDepuisFiltreResolu(filtre) ?? '')
  }
  const filtreFigure = resoudreFiltre(props.filtreFigure)
  const { bars: groupes } = deployerBarres(resoudrePartBarres(bars, props.conditionsDuCahier), {
    reference: props.reference,
    cahier: props.cahier,
    filtreFigure: filtreFigure.arbre,
    erreurFigure: filtreFigure.erreur?.message ?? null,
    cohorts: indexCohortes.value,
    discovery: props.discovery,
  })
  return groupes.reduce((nombre, groupe) => nombre + groupe.barres.length, 0)
})

const avertissementTotal = computed<number | null>(() => {
  const total = totalBarresApresOperation.value
  return total !== null && total > FIGURE_TERRITOIRE_SEUIL_BARRES_FIGURE ? total : null
})

function confirmerDialogue(): void {
  if (!peutConfirmer.value || niveauChoisi.value === null) return
  adaptateur.value.confirmerDeveloppement(ciblesDialogue.value, niveauChoisi.value)
  fermerDialogue()
}
</script>

<template>
  <div class="onglet-territoire" data-onglet-territoire :data-mode="mode">
    <p class="toile-aide">{{ FIGURE_TERRITOIRE_CANVAS_AIDE_TEXT }}</p>

    <div class="onglet-territoire__toile toile-cadre" data-territoire-canvas contenteditable="false">
      <CahierBarChart
        v-if="mode === 'barres' && modeleBarres"
        :bars="modeleBarres"
        height="normal"
        :height-px="170"
        mode="lecteur"
        interactive
        selection-seule
        selection-segments
        :selected-segments="selectionModeleBarres"
        :loading="loading"
        toile
        @select-segment="surSegmentModele"
      />
      <CahierLineChart
        v-else-if="mode === 'courbe' && modeleCourbe"
        :courbe="modeleCourbe"
        height="normal"
        :height-px="170"
        mode="lecteur"
        interactive
        selection-seule
        :selected-series="selectionModeleSeries"
        :loading="loading"
        toile
        @select-serie="surSerieModele"
      />
      <CahierAnneauChart
        v-else-if="mode === 'anneau' && modeleAnneau"
        :anneau="modeleAnneau"
        :selected-keys="selectionModeleAnneau"
        :loading="loading"
        selectable
        @select-segment="(key: string) => surPartModele(key)"
        @touche-segment="(key: string) => surPartModele(key)"
      />
    </div>

    <div
      v-if="cibles.length"
      class="onglet-territoire__lignes"
      data-liste-cibles
      :aria-label="mode === 'barres'
        ? FIGURE_TERRITOIRE_LISTE_SEGMENTS_LABEL
        : mode === 'anneau' ? figureTerritoireListePartsLabel() : FIGURE_TERRITOIRE_LISTE_SERIES_LABEL"
    >
      <template v-if="mode === 'barres' || mode === 'anneau'">
        <section
          v-for="groupe in adaptateur.lignes"
          :key="groupe.id"
          class="onglet-territoire__groupe"
          :data-groupe-lignes="groupe.id"
        >
          <EnteteGroupeTerritoire
            :nom="groupe.nom"
            :groupe-id="groupe.id"
          />
          <LigneTerritoire
            v-for="ligne in groupe.lignes"
            :key="ligne.id"
            :titre="ligne.titre"
            :items="ligne.items"
            :binding-commun="ligne.bindingCommun"
            :alpha-commun="ligne.alphaCommun"
            :selection="selection"
            :reference="reference"
            :cahier="cahier"
            :attributs-ligne="ligne.attributsLigne"
            :attributs-menu-ligne="ligne.attributsMenuLigne"
            :attributs-alpha-ligne="ligne.attributsAlphaLigne"
            @update:binding="(binding) => surBindingLigne(ligne, binding)"
            @update:alpha="(valeur) => surAlphaLigne(ligne, valeur)"
            @update:item-binding="surBindingItem"
            @update:item-alpha="surAlphaItem"
            @basculer="basculerCible"
          >
            <template #options>
              <template v-if="mode === 'barres'">
                <button
                  type="button"
                  class="toile-bouton toile-bouton--dialogue"
                  data-developper-ligne
                  :disabled="!lignePeutDevelopper(ligne)"
                  :title="!lignePeutDevelopper(ligne) ? FIGURE_TERRITOIRE_DEVELOPPER_INDISPONIBLE_TEXT : undefined"
                  @click="ouvrirDialogueLigne(ligne)"
                >{{ FIGURE_TERRITOIRE_DEVELOPPER_LABEL }}</button>
                <button
                  v-if="lignePeutReplier(ligne)"
                  type="button"
                  class="toile-bouton toile-bouton--dialogue"
                  data-replier-ligne
                  @click="replierLigne(ligne)"
                >{{ FIGURE_TERRITOIRE_REPLIER_LABEL }}</button>
              </template>
              <ControlesCercleComplet
                v-else-if="ligne.anneauSpec"
                :anneau="ligne.anneauSpec"
                :libelle="ligne.titre"
                :reference="reference"
                :cahier="cahier"
                :discovery="discovery"
                :cellule-courante="celluleCourante"
                @changer-tour="(tour) => surTourAnneau(ligne.id, tour)"
              />
            </template>
          </LigneTerritoire>
        </section>
      </template>
      <ul v-else class="onglet-territoire__liste">
        <li v-for="cible in cibles" :key="cible.key">
          <button
            type="button"
            class="onglet-territoire__item"
            :data-territoire-cible="cible.key"
            :aria-pressed="selection.includes(cible.key)"
            @click="basculerCible(cible.key)"
          >
            <span class="onglet-territoire__item-nom">{{ cible.label }}</span>
            <span class="onglet-territoire__item-binding" data-binding>{{ libelleCible(cible) }}</span>
          </button>
        </li>
      </ul>
    </div>

    <section
      v-if="ciblesChoisies.length"
      class="onglet-territoire__panneau toile-panneau"
      data-panneau-territoire
      :aria-label="FIGURE_TERRITOIRE_PANNEAU_LABEL"
    >
      <header class="onglet-territoire__panneau-entete toile-entete">
        <span class="onglet-territoire__panneau-titre">
          {{ mode === 'barres'
            ? figureTerritoireSelectionSegmentsLabel(ciblesChoisies.length)
            : mode === 'anneau'
              ? figureTerritoireSelectionPartsLabel(ciblesChoisies.length)
              : figureTerritoireSelectionSeriesLabel(ciblesChoisies.length) }}
        </span>
      </header>
      <ul class="onglet-territoire__bindings" data-bindings-choisis>
        <li v-for="cible in ciblesChoisies" :key="cible.key" :data-binding-cible="cible.key">
          <span class="onglet-territoire__binding-nom">{{ cible.label }}</span>
          <span class="onglet-territoire__binding-valeur" data-binding>{{ libelleCible(cible) }}</span>
        </li>
      </ul>
      <label class="onglet-territoire__alpha">
        <span class="onglet-territoire__panneau-titre">{{ FIGURE_TERRITOIRE_ALPHA_LABEL }}</span>
        <input
          type="range"
          class="onglet-territoire__alpha-plage"
          :class="{ 'onglet-territoire__alpha-plage--indetermine': alphaSelection === null }"
          min="0"
          max="100"
          step="1"
          data-alpha-plage
          :data-alpha-indetermine="alphaSelection === null ? '' : undefined"
          :value="alphaSelection === null ? undefined : alphaSelection"
          :aria-valuetext="alphaSelection === null ? FIGURE_TERRITOIRE_ALPHA_PLUSIEURS_VALEURS_LABEL : undefined"
          @input="surAlpha"
        />
        <span class="onglet-territoire__alpha-saisie-wrap">
          <input
            v-model="alphaSaisieTexte"
            type="number"
            class="onglet-territoire__alpha-saisie"
            min="0"
            max="100"
            step="1"
            data-alpha-saisie
            :placeholder="alphaSelection === null ? FIGURE_TERRITOIRE_ALPHA_MIXTE_PLACEHOLDER : undefined"
            :aria-label="FIGURE_TERRITOIRE_ALPHA_LABEL"
            :data-alpha-saisie-mixte="alphaSelection === null ? '' : undefined"
            @change="validerAlphaSaisie"
            @keydown.enter="surAlphaSaisieEntree"
          />
          <span class="onglet-territoire__alpha-unite" aria-hidden="true">{{ FIGURE_TERRITOIRE_ALPHA_UNITE_LABEL }}</span>
        </span>
      </label>
      <div class="onglet-territoire__actions">
        <span class="onglet-territoire__territoire">
          <button
            type="button"
            class="toile-bouton toile-bouton--dialogue"
            data-territoire-collectif
            aria-haspopup="menu"
            :aria-expanded="menuOuvert"
            :aria-label="FIGURE_TERRITOIRE_CHOISIR_LABEL"
            @click="menuAncre = $event.currentTarget as HTMLElement; menuOuvert = !menuOuvert"
          >{{ FIGURE_TERRITOIRE_CHOISIR_LABEL }}</button>
          <MenuTerritoire
            v-if="menuOuvert"
            :territoires="reference"
            teleporte
            :ancre="menuAncre"
            :libelle-cahier="libelleCahier"
            :cahier-actif="territoireCollectifCahier"
            :actif="territoireCollectifFixe"
            @choisir-cahier="assigner({ kind: 'cahier' })"
            @choisir="(territoire: Territoire) => assigner({ kind: 'fixed', type: territoire.type, id: territoire.territoire })"
            @fermer="menuOuvert = false"
          />
        </span>
        <button
          ref="boutonDevelopper"
          type="button"
          class="toile-bouton toile-bouton--dialogue"
          data-developper
          :disabled="!peutDevelopper"
          :title="!peutDevelopper ? FIGURE_TERRITOIRE_DEVELOPPER_INDISPONIBLE_TEXT : undefined"
          @click="ouvrirDialogue"
        >{{ FIGURE_TERRITOIRE_DEVELOPPER_LABEL }}</button>
        <button
          v-if="peutReplier"
          type="button"
          class="toile-bouton toile-bouton--dialogue"
          data-replier
          @click="replierSelection"
        >{{ FIGURE_TERRITOIRE_REPLIER_LABEL }}</button>
      </div>
      <section class="onglet-territoire__filtre" data-filtre-territoire :aria-label="porteeFiltreLibelle">
        <header class="onglet-territoire__filtre-entete toile-entete">
          <span class="onglet-territoire__panneau-titre" data-filtre-portee>{{ porteeFiltreLibelle }}</span>
        </header>
        <p v-if="filtreResume" class="toile-aide onglet-territoire__filtre-resume" data-filtre-resume role="status">
          {{ filtreResume }}
        </p>
        <FiltreEditor
          class="onglet-territoire__filtre-editeur"
          :model-value="expressionCourante"
          :conditions="conditionsDuCahier"
          :utilisations="utilisationsConditions ?? {}"
          @update:model-value="majFiltre"
          @update:conditions="majConditions"
          @selectionnee="(lettre) => emit('selection-filtre', lettre)"
          v-bind="contexteFiltre"
        />
      </section>
    </section>
    <p v-else class="toile-aide" data-filtre-territoire-vide>
      {{ FIGURE_TERRITOIRE_PANNEAU_VIDE_TEXT }} {{ FIGURE_TERRITOIRE_FILTRE_VIDE_TEXT }}
    </p>

    <CahierDialog
      v-if="dialogueOuvert"
      class="onglet-territoire__dialogue"
      :open="dialogueOuvert"
      :title="FIGURE_TERRITOIRE_DIALOGUE_LABEL"
      labelled-by="territoire-developper-titre"
      data-dialogue-developper
      @close="fermerDialogue"
    >
      <div class="onglet-territoire__dialogue-contenu">
        <p v-if="sourcesDialogue.length === 1" class="onglet-territoire__source" data-dialogue-source>
          {{ figureTerritoireSourceLabel(sourcesDialogue[0]!) }}
        </p>
        <p v-else-if="sourcesDialogue.length > 1" class="onglet-territoire__source" data-dialogue-source>
          {{ figureTerritoireSourcesLabel(sourcesDialogue) }}
        </p>

        <fieldset class="onglet-territoire__groupe">
          <legend>{{ FIGURE_TERRITOIRE_NIVEAU_LABEL }}</legend>
          <label
            v-for="niveau in niveauxDialogue"
            :key="niveau"
            class="onglet-territoire__choix"
            :data-niveau-option="niveau"
          >
            <input
              type="radio"
              name="territoire-developper-niveau"
              :value="niveau"
              :checked="niveauChoisi === niveau"
              @change="niveauChoisi = niveau"
            />
            <span class="onglet-territoire__choix-nom">{{ PLURIELS_NIVEAUX[niveau] }}</span>
            <span class="onglet-territoire__choix-comptes">
              <span
                v-for="groupe in comptesParNiveau[niveau]?.groupes ?? []"
                :key="groupe.key"
                class="onglet-territoire__choix-compte"
                data-groupe-compte
              >{{
                figureTerritoireGroupeCompteLabel(
                  groupe.source,
                  groupe.portee,
                  figureFiltreRetenusLabel(groupe.retenus, groupe.eligibles, niveau),
                )
              }}</span>
            </span>
          </label>
        </fieldset>

        <p
          v-for="pile in pilesRepliqueesComptees"
          :key="pile.key"
          class="onglet-territoire__source"
          data-pile-repliquee
        >{{ figureTerritoirePileRepliqueeLabel(pile.libelle, pile.membres) }}</p>

        <fieldset v-if="mode === 'barres'" class="onglet-territoire__groupe">
          <legend>{{ FIGURE_TERRITOIRE_PLACEMENT_LABEL }}</legend>
          <label class="onglet-territoire__choix" data-placement-option="dans-groupe">
            <input
              type="radio"
              name="territoire-developper-placement"
              value="dans-groupe"
              :checked="placementChoisi === 'dans-groupe'"
              @change="placementChoisi = 'dans-groupe'"
            />
            <span class="onglet-territoire__choix-nom">{{ FIGURE_TERRITOIRE_PLACEMENT_DANS_GROUPE_LABEL }}</span>
          </label>
          <label class="onglet-territoire__choix" data-placement-option="nouveaux-groupes">
            <input
              type="radio"
              name="territoire-developper-placement"
              value="nouveaux-groupes"
              :checked="placementChoisi === 'nouveaux-groupes'"
              @change="placementChoisi = 'nouveaux-groupes'"
            />
            <span class="onglet-territoire__choix-nom">{{ FIGURE_TERRITOIRE_PLACEMENT_NOUVEAUX_GROUPES_LABEL }}</span>
          </label>
        </fieldset>

        <p v-if="avertissementCreneau" class="onglet-territoire__avertissement" role="status" data-avertissement-creneau>
          {{ FIGURE_TERRITOIRE_AVERTISSEMENT_CRENEAU_TEXT }}
        </p>
        <p v-if="avertissementTotal !== null" class="onglet-territoire__avertissement" role="status" data-avertissement-total>
          {{ figureTerritoireAvertissementTotalLabel(avertissementTotal) }}
        </p>

        <p v-if="motifBlocage" class="onglet-territoire__raison" role="status" data-raison-developper>
          {{ motifBlocage }}
        </p>

        <div class="onglet-territoire__dialogue-actions">
          <button
            ref="boutonAnnulerDialogue"
            type="button"
            class="toile-bouton toile-bouton--dialogue"
            data-annuler-developper
            @click="fermerDialogue"
          >{{ ANNULER_LABEL }}</button>
          <button
            type="button"
            class="toile-bouton toile-bouton--dialogue toile-bouton--principal"
            data-confirmer-developper
            :disabled="!peutConfirmer"
            @click="confirmerDialogue"
          >{{ FIGURE_TERRITOIRE_CONFIRMER_LABEL }}</button>
        </div>
      </div>
    </CahierDialog>
  </div>
</template>

<style scoped>
.onglet-territoire { grid-column: 1 / -1; display: grid; gap: var(--space-2, 8px); min-width: 0; min-height: 0; }
.onglet-territoire__lignes { display: grid; gap: 6px; min-width: 0; border-top: 1px solid var(--red-soft); padding-top: 4px; }
.onglet-territoire__groupe { display: grid; gap: 2px; min-width: 0; }
.onglet-territoire__liste { list-style: none; margin: 0; padding: 0; display: grid; gap: 2px; max-height: 180px; overflow: auto; border-top: 1px solid var(--red-soft); padding-top: 4px; }
.onglet-territoire__item { width: 100%; display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 4px 10px; text-align: left; padding: 0.35rem 0.45rem; border: 1px solid transparent; border-bottom-color: var(--red-soft); background: transparent; color: inherit; font: inherit; cursor: pointer; }
.onglet-territoire__item:hover { background: color-mix(in srgb, var(--ink) 5%, transparent); }
.onglet-territoire__item:focus-visible { background: color-mix(in srgb, var(--ink) 5%, transparent); outline: 2px solid var(--red, var(--accent-primary)); outline-offset: 2px; }
.onglet-territoire__item[aria-pressed="true"] { border-color: var(--ink); background: color-mix(in srgb, var(--ink) 6%, transparent); }
.onglet-territoire__item-nom { font: 500 0.88rem/1.3 var(--font-body); min-width: 0; }
.onglet-territoire__item-binding { color: var(--text-secondary); font: var(--type-figure-legend); min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.onglet-territoire__panneau { gap: 6px; padding: 8px 10px; }
.onglet-territoire__panneau-titre { font: 600 0.9rem/1.3 var(--font-body); }
.onglet-territoire__bindings { list-style: none; margin: 0; padding: 0; display: grid; gap: 3px; }
.onglet-territoire__bindings li { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 2px 10px; padding: 2px 0; border-top: 1px dashed color-mix(in srgb, var(--cahier-default) 18%, transparent); }
.onglet-territoire__binding-nom { font: 400 0.82rem/1.3 var(--font-body); }
.onglet-territoire__binding-valeur { color: var(--text-secondary); font: var(--type-figure-legend); }
.onglet-territoire__alpha { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 10px; min-width: 0; }
.onglet-territoire__alpha-plage { flex: 1 1 10rem; min-width: 0; max-width: 100%; accent-color: var(--red, var(--accent-primary)); }
.onglet-territoire__alpha-plage--indetermine::-webkit-slider-thumb { opacity: 0; }
.onglet-territoire__alpha-plage--indetermine::-moz-range-thumb { opacity: 0; }
.onglet-territoire__alpha-saisie-wrap { display: inline-flex; align-items: center; gap: 2px; min-height: 2rem; padding: 0.25rem 0.45rem; border: 1px solid color-mix(in srgb, var(--cahier-default) 35%, transparent); background: transparent; }
.onglet-territoire__alpha-saisie { width: 5.5rem; min-width: 0; padding: 0; border: 0; background: transparent; color: inherit; font: 600 0.85rem/1.3 var(--font-body); font-variant-numeric: tabular-nums; text-align: right; }
.onglet-territoire__alpha-saisie:focus { outline: none; }
.onglet-territoire__alpha-saisie-wrap:focus-within { outline: 2px solid var(--red, var(--accent-primary)); outline-offset: 1px; }
.onglet-territoire__alpha-unite { color: var(--text-secondary); font: 600 0.85rem/1.3 var(--font-body); font-variant-numeric: tabular-nums; user-select: none; }
.onglet-territoire__actions { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
.onglet-territoire__filtre { min-width: 0; display: grid; gap: 6px; padding-top: 8px; border-top: 1px dashed color-mix(in srgb, var(--cahier-default) 22%, transparent); }
.onglet-territoire__filtre-editeur { min-width: 0; }
.onglet-territoire__territoire { position: relative; display: inline-flex; align-items: center; min-width: 0; max-width: 100%; }
.onglet-territoire__dialogue { width: min(560px, calc(100vw - 2 * var(--space-3, 12px))); max-width: 560px; }
/* Le dialogue vit dans la modale de Figure de l'Atelier : neutralise sa grille
   pleine hauteur (sélecteur profond `atelier-dialog-figure`) pour que ce
   dialogue de contenu court se dimensionne sur son contenu. */
.onglet-territoire__dialogue.onglet-territoire__dialogue :deep(.cahier-dialog__content) {
  grid-template-rows: none;
  align-content: start;
  height: auto;
  max-height: min(88dvh, 900px);
}
.onglet-territoire__dialogue-contenu { align-self: start; align-content: start; display: grid; gap: var(--space-3, 12px); min-width: 0; min-height: 0; max-height: calc(min(88dvh, 900px) - 124px); overflow: auto; }
.onglet-territoire__source { margin: 0; font: 500 0.88rem/1.35 var(--font-body); }
.onglet-territoire__avertissement { margin: 0; color: var(--red); font: var(--type-figure-legend); }
.onglet-territoire__groupe { align-content: start; display: grid; gap: 6px; margin: 0; padding: 0; border: 0; min-width: 0; }
.onglet-territoire__groupe legend { padding: 0; margin-bottom: 4px; color: var(--text-secondary); font: var(--type-figure-label); letter-spacing: var(--type-figure-label-tracking); }
.onglet-territoire__choix { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; font: 400 0.85rem/1.35 var(--font-body); cursor: pointer; }
.onglet-territoire__choix-nom { font-weight: 600; }
.onglet-territoire__choix-comptes { display: grid; flex-basis: 100%; gap: 2px; min-width: 0; padding-left: 22px; }
.onglet-territoire__choix-compte { color: var(--text-secondary); font: var(--type-figure-legend); }
.onglet-territoire__raison { margin: 0; color: var(--red); font: var(--type-figure-legend); }
.onglet-territoire__dialogue-actions { display: flex; align-items: center; justify-content: flex-end; gap: 8px; }
@media (max-width: 760px) {
  .onglet-territoire__item { align-items: flex-start; flex-direction: column; }
}
@media (max-width: 520px) {
  .onglet-territoire__dialogue.onglet-territoire__dialogue :deep(.cahier-dialog__content) { max-height: 94dvh; }
  .onglet-territoire__dialogue-contenu { max-height: calc(94dvh - 124px); }
}
</style>
