<script setup lang="ts">
/**
 * La toile de Barres (#1369) : une maquette vivante de la Figure.
 *
 * Le dessin est le même composant que la Figure rendue (`CahierBarChart`),
 * en petit et interactif : cliquer une barre la sélectionne, la faire glisser
 * la réordonne, « + » ferme l'axe. Le panneau montre la barre choisie (ses
 * Cellules, leur territoire, « Empiler », « Retirer ») ; la recherche des
 * indicateurs reste sous la toile, dans le choix des données.
 */
import { computed, ref, watch } from 'vue'
import type { Component } from 'vue'
import { ArrowDownWideNarrow, ArrowUpNarrowWide, ChartBar, ChartColumn, FolderMinus, FolderPlus, GripVertical, Layers } from 'lucide-vue-next'
import AppIcon from '@/components/AppIcon.vue'

import '../toile/toile.css'

import {
  FIGURE_BARRES_AFFICHER_LIBELLE_CRENEAU_LABEL, FIGURE_BARRES_AFFICHER_NOM_BARRE_LABEL,
  FIGURE_BARRES_AJOUTER_DANS_GROUPE_LABEL, FIGURE_BARRES_CIBLE_NOUVEAU_TEXT, FIGURE_BARRES_COLONNES_LABEL,
  FIGURE_BARRES_EMPILER_LABEL, FIGURE_BARRES_HINT_TEXT, FIGURE_BARRES_HORS_GROUPE_LABEL, FIGURE_BARRES_LIBELLE_CRENEAU_LABEL,
  FIGURE_BARRES_LIBELLE_SOUS_BARRE_LABEL,
  FIGURE_BARRES_FILTRE_RETIRER_LABEL, FIGURE_BARRES_LIGNES_LABEL, FIGURE_BARRES_NON_DISPONIBLE_LABEL, FIGURE_BARRES_RETIRER_LABEL,
  FIGURE_SECTION_FILTRE_LABEL,
  FIGURE_BARRES_TERRITOIRE_COLLECTIF_BOUTON_LABEL, FIGURE_BARRES_TERRITOIRE_COLLECTIF_LABEL,
  FIGURE_BARRES_TRIER_LABEL, FIGURE_BARRES_TRI_ASCENDANT_LABEL,
  FIGURE_BARRES_TRI_DESCENDANT_LABEL, FIGURE_BARRES_TRI_INTER_LABEL, FIGURE_BARRES_TRI_INTRA_LABEL,
  FIGURE_BARRES_TRI_MANUEL_LABEL, FIGURE_BARRES_ORIENTATION_LABEL, FIGURE_TERRITOIRE_ALPHA_LABEL,
  figureBarresCibleEmpilerLabel, figureBarresCibleGroupeLabel, figureBarresSelectionMultipleLabel,
  figureBarresSousBarreLabel, figureTerritoireAriaLabel, figureTerritoireDeveloppeResumeLabel,
  figureUniteLabel,
} from '@/cahier/content'
import type { Territoire } from '@/payload/types'
import CahierBarChart from '@/cahier/figure/marks/CahierBarChart.vue'
import {
  appliquerGlisserBarre, definirAlphaSegment, definirNomVisibleBarre,
  definirNomVisibleGroupe, definirTerritoire, definirTerritoireBarres, degagerBarre, retirerFiltreSegment,
  retirerSegment,
} from '@/cahier/figure/barres/brouillon'
import { cleCibleSegment, idBarre, idGroupe, parserCibleSegment, sortSousBarresDe, sousBarres } from '@/cahier/figure/barres/types'
import type {
  FigureBarDropGesture, FigureBarModel, FigureBarSegmentModel, FigureBarSort, FigureBarsModel,
  FigureTerritoryBinding,
} from '@/cahier/figure/barres/types'
import { verbaliserFiltre } from '@/cahier/figure/core/filtre'
import { resoudreFiltreDepuisListe, type ListeConditionsCahier } from '@/cahier/conditions/listeCahier'
import { idParentModele, libelleTerritoireBinding } from '@/cahier/figure/core/generateur'
import type { FigureDiscoveryResource } from '@/cahier/figure/discovery'
import {
  nomBarreEcrite, nomGroupeAffiche as nomGroupeAfficheLoi, nomUniteAffiche,
} from '@/cahier/figure/core/noms'
import type { FigureBarsSpec, FigureSpacing } from '@/cahier/figure/types'
import { hauteurDessinFigurePx } from '@/cahier/figure/marks/cahierScatterGeometry'
import { stylesFigureReduite } from '@/cahier/figure/dialogue/toile'
import { HAUTEUR_FIGURE_DEFAUT, type AlignementFigure, type HauteurFigure } from '@/cahier/document'
import { creerSelectionCles } from '@/cahier/figure/panneaux'
import GroupeControles from '@/cahier/figure/toile/GroupeControles.vue'
import BoutonToile from '@/cahier/figure/toile/BoutonToile.vue'
import LigneSegmentToile from '@/cahier/figure/toile/LigneSegmentToile.vue'
import MenuTerritoireBouton from '@/cahier/figure/toile/MenuTerritoireBouton.vue'
import NoteCibleToile from '@/cahier/figure/toile/NoteCibleToile.vue'
import CahierColourScaleLegend from '@/cahier/figure/CahierColourScaleLegend.vue'
import CahierFigureLegend from '@/fiche/prototype/CahierFigureLegend.vue'
import type { FigureColourLegend, FigureLegendEntry } from '@/cahier/figure/core/types'

const props = defineProps<{
  spec: FigureBarsSpec
  /** La liste des Conditions du Cahier (#1654), pour verbaliser les filtres de segments (obligatoire : une liste absente en rendrait un faux, revue 3). */
  conditionsDuCahier: ListeConditionsCahier
  modele: FigureBarsModel | null
  reference: readonly Territoire[]
  cahier: Territoire | null
  discovery?: readonly FigureDiscoveryResource[]
  unite: string | null
  loading: boolean
  /** Les renommages partagés de l'axe des catégories (`spec.axes[catégorie].labelOverrides`). */
  labelOverrides?: Readonly<Record<string, string>>
  /** La barre que le prochain choix de Cellule remplira, nommée par son id (de barre ou de groupe, #1452). */
  cible: { kind: 'nouvelle' } | { kind: 'segment'; barId: string } | { kind: 'groupe'; groupeId: string }
  /**
   * Les segments de la portée de filtre choisis (#1663 revue round 4) : quand
   * fourni, les clics de segments pilotent la portée (`segmentPortee`) au lieu
   * de la sélection de renommage interne — la toile unique porte l'interaction.
   */
  segmentsPortee?: readonly string[]
  /** Le palier de hauteur de la Figure éditée (#1663 revue round 5) : la toile dessine à la hauteur de la page (défaut Normal, loi des facettes de rendu). */
  hauteurFigure?: HauteurFigure
  /** L'alignement du Brouillon (#1666) : marges de la page sur la boîte de la toile. */
  alignementFigure?: AlignementFigure
  /** La densité résolue de la Figure éditée : son écart s'ajoute au palier, comme en page. */
  espacement?: FigureSpacing
  /**
   * La figure réduite (#1663 revue round 10) : SEUL le dessin est disposé à la
   * largeur réelle puis réduit (`data-figure-contenu`, mesuré par l'hôte) ;
   * barre d'outils et panneau restent à 1:1 hors du transform.
   */
  largeurFigurePx?: number
  echelleFigure?: number
  largeurFigureReduitePx?: number
  hauteurFigureReduitePx?: number
  /**
   * La légende du Brouillon (#1666) : dessinée sous le graphique seulement si
   * l'élément `figureLegend` est présent (même présence que la page) ;
   * échelle numérique prioritaire, sinon les entrées du modèle.
   */
  legendPresent?: boolean
  legendEntries?: readonly FigureLegendEntry[]
  legendMarkColors?: Readonly<Record<string, string>>
  colourLegend?: FigureColourLegend | null
}>()

const emit = defineEmits<{
  'update:spec': [spec: FigureBarsSpec]
  segmentPortee: [barId: string, index: number]
  /** Renommer un libellé de catégorie (barre ou créneau) : la source partagée est écrite par l'hôte. */
  renameCategory: [cle: string, libelle: string | null]
  ajouter: []
  empiler: [barId: string]
  ajouterDansGroupe: [groupeId: string]
}>()

const stylesFigure = computed(() => stylesFigureReduite({
  largeurReellePx: props.largeurFigurePx ?? 0,
  largeurReduitePx: props.largeurFigureReduitePx ?? 0,
  hauteurReduitePx: props.hauteurFigureReduitePx ?? 0,
  echelle: props.echelleFigure ?? 1,
  alignement: props.alignementFigure,
}))

/** Les trois options de chaque tri segmenté (#1490), dans l'ordre du plus grand au plus manuel. */
const optionsTri: ReadonlyArray<{ valeur: FigureBarSort; label: string; icone: Component }> = [
  { valeur: 'descendant', label: FIGURE_BARRES_TRI_DESCENDANT_LABEL, icone: ArrowDownWideNarrow },
  { valeur: 'ascendant', label: FIGURE_BARRES_TRI_ASCENDANT_LABEL, icone: ArrowUpNarrowWide },
  { valeur: 'manuel', label: FIGURE_BARRES_TRI_MANUEL_LABEL, icone: GripVertical },
]

const MODELE_VIDE: FigureBarsModel = {
  orientation: 'colonnes', sort: 'manuel', sortSousBarres: 'manuel', percentScale: false, inclineLabels: false, barWidth: 'moyenne', repere: null,
  nameSource: 'cellule', colourSource: 'cellule', sharedName: '', unit: null,
  minimum: 0, maximum: 1, ticks: [0, 1], bars: [], groupes: [], legend: [], emptyText: null,
  toutesIndisponibles: true,
}

/**
 * La sélection collective est un ensemble d'ids stables de sous-barres (#1452,
 * #1453) : le tri dessiné ne la déplace jamais. Un clic bascule une barre ;
 * le panneau d'édition simple vit quand exactement une barre est choisie, le
 * panneau collectif (territoire commun) dès qu'il y en a plusieurs.
 */
const selection = ref<string[]>([])
const idsDesBarres = (): string[] => sousBarres(props.spec).map((sous) => idBarre(sous.barre, sous.indexPlat))
watch(
  () => idsDesBarres(),
  (ids, anciens) => {
    if (!ids.length) { selection.value = []; return }
    if (anciens) {
      const nouveaux = ids.filter((id) => !anciens.includes(id))
      if (nouveaux.length) { selection.value = [nouveaux[nouveaux.length - 1]!]; return }
      selection.value = selection.value.filter((id) => ids.includes(id))
      return
    }
    selection.value = selection.value.filter((id) => ids.includes(id))
  },
  { immediate: true },
)
/** Un clic bascule l'appartenance d'une barre à la sélection (multi-sélection par id stable). */
function surSelectionBar(barId: string): void {
  // Un membre généré (#1487) sélectionne sa sous-barre parente, seule unité
  // éditable dans la spec ; le panneau montre alors le binding développé.
  const cible = idParentModele(props.modele?.bars, barId)
  const ens = new Set(selection.value)
  if (ens.has(cible)) ens.delete(cible)
  else ens.add(cible)
  selection.value = idsDesBarres().filter((id) => ens.has(id))
}

const modeleAffiche = computed<FigureBarsModel>(() => props.modele ?? MODELE_VIDE)

/* ------------------------------------------------ sélection des segments (#1578) */
const dessin = ref<HTMLElement | null>(null)
const barresDessineesToile = computed(() => (
  modeleAffiche.value.bars.length
    ? modeleAffiche.value.bars
    : modeleAffiche.value.groupes.flatMap((groupe) => groupe.barres)
))
function raisonSegment(cle: string): string | null {
  const cible = parserCibleSegment(cle)
  if (!cible) return FIGURE_BARRES_NON_DISPONIBLE_LABEL
  const barre = barresDessineesToile.value.find((candidate) => (candidate.id ?? candidate.key) === cible.barId)
  const segment = barre?.segments[cible.segmentIndex]
  if (!barre || !segment || barre.missing || segment.value === null) return FIGURE_BARRES_NON_DISPONIBLE_LABEL
  return null
}
/** Le modèle de sélection partagé (#1578) sur les segments dessinés, dans l'ordre du dessin. */
const selectionSegments = creerSelectionCles(raisonSegment)
const clesSegmentsOrdonnees = computed(() => barresDessineesToile.value.flatMap((barre) => {
  const id = barre.id ?? barre.key
  return barre.segments.map((_, index) => cleCibleSegment(id, index))
}))
watch(clesSegmentsOrdonnees, (cles) => selectionSegments.synchroniser(cles), { immediate: true })
/** Les raisons lisibles des segments inéligibles (valeur absente, barre absente) (#1578). */
const raisonsSegmentsIndisponibles = computed(() => barresDessineesToile.value.flatMap((barre) => {
  if (barre.missing) return [`${barre.name} : ${FIGURE_BARRES_NON_DISPONIBLE_LABEL}`]
  return barre.segments
    .filter((segment) => segment.value === null)
    .map((segment) => `${segment.cellLabel} : ${FIGURE_BARRES_NON_DISPONIBLE_LABEL}${segment.reason ? ` : ${segment.reason}` : ''}`)
}))
function selectionnerBarreSeule(barId: string): void {
  const cible = idParentModele(props.modele?.bars, barId)
  if (idsDesBarres().includes(cible)) selection.value = [cible]
}
function surSelectionSegment(barId: string, segmentIndex: number, modifs?: { ctrl?: boolean; shift?: boolean }): void {
  if (props.segmentsPortee) { emit('segmentPortee', barId, segmentIndex); return }
  const m = { ctrl: Boolean(modifs?.ctrl), shift: Boolean(modifs?.shift) }
  selectionSegments.clic(cleCibleSegment(barId, segmentIndex), m, clesSegmentsOrdonnees.value)
  if (!m.ctrl && !m.shift) selectionnerBarreSeule(barId)
}
function focusSegment(barId: string, segmentIndex: number): void {
  const segments = dessin.value?.querySelectorAll<HTMLElement>('.cahier-barres__segment') ?? []
  for (const segment of segments) {
    const barre = segment.closest('[data-barre-id]')
    if (barre?.getAttribute('data-barre-id') === barId
      && segment.getAttribute('data-segment-index') === String(segmentIndex)) {
      segment.focus()
      return
    }
  }
}
function surToucheSegment(
  barId: string,
  segmentIndex: number,
  touche: ' ' | 'Enter' | 'ArrowUp' | 'ArrowDown',
  modifs: { shift: boolean },
): void {
  if (props.segmentsPortee && (touche === ' ' || touche === 'Enter')) {
    emit('segmentPortee', barId, segmentIndex)
    return
  }
  const cle = cleCibleSegment(barId, segmentIndex)
  const ordre = clesSegmentsOrdonnees.value
  if (touche === ' ' || touche === 'Enter') {
    selectionSegments.touche(cle, touche, ordre)
    if (touche === ' ' && selectionSegments.estSelectionne(cle)) selectionnerBarreSeule(barId)
    return
  }
  const voisin = selectionSegments.voisin(cle, touche, ordre)
  selectionSegments.touche(cle, touche, ordre, { shift: modifs.shift })
  if (!voisin) return
  const cible = parserCibleSegment(voisin)
  if (cible) focusSegment(cible.barId, cible.segmentIndex)
}
function surClicDessin(e: MouseEvent): void {
  const cible = e.target as Element | null
  if (cible?.closest?.('.cahier-barres__segment')) return
  selectionSegments.clicAilleurs()
}

const plats = computed(() => sousBarres(props.spec))
const selectionUnique = computed(() => (selection.value.length === 1 ? selection.value[0]! : null))
const selectionMultiple = computed(() => selection.value.length > 1)
const indexChoisi = computed(() => (selectionUnique.value === null
  ? -1
  : plats.value.findIndex((sous) => idBarre(sous.barre, sous.indexPlat) === selectionUnique.value)))
const barreChoisie = computed(() => (indexChoisi.value < 0 ? null : plats.value[indexChoisi.value]?.barre ?? null))
/** Le créneau de la sous-barre choisie, nommé par l'id de son groupe (#1452). */
const groupeChoisi = computed(() => (indexChoisi.value < 0 ? null : plats.value[indexChoisi.value]?.groupe ?? null))
const idGroupeChoisi = computed(() => {
  const sous = indexChoisi.value < 0 ? null : plats.value[indexChoisi.value]
  return sous ? idGroupe(sous.groupe, sous.indexGroupe) : null
})
const groupeModeleChoisi = computed(() => (idGroupeChoisi.value === null || !props.modele?.groupes
  ? null
  : props.modele.groupes.find((groupe) => groupe.id === idGroupeChoisi.value) ?? null))
const modeleChoisi = computed(() => (selectionUnique.value === null
  ? null
  : props.modele?.bars.find((barre) => (barre.id ?? barre.key) === selectionUnique.value) ?? null))
const nomChoisi = computed(() => (selectionUnique.value === null
  ? { nom: '', nomAutomatique: '' }
  : nomBarreEcrite(props.spec, props.modele, selectionUnique.value, {
    discovery: props.discovery,
    repli: figureBarresSousBarreLabel(Math.max(1, indexChoisi.value + 1)),
    overrides: props.labelOverrides,
  })))
/**
 * Le défaut de la figure et les surcharges de nom des unités (#1564) : lues
 * sur la spec écrite (une barre génératrice ou un créneau « nouveaux créneaux »
 * n'existe pas dans le modèle déployé), via la loi partagée des noms.
 */
const nomsAffichesDefaut = computed(() => props.modele?.namesVisible !== false)
const nomBarreAffiche = computed(() => nomUniteAffiche(barreChoisie.value?.showName, nomsAffichesDefaut.value))
const nomGroupeChoisiAffiche = computed(() => nomGroupeAfficheLoi(
  groupeChoisi.value ?? { barres: [] },
  nomsAffichesDefaut.value,
))
/** Le nom de la barre est ce que le dessin trace : créneau singleton sans libellé de créneau. */
const barreNomDessine = computed(() => {
  const groupe = groupeChoisi.value
  return Boolean(groupe && groupe.barres.length === 1 && !groupe.libelle?.trim())
})
/** Les membres déployés d'une sous-barre génératrice, dans l'ordre du modèle (#1488). */
const membresGeneres = computed<FigureBarModel[]>(() => (selectionUnique.value === null
  ? []
  : (props.modele?.bars ?? []).filter((barre) => barre.generatedBy === selectionUnique.value)))
const segmentsEcrits = computed(() => barreChoisie.value?.segments ?? [])
const aGenerateur = computed(() => segmentsEcrits.value.some((segment) => segment.territory.kind === 'generator'))

const nombre = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 })
function format(valeur: number): string { return nombre.format(valeur) }

/** Les segments de modèle qui portent un segment écrit générateur, via les membres `generatedBy`. */
function segmentsMembres(segmentIndex: number): FigureBarSegmentModel[] {
  const barre = barreChoisie.value
  const ecrit = barre?.segments[segmentIndex]
  if (!barre || !ecrit || ecrit.territory.kind !== 'generator') return []
  const nbGenerateurs = barre.segments.filter((segment) => segment.territory.kind === 'generator').length
  const segments: FigureBarSegmentModel[] = []
  for (const membre of membresGeneres.value) {
    if (membre.segments.length === barre.segments.length) {
      const segment = membre.segments[segmentIndex]
      if (segment) segments.push(segment)
    } else if (membre.segments.length === 1 && nbGenerateurs === 1) {
      segments.push(membre.segments[0]!)
    } else if (membre.segments.length) {
      const segment = membre.segments[Math.min(segmentIndex, membre.segments.length - 1)]
      if (segment) segments.push(segment)
    }
  }
  return segments
}

/** Résumé honnête d'un segment générateur : nombre de membres et absences, jamais un agrégat inventé. */
function resumeSegmentGenerateur(segmentIndex: number): string | null {
  const ecrit = barreChoisie.value?.segments[segmentIndex]
  if (!ecrit || ecrit.territory.kind !== 'generator') return null
  const segments = segmentsMembres(segmentIndex)
  if (!segments.length) {
    return props.loading ? '…' : figureTerritoireDeveloppeResumeLabel(0, ecrit.territory.level)
  }
  const sansValeur = segments.filter((segment) => segment.value === null).length
  return figureTerritoireDeveloppeResumeLabel(segments.length, ecrit.territory.level, sansValeur)
}

const resumeDeveloppeBarre = computed<string | null>(() => {
  if (!aGenerateur.value) return null
  const premier = segmentsEcrits.value.find((segment) => segment.territory.kind === 'generator')
  if (!premier || premier.territory.kind !== 'generator') return null
  const membres = membresGeneres.value
  if (!membres.length) {
    return props.loading ? '…' : figureTerritoireDeveloppeResumeLabel(0, premier.territory.level)
  }
  const sansValeur = membres.filter((membre) => membre.missing).length
  return figureTerritoireDeveloppeResumeLabel(membres.length, premier.territory.level, sansValeur)
})

const valeurEntete = computed<string>(() => {
  if (resumeDeveloppeBarre.value !== null) return resumeDeveloppeBarre.value
  const total = modeleChoisi.value?.total
  if (total === null || total === undefined) return props.loading ? '…' : FIGURE_BARRES_NON_DISPONIBLE_LABEL
  return format(total)
})

function nomSegment(segmentIndex: number): string {
  const ecrit = barreChoisie.value?.segments[segmentIndex]
  if (ecrit?.territory.kind === 'generator') return segmentsMembres(segmentIndex)[0]?.cellLabel ?? ''
  const duModele = modeleChoisi.value?.segments[segmentIndex]?.cellLabel
  if (duModele) return duModele
  return segmentsMembres(segmentIndex)[0]?.cellLabel ?? ''
}

function valeurDe(segmentIndex: number): string {
  const resume = resumeSegmentGenerateur(segmentIndex)
  if (resume !== null) return resume
  const segment = modeleChoisi.value?.segments[segmentIndex]
  if (!segment || segment.value === null) return props.loading ? '…' : FIGURE_BARRES_NON_DISPONIBLE_LABEL
  return `${format(segment.value)}${segment.unit ? ` ${segment.unit}` : ''}`
}

function choisirOrientation(orientation: FigureBarsSpec['orientation']): void {
  if (orientation === props.spec.orientation) return
  emit('update:spec', { ...props.spec, orientation })
}

/** Le tri des CRÉNEAUX entre eux (#1490) : l'autre niveau garde son tri. */
function choisirTriCreneaaux(sort: FigureBarSort): void {
  if (sort === props.spec.sort) return
  emit('update:spec', { ...props.spec, sort })
}

/** Le tri des SOUS-BARRES dans chaque créneau (#1490) : l'autre niveau garde son tri. */
function choisirTriSousBarres(sort: FigureBarSort): void {
  if (sort === sortSousBarresDe(props.spec)) return
  emit('update:spec', { ...props.spec, sortSousBarres: sort })
}

/** Un contrôle de tri de l'en-tête de la toile (#1490) : son niveau, son attribut de donnée et son tri courant. */
interface ControleTri {
  cle: 'creneaux' | 'sous-barres'
  label: string
  attribut: 'data-tri-creneaux' | 'data-tri-sous-barres'
  courant: FigureBarSort
  choisir: (sort: FigureBarSort) => void
}

/** Les deux contrôles de tri, rendus par une seule boucle de gabarit (#1490). */
const controlesTri = computed<ControleTri[]>(() => [
  {
    cle: 'creneaux', label: FIGURE_BARRES_TRI_INTER_LABEL,
    attribut: 'data-tri-creneaux', courant: props.spec.sort, choisir: choisirTriCreneaaux,
  },
  {
    cle: 'sous-barres', label: FIGURE_BARRES_TRI_INTRA_LABEL,
    attribut: 'data-tri-sous-barres', courant: sortSousBarresDe(props.spec), choisir: choisirTriSousBarres,
  },
])

/** Le dépôt d'un glisser (#1452) : une seule écriture de spec, au dépôt, depuis l'ordre dessiné. */
function surGlisser(geste: FigureBarDropGesture): void {
  const ordreDessineGroupes = modeleAffiche.value.groupes?.length
    ? modeleAffiche.value.groupes.map((groupe) => groupe.id)
    : props.spec.bars.map((groupe, i) => idGroupe(groupe, i))
  // Sous tri des sous-barres (#1490), le geste part aussi de l'ordre dessiné à
  // l'intérieur des créneaux.
  const ordreDessineBarres = modeleAffiche.value.groupes?.length
    ? modeleAffiche.value.groupes.flatMap((groupe) => groupe.barres.map((barre) => barre.id ?? barre.key))
    : plats.value.map((sous) => idBarre(sous.barre, sous.indexPlat))
  const next = appliquerGlisserBarre(props.spec, { ...geste, ordreDessineGroupes, ordreDessineBarres })
  if (next !== props.spec) emit('update:spec', next)
  selection.value = [geste.barId]
}

function surRetrait(barId: string, segmentIndex: number): void {
  const derniere = (barreChoisie.value?.segments.length ?? 0) === 1
  emit('update:spec', retirerSegment(props.spec, barId, segmentIndex))
  if (derniere) selection.value = selection.value.filter((id) => id !== barId)
}

function surNomBarre(barId: string, libelle: string | null): void {
  emit('renameCategory', barId, libelle)
}

function surVisibiliteNomBarre(): void {
  const id = selectionUnique.value
  if (id === null) return
  emit('update:spec', definirNomVisibleBarre(props.spec, id, !nomBarreAffiche.value))
}

function surVisibiliteNomGroupe(): void {
  const id = idGroupeChoisi.value
  if (id === null) return
  emit('update:spec', definirNomVisibleGroupe(props.spec, id, !nomGroupeChoisiAffiche.value))
}

function surNomGroupe(groupeId: string, libelle: string | null): void {
  emit('renameCategory', groupeId, libelle)
}

/** Résumé lisible du filtre d'un segment écrit (#1488), ou null s'il n'en porte pas. */
function resumeFiltreSegment(segmentIndex: number): string | null {
  const filtre = barreChoisie.value?.segments[segmentIndex]?.filtre
  return filtre
    ? verbaliserFiltre(resoudreFiltreDepuisListe(filtre, props.conditionsDuCahier).filtre, { discovery: props.discovery ?? [], reference: props.reference })
      ?? (filtre.trim() || null)
    : null
}

/** Retire le filtre du seul segment choisi (#1488) : la figure et les autres segments gardent le leur. */
function surRetirerFiltreSegment(barId: string, segmentIndex: number): void {
  emit('update:spec', retirerFiltreSegment(props.spec, cleCibleSegment(barId, segmentIndex)))
}

function surDegager(): void {
  if (selectionUnique.value === null) return
  emit('update:spec', degagerBarre(props.spec, selectionUnique.value))
}

function onTerritoire(barId: string | null, segmentIndex: number, binding: FigureTerritoryBinding): void {
  if (barId === null) return
  emit('update:spec', definirTerritoire(props.spec, barId, segmentIndex, binding))
}

function onAlpha(barId: string, segmentIndex: number, valeur: number): void {
  if (!Number.isFinite(valeur)) return
  const next = definirAlphaSegment(props.spec, barId, segmentIndex, valeur)
  if (next !== props.spec) emit('update:spec', next)
}

/** Le nom du territoire d'un segment, pour le déclencheur du menu. */
function libelleTerritoire(binding: FigureTerritoryBinding): string {
  return libelleTerritoireBinding(binding, props.reference)
}

const segmentsChoisis = computed(() => {
  const choisis = new Set(selection.value)
  return sousBarres(props.spec)
    .filter((sous) => choisis.has(idBarre(sous.barre, sous.indexPlat)))
    .flatMap((sous) => sous.barre.segments)
})
const territoireCollectifCahier = computed(() =>
  segmentsChoisis.value.length > 0 && segmentsChoisis.value.every((segment) => segment.territory.kind === 'cahier'))
const territoireCollectifFixe = computed<string | null>(() => {
  if (!segmentsChoisis.value.length) return null
  const fixes = segmentsChoisis.value.map((segment) => (segment.territory.kind === 'fixed' ? segment.territory.id : null))
  return fixes.every((id) => id !== null && id === fixes[0]) ? fixes[0]! : null
})
/** Le rattachement commun des barres sélectionnées, ou null quand ils diffèrent. */
const bindingCollectif = computed<FigureTerritoryBinding | null>(() => {
  if (!segmentsChoisis.value.length) return null
  if (territoireCollectifCahier.value) return { kind: 'cahier' }
  if (territoireCollectifFixe.value !== null) {
    const premier = segmentsChoisis.value.find((segment) => segment.territory.kind === 'fixed')
    if (premier?.territory.kind === 'fixed') return premier.territory
  }
  return null
})

/** Geste collectif : le territoire choisi s'applique à tous les segments des barres sélectionnées, en une écriture. */
function surTerritoireCollectif(binding: FigureTerritoryBinding): void {
  if (!selection.value.length) return
  const next = definirTerritoireBarres(props.spec, selection.value, binding)
  if (next !== props.spec) emit('update:spec', next)
}

const noteCible = computed(() => {
  const cible = props.cible
  if (cible.kind === 'groupe') {
    const nom = props.modele?.groupes?.find((groupe) => groupe.id === cible.groupeId)?.name
    return figureBarresCibleGroupeLabel(nom)
  }
  if (cible.kind !== 'segment') return FIGURE_BARRES_CIBLE_NOUVEAU_TEXT
  const nom = props.modele?.bars.find((barre) => (barre.id ?? barre.key) === cible.barId)?.name
  return figureBarresCibleEmpilerLabel(nom)
})
</script>

<template>
  <div class="barres-canvas toile-canvas" data-barres-canvas :data-orientation="spec.orientation">
    <!-- Épinglable sur téléphone (#1663 revue round 12) : slot d'outils du panneau
         (portée du filtre), barre d'outils et figure restent ensemble en tête ;
         les éditeurs par ligne ci-dessous défilent sous cet ensemble. -->
    <div class="canvas-epingle">
      <slot name="outils" />
    <div class="barres-canvas__entete toile-entete" data-figure-outils>
      <GroupeControles :label="FIGURE_BARRES_ORIENTATION_LABEL" sans-libelle>
        <BoutonToile
          data-orientation-barres="lignes"
          :presse="spec.orientation === 'lignes'"
          :aria-label="FIGURE_BARRES_LIGNES_LABEL"
          :title="FIGURE_BARRES_LIGNES_LABEL"
          @click="choisirOrientation('lignes')"
        ><ChartBar :size="16" aria-hidden="true" /></BoutonToile>
        <BoutonToile
          data-orientation-barres="colonnes"
          :presse="spec.orientation === 'colonnes'"
          :aria-label="FIGURE_BARRES_COLONNES_LABEL"
          :title="FIGURE_BARRES_COLONNES_LABEL"
          @click="choisirOrientation('colonnes')"
        ><ChartColumn :size="16" aria-hidden="true" /></BoutonToile>
      </GroupeControles>
      <!-- Les deux tris indépendants (#1490) vivent dans la rangée d'en-tête, comme l'orientation :
           même bouton-icône, même état pressé, libellés complets en aria-label et infobulle. -->
      <GroupeControles
        v-for="controle in controlesTri"
        :key="controle.cle"
        :label="controle.label"
      >
        <BoutonToile
          v-for="option in optionsTri"
          :key="`${controle.cle}-${option.valeur}`"
          v-bind="{ [controle.attribut]: option.valeur }"
          :presse="controle.courant === option.valeur"
          :aria-label="`${controle.label} : ${option.label}`"
          :title="`${FIGURE_BARRES_TRIER_LABEL} — ${controle.label} : ${option.label}`"
          @click="controle.choisir(option.valeur)"
        ><component :is="option.icone" :size="16" aria-hidden="true" /></BoutonToile>
      </GroupeControles>
      <p class="barres-canvas__unite toile-aide" data-unite>{{ figureUniteLabel(unite) }}</p>
    </div>

    <!-- Même frontière que la page (#1452 revue) : le dessin est un objet, jamais un lieu de caret.
         Seul ce dessin entre dans le transform de réduction (#1663 revue round 10). -->
    <div class="canvas-figure" :style="stylesFigure.boite">
      <div class="canvas-figure__contenu" data-figure-contenu :style="stylesFigure.contenu">
        <div ref="dessin" class="barres-canvas__dessin" data-dessin contenteditable="false" @click="surClicDessin">
      <CahierBarChart
        :bars="modeleAffiche"
        :height="props.hauteurFigure ?? HAUTEUR_FIGURE_DEFAUT"
        :height-px="hauteurDessinFigurePx(props.hauteurFigure ?? HAUTEUR_FIGURE_DEFAUT, props.espacement)"
        mode="lecteur"
        interactive
        toile
        segments-selectionnables
        :loading="loading"
        :selected-bars="selection"
        :selected-segments="props.segmentsPortee ?? selectionSegments.cles"
        @select-bar="surSelectionBar"
        @select-segment="surSelectionSegment"
        @touche-segment="surToucheSegment"
        @drop-bar="surGlisser"
        @edit-bar-label="surNomBarre"
        @edit-group-label="surNomGroupe"
        @add-bar="emit('ajouter')"
      />
        </div>
        <!-- La légende du Brouillon (#1666) : échelle ou entrées du modèle, seulement si l'élément est présent. -->
        <CahierColourScaleLegend v-if="legendPresent && colourLegend" :legend="colourLegend" />
        <CahierFigureLegend v-else-if="legendPresent && legendEntries?.length" :entries="legendEntries" :mark-colors="legendMarkColors" />

      </div>
    </div>
    </div>
    <p
      v-if="raisonsSegmentsIndisponibles.length"
      class="barres-canvas__raisons"
      role="status"
      data-raisons-segments
    >
      {{ raisonsSegmentsIndisponibles.join(' · ') }}
    </p>

    <section
      v-if="selectionMultiple"
      class="barres-canvas__panneau toile-panneau"
      data-panneau
      data-panneau-collectif
      :aria-label="figureBarresSelectionMultipleLabel(selection.length)"
    >
      <header class="barres-canvas__panneau-entete toile-entete">
        <span class="barres-canvas__panneau-titre">{{ figureBarresSelectionMultipleLabel(selection.length) }}</span>
      </header>
      <MenuTerritoireBouton
        :territoires="reference"
        :cahier="cahier"
        :binding="bindingCollectif"
        :libelle="FIGURE_BARRES_TERRITOIRE_COLLECTIF_BOUTON_LABEL"
        :ariaLabel="FIGURE_BARRES_TERRITOIRE_COLLECTIF_LABEL"
        :declencheur-attributs="{ 'data-territoire-collectif': '' }"
        @choisir="surTerritoireCollectif"
      />
    </section>

    <section v-else-if="barreChoisie && selectionUnique !== null" class="barres-canvas__panneau toile-panneau" data-panneau :aria-label="figureBarresSousBarreLabel(indexChoisi + 1)">
      <header class="barres-canvas__panneau-entete toile-entete">
        <span class="barres-canvas__panneau-titre">{{ nomChoisi.nom || figureBarresSousBarreLabel(indexChoisi + 1) }}</span>
        <span class="barres-canvas__panneau-valeur barres-canvas__panneau-total" data-total>{{ valeurEntete }}</span>
      </header>
      <label class="barres-canvas__nom toile-champ-libelle">
        <span>{{ FIGURE_BARRES_LIBELLE_SOUS_BARRE_LABEL }}</span>
        <input
          type="text"
          class="toile-champ"
          data-libelle-barre
          maxlength="120"
          :value="nomChoisi.nom"
          :placeholder="nomChoisi.nomAutomatique"
          :aria-label="FIGURE_BARRES_LIBELLE_SOUS_BARRE_LABEL"
          @change="surNomBarre(selectionUnique!, ($event.target as HTMLInputElement).value)"
        />
      </label>
      <label v-if="barreNomDessine" class="toile-bascule">
        <input
          type="checkbox"
          data-afficher-nom-barre
          :checked="nomBarreAffiche"
          @change="surVisibiliteNomBarre"
        />
        <span>{{ FIGURE_BARRES_AFFICHER_NOM_BARRE_LABEL }}</span>
      </label>
      <label v-if="groupeChoisi !== null && (groupeChoisi.barres.length > 1 || groupeChoisi.libelle) && idGroupeChoisi !== null" class="barres-canvas__libelle-groupe toile-champ-libelle">
        <span>{{ FIGURE_BARRES_LIBELLE_CRENEAU_LABEL }}</span>
        <input
          type="text"
          class="toile-champ"
          data-libelle-groupe
          maxlength="120"
          :value="groupeModeleChoisi?.name ?? (idGroupeChoisi !== null ? labelOverrides?.[idGroupeChoisi] : undefined) ?? groupeChoisi.libelle ?? ''"
          :placeholder="groupeModeleChoisi?.defaultName ?? ''"
          :aria-label="FIGURE_BARRES_LIBELLE_CRENEAU_LABEL"
          @change="surNomGroupe(idGroupeChoisi!, ($event.target as HTMLInputElement).value)"
        />
      </label>
      <label
        v-if="groupeChoisi !== null && (groupeChoisi.barres.length > 1 || groupeChoisi.libelle) && idGroupeChoisi !== null"
        class="toile-bascule"
      >
        <input
          type="checkbox"
          data-afficher-nom-groupe
          :checked="nomGroupeChoisiAffiche"
          @change="surVisibiliteNomGroupe"
        />
        <span>{{ FIGURE_BARRES_AFFICHER_LIBELLE_CRENEAU_LABEL }}</span>
      </label>
      <ul class="barres-canvas__segments">
        <LigneSegmentToile
          v-for="(segment, segmentIndex) in barreChoisie.segments"
          :key="segmentIndex"
          :nom="nomSegment(segmentIndex)"
          :valeur="valeurDe(segmentIndex)"
          :filtre-resume="resumeFiltreSegment(segmentIndex) ? `${FIGURE_SECTION_FILTRE_LABEL} : ${resumeFiltreSegment(segmentIndex)}` : null"
          :binding="segment.territory"
          :alpha="segment.alpha"
          :reference="reference"
          :cahier="cahier"
          :libelle-retirer="FIGURE_BARRES_RETIRER_LABEL"
          :libelle-retirer-filtre="FIGURE_BARRES_FILTRE_RETIRER_LABEL"
          :ariaTerritoire="figureTerritoireAriaLabel(libelleTerritoire(segment.territory))"
          :ariaAlpha="`${FIGURE_TERRITOIRE_ALPHA_LABEL} — ${nomSegment(segmentIndex)}`"
          :ariaRetirer="`${FIGURE_BARRES_RETIRER_LABEL} ${nomSegment(segmentIndex)}`"
          :ariaRetirerFiltre="`${FIGURE_BARRES_FILTRE_RETIRER_LABEL} — ${nomSegment(segmentIndex)}`"
          :attributs-ligne="{ 'data-segment': `${indexChoisi}-${segmentIndex}` }"
          :attributs-filtre="{ 'data-filtre-segment': '' }"
          :attributs-alpha="{ 'data-alpha-segment': '' }"
          :attributs-retirer-filtre="{ 'data-retirer-filtre-segment': '' }"
          :attributs-retirer="{ 'data-retirer-segment': '' }"
          @choisir-territoire="(binding) => onTerritoire(selectionUnique, segmentIndex, binding)"
          @changer-alpha="(valeur) => onAlpha(selectionUnique!, segmentIndex, valeur)"
          @retirer-filtre="surRetirerFiltreSegment(selectionUnique!, segmentIndex)"
          @retirer="surRetrait(selectionUnique!, segmentIndex)"
        />
      </ul>
      <div class="barres-canvas__actions">
        <button type="button" class="toile-bouton" @click="emit('empiler', selectionUnique!)"><AppIcon :icone="Layers" :taille="14" />{{ FIGURE_BARRES_EMPILER_LABEL }}</button>
        <button
          v-if="idGroupeChoisi !== null"
          type="button"
          class="toile-bouton"
          data-ajouter-dans-groupe
          @click="emit('ajouterDansGroupe', idGroupeChoisi)"
        ><AppIcon :icone="FolderPlus" :taille="14" />{{ FIGURE_BARRES_AJOUTER_DANS_GROUPE_LABEL }}</button>
        <button
          v-if="groupeChoisi !== null && groupeChoisi.barres.length > 1"
          type="button"
          class="toile-bouton"
          data-degager-groupe
          @click="surDegager"
        ><AppIcon :icone="FolderMinus" :taille="14" />{{ FIGURE_BARRES_HORS_GROUPE_LABEL }}</button>
      </div>
    </section>
    <p v-else class="toile-aide">{{ FIGURE_BARRES_HINT_TEXT }}</p>
    <NoteCibleToile :texte="noteCible" />
  </div>
</template>

<style scoped>
.barres-canvas__entete { justify-content: flex-start; gap: 8px; }
.barres-canvas__unite { margin: 0 0 0 auto; }
.barres-canvas__dessin { min-width: 0; }
.barres-canvas__panneau-entete { gap: 6px; }
.barres-canvas__panneau-titre { font: 600 0.9rem/1.3 var(--font-body); min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; flex: 1 1 8rem; }
.barres-canvas__panneau-valeur { font: 600 0.85rem/1.3 var(--font-body); font-variant-numeric: tabular-nums; white-space: nowrap; }
.barres-canvas__segments { min-width: 0; list-style: none; margin: 0; padding: 0; display: grid; gap: 0; }
.barres-canvas__actions { display: flex; flex-wrap: wrap; gap: 4px; }
.barres-canvas__nom, .barres-canvas__libelle-groupe { flex: 1 1 12rem; }
.barres-canvas__nom input, .barres-canvas__libelle-groupe input { flex: 1 1 10rem; }
.barres-canvas__raisons { position: absolute; width: 1px; height: 1px; margin: 0; padding: 0; overflow: hidden; clip-path: inset(50%); white-space: nowrap; border: 0; }
</style>
