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
import { ArrowDownWideNarrow, ArrowUpNarrowWide, ChartBar, ChartColumn, GripVertical } from 'lucide-vue-next'

import {
  FIGURE_BARRES_AFFICHER_LIBELLE_CRENEAU_LABEL, FIGURE_BARRES_AFFICHER_NOM_BARRE_LABEL,
  FIGURE_BARRES_AJOUTER_DANS_GROUPE_LABEL, FIGURE_BARRES_COLONNES_LABEL,
  FIGURE_BARRES_EMPILER_LABEL, FIGURE_BARRES_HORS_GROUPE_LABEL, FIGURE_BARRES_LIBELLE_CRENEAU_LABEL,
  FIGURE_BARRES_LIBELLE_SOUS_BARRE_LABEL,
  FIGURE_BARRES_FILTRE_RETIRER_LABEL, FIGURE_BARRES_LIGNES_LABEL, FIGURE_BARRES_NON_DISPONIBLE_LABEL, FIGURE_BARRES_RETIRER_LABEL,
  FIGURE_SECTION_FILTRE_LABEL,
  FIGURE_BARRES_SANS_UNITE_LABEL, FIGURE_BARRES_TERRITOIRE_COLLECTIF_BOUTON_LABEL, FIGURE_BARRES_TERRITOIRE_COLLECTIF_LABEL,
  FIGURE_BARRES_TERRITOIRE_DEFAUT_LABEL, FIGURE_BARRES_TRIER_LABEL, FIGURE_BARRES_TRI_ASCENDANT_LABEL,
  FIGURE_BARRES_TRI_DESCENDANT_LABEL, FIGURE_BARRES_TRI_INTER_LABEL, FIGURE_BARRES_TRI_INTRA_LABEL,
  FIGURE_BARRES_TRI_MANUEL_LABEL, figureBarresSelectionMultipleLabel, figureBarresSousBarreLabel,
  figureTerritoireDeveloppeResumeLabel,
} from '@/cahier/content'
import type { Territoire } from '@/payload/types'
import CahierBarChart from '@/cahier/figure/marks/CahierBarChart.vue'
import MenuTerritoire from '@/cahier/MenuTerritoire.vue'
import {
  appliquerGlisserBarre, definirLibelleBarre, definirLibelleGroupe, definirNomVisibleBarre,
  definirNomVisibleGroupe, definirTerritoire, definirTerritoireBarres, degagerBarre, retirerFiltreSegment,
  retirerSegment,
} from '@/cahier/figure/barres/brouillon'
import { cleCibleSegment, idBarre, idGroupe, parserCibleSegment, sortSousBarresDe, sousBarres } from '@/cahier/figure/barres/types'
import type {
  FigureBarDropGesture, FigureBarModel, FigureBarSegmentModel, FigureBarSort, FigureBarsModel,
  FigureTerritoryBinding,
} from '@/cahier/figure/barres/types'
import { verbaliserFiltre } from '@/cahier/figure/core/filtre'
import { idParentModele, libelleTerritoireBinding } from '@/cahier/figure/core/generateur'
import type { FigureDiscoveryResource } from '@/cahier/figure/discovery'
import {
  nomBarreEcrite, nomGroupeAffiche as nomGroupeAfficheLoi, nomUniteAffiche,
} from '@/cahier/figure/core/noms'
import type { FigureBarsSpec } from '@/cahier/figure/types'
import { creerSelectionCles } from '@/cahier/figure/panneaux'

const props = defineProps<{
  spec: FigureBarsSpec
  modele: FigureBarsModel | null
  reference: readonly Territoire[]
  cahier: Territoire | null
  discovery?: readonly FigureDiscoveryResource[]
  unite: string | null
  loading: boolean
  /** La barre que le prochain choix de Cellule remplira, nommée par son id (de barre ou de groupe, #1452). */
  cible: { kind: 'nouvelle' } | { kind: 'segment'; barId: string } | { kind: 'groupe'; groupeId: string }
}>()

const emit = defineEmits<{
  'update:spec': [spec: FigureBarsSpec]
  ajouter: []
  empiler: [barId: string]
  ajouterDansGroupe: [groupeId: string]
}>()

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
  emit('update:spec', definirLibelleBarre(props.spec, barId, libelle))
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
  emit('update:spec', definirLibelleGroupe(props.spec, groupeId, libelle))
}

/** Résumé lisible du filtre d'un segment écrit (#1488), ou null s'il n'en porte pas. */
function resumeFiltreSegment(segmentIndex: number): string | null {
  const filtre = barreChoisie.value?.segments[segmentIndex]?.filtre
  return filtre
    ? verbaliserFiltre(filtre, { discovery: props.discovery ?? [], reference: props.reference })
      ?? (filtre.expression?.trim() || null)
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

function onTerritoireChoisi(barId: string | null, segmentIndex: number, territoire: Territoire): void {
  onTerritoire(barId, segmentIndex, { kind: 'fixed', type: territoire.type, id: territoire.territoire })
}

/** Le nom du territoire d'un segment, pour le déclencheur du menu. */
function libelleTerritoire(binding: FigureTerritoryBinding): string {
  return libelleTerritoireBinding(binding, props.reference)
}

const menuOuvert = ref<string | null>(null)
const menuAncre = ref<HTMLElement | null>(null)
const menuCollectifOuvert = ref(false)
const menuCollectifAncre = ref<HTMLElement | null>(null)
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

/** Geste collectif : le territoire choisi s'applique à tous les segments des barres sélectionnées, en une écriture. */
function surTerritoireCollectif(binding: FigureTerritoryBinding): void {
  menuCollectifOuvert.value = false
  if (!selection.value.length) return
  const next = definirTerritoireBarres(props.spec, selection.value, binding)
  if (next !== props.spec) emit('update:spec', next)
}

const noteCible = computed(() => {
  const cible = props.cible
  if (cible.kind === 'groupe') {
    const nom = props.modele?.groupes?.find((groupe) => groupe.id === cible.groupeId)?.name
    return nom
      ? `Le prochain indicateur choisi s’ajoutera dans le créneau « ${nom} ».`
      : 'Le prochain indicateur choisi s’ajoutera dans le créneau choisi.'
  }
  if (cible.kind !== 'segment') return "Le prochain indicateur choisi s'ajoutera au bout de l'axe."
  const nom = props.modele?.bars.find((barre) => (barre.id ?? barre.key) === cible.barId)?.name
  return nom
    ? `Le prochain indicateur choisi s'empilera sur « ${nom} ».`
    : 'Le prochain indicateur choisi s’empilera sur la barre choisie.'
})
</script>

<template>
  <div class="barres-canvas" data-barres-canvas :data-orientation="spec.orientation">
    <div class="barres-canvas__entete">
      <div class="barres-canvas__orientation" role="group" aria-label="Orientation">
        <button
          type="button"
          class="barres-canvas__bouton"
          data-orientation-barres="lignes"
          :aria-pressed="spec.orientation === 'lignes'"
          :aria-label="FIGURE_BARRES_LIGNES_LABEL"
          :title="FIGURE_BARRES_LIGNES_LABEL"
          @click="choisirOrientation('lignes')"
        ><ChartBar :size="16" aria-hidden="true" /></button>
        <button
          type="button"
          class="barres-canvas__bouton"
          data-orientation-barres="colonnes"
          :aria-pressed="spec.orientation === 'colonnes'"
          :aria-label="FIGURE_BARRES_COLONNES_LABEL"
          :title="FIGURE_BARRES_COLONNES_LABEL"
          @click="choisirOrientation('colonnes')"
        ><ChartColumn :size="16" aria-hidden="true" /></button>
      </div>
      <!-- Les deux tris indépendants (#1490) vivent dans la rangée d'en-tête, comme l'orientation :
           même bouton-icône, même état pressé, libellés complets en aria-label et infobulle. -->
      <div
        v-for="controle in controlesTri"
        :key="controle.cle"
        class="barres-canvas__tri-groupe"
        role="group"
        :aria-label="controle.label"
      >
        <span class="barres-canvas__tri-niveau">{{ controle.label }}</span>
        <div class="barres-canvas__segments-tri">
          <button
            v-for="option in optionsTri"
            :key="`${controle.cle}-${option.valeur}`"
            type="button"
            class="barres-canvas__bouton"
            v-bind="{ [controle.attribut]: option.valeur }"
            :aria-pressed="controle.courant === option.valeur"
            :aria-label="`${controle.label} : ${option.label}`"
            :title="`${FIGURE_BARRES_TRIER_LABEL} — ${controle.label} : ${option.label}`"
            @click="controle.choisir(option.valeur)"
          ><component :is="option.icone" :size="16" aria-hidden="true" /></button>
        </div>
      </div>
      <p class="barres-canvas__unite" data-unite>Unité : {{ unite ?? FIGURE_BARRES_SANS_UNITE_LABEL }}</p>
    </div>

    <!-- Même frontière que la page (#1452 revue) : le dessin est un objet, jamais un lieu de caret. -->
    <div ref="dessin" class="barres-canvas__dessin" data-dessin contenteditable="false" @click="surClicDessin">
      <CahierBarChart
        :bars="modeleAffiche"
        height="normal"
        :height-px="170"
        mode="lecteur"
        interactive
        toile
        segments-selectionnables
        :loading="loading"
        :selected-bars="selection"
        :selected-segments="selectionSegments.cles"
        @select-bar="surSelectionBar"
        @select-segment="surSelectionSegment"
        @touche-segment="surToucheSegment"
        @drop-bar="surGlisser"
        @edit-bar-label="surNomBarre"
        @edit-group-label="surNomGroupe"
        @add-bar="emit('ajouter')"
      />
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
      class="barres-canvas__panneau barres-canvas__panneau--collectif"
      data-panneau
      data-panneau-collectif
      :aria-label="figureBarresSelectionMultipleLabel(selection.length)"
    >
      <header class="barres-canvas__panneau-entete">
        <span class="barres-canvas__panneau-titre">{{ figureBarresSelectionMultipleLabel(selection.length) }}</span>
      </header>
      <span class="barres-canvas__territoire">
        <button
          type="button"
          class="barres-canvas__territoire-bouton"
          data-territoire-collectif
          aria-haspopup="menu"
          :aria-expanded="menuCollectifOuvert"
          :aria-label="FIGURE_BARRES_TERRITOIRE_COLLECTIF_LABEL"
          @click="menuCollectifAncre = $event.currentTarget as HTMLElement; menuCollectifOuvert = !menuCollectifOuvert"
        >{{ FIGURE_BARRES_TERRITOIRE_COLLECTIF_BOUTON_LABEL }}</button>
        <MenuTerritoire
          v-if="menuCollectifOuvert"
          :territoires="reference"
          teleporte
          :ancre="menuCollectifAncre"
          :libelle-cahier="`${FIGURE_BARRES_TERRITOIRE_DEFAUT_LABEL}${cahier ? ` (${cahier.nom})` : ''}`"
          :cahier-actif="territoireCollectifCahier"
          :actif="territoireCollectifFixe"
          @choisir-cahier="surTerritoireCollectif({ kind: 'cahier' })"
          @choisir="(territoire: Territoire) => surTerritoireCollectif({ kind: 'fixed', type: territoire.type, id: territoire.territoire })"
          @fermer="menuCollectifOuvert = false"
        />
      </span>
    </section>

    <section v-else-if="barreChoisie && selectionUnique !== null" class="barres-canvas__panneau" data-panneau :aria-label="figureBarresSousBarreLabel(indexChoisi + 1)">
      <header class="barres-canvas__panneau-entete">
        <span class="barres-canvas__panneau-titre">{{ nomChoisi.nom || figureBarresSousBarreLabel(indexChoisi + 1) }}</span>
        <span class="barres-canvas__panneau-valeur barres-canvas__panneau-total" data-total>{{ valeurEntete }}</span>
      </header>
      <label class="barres-canvas__nom">
        <span>{{ FIGURE_BARRES_LIBELLE_SOUS_BARRE_LABEL }}</span>
        <input
          type="text"
          data-libelle-barre
          maxlength="120"
          :value="nomChoisi.nom"
          :placeholder="nomChoisi.nomAutomatique"
          :aria-label="FIGURE_BARRES_LIBELLE_SOUS_BARRE_LABEL"
          @change="surNomBarre(selectionUnique!, ($event.target as HTMLInputElement).value)"
        />
      </label>
      <button
        v-if="barreNomDessine"
        type="button"
        class="barres-canvas__action"
        data-afficher-nom-barre
        :aria-pressed="nomBarreAffiche"
        @click="surVisibiliteNomBarre"
      >{{ FIGURE_BARRES_AFFICHER_NOM_BARRE_LABEL }}</button>
      <label v-if="groupeChoisi !== null && (groupeChoisi.barres.length > 1 || groupeChoisi.libelle) && idGroupeChoisi !== null" class="barres-canvas__libelle-groupe">
        <span>{{ FIGURE_BARRES_LIBELLE_CRENEAU_LABEL }}</span>
        <input
          type="text"
          data-libelle-groupe
          maxlength="120"
          :value="groupeModeleChoisi?.name ?? groupeChoisi.libelle ?? ''"
          :placeholder="groupeModeleChoisi?.defaultName ?? ''"
          :aria-label="FIGURE_BARRES_LIBELLE_CRENEAU_LABEL"
          @change="surNomGroupe(idGroupeChoisi!, ($event.target as HTMLInputElement).value)"
        />
      </label>
      <button
        v-if="groupeChoisi !== null && (groupeChoisi.barres.length > 1 || groupeChoisi.libelle) && idGroupeChoisi !== null"
        type="button"
        class="barres-canvas__action"
        data-afficher-nom-groupe
        :aria-pressed="nomGroupeChoisiAffiche"
        @click="surVisibiliteNomGroupe"
      >{{ FIGURE_BARRES_AFFICHER_LIBELLE_CRENEAU_LABEL }}</button>
      <ul class="barres-canvas__segments">
        <li
          v-for="(segment, segmentIndex) in barreChoisie.segments"
          :key="segmentIndex"
          class="barres-canvas__segment"
          :data-segment="`${indexChoisi}-${segmentIndex}`"
        >
          <span class="barres-canvas__segment-nom">{{ nomSegment(segmentIndex) }}</span>
          <span class="barres-canvas__segment-valeur" data-valeur>{{ valeurDe(segmentIndex) }}</span>
          <span v-if="resumeFiltreSegment(segmentIndex)" class="barres-canvas__segment-filtre" data-filtre-segment>{{ FIGURE_SECTION_FILTRE_LABEL }} : {{ resumeFiltreSegment(segmentIndex) }}</span>
          <span class="barres-canvas__territoire">
            <button
              type="button"
              class="barres-canvas__territoire-bouton"
              data-territoire-declencheur
              aria-haspopup="menu"
              :aria-expanded="menuOuvert === `${selectionUnique}:${segmentIndex}`"
              :aria-label="`Territoire : ${libelleTerritoire(segment.territory)}`"
              @click="menuAncre = $event.currentTarget as HTMLElement; menuOuvert = menuOuvert === `${selectionUnique}:${segmentIndex}` ? null : `${selectionUnique}:${segmentIndex}`"
            >{{ libelleTerritoire(segment.territory) }}</button>
            <MenuTerritoire
              v-if="menuOuvert === `${selectionUnique}:${segmentIndex}`"
              :territoires="reference"
              teleporte
              :ancre="menuAncre"
              :libelle-cahier="`${FIGURE_BARRES_TERRITOIRE_DEFAUT_LABEL}${cahier ? ` (${cahier.nom})` : ''}`"
              :cahier-actif="segment.territory.kind === 'cahier'"
              :actif="segment.territory.kind === 'fixed' ? segment.territory.id : null"
              @choisir-cahier="onTerritoire(selectionUnique, segmentIndex, { kind: 'cahier' })"
              @choisir="(territoire: Territoire) => onTerritoireChoisi(selectionUnique, segmentIndex, territoire)"
              @fermer="menuOuvert = null"
            />
          </span>
          <button
            v-if="segment.filtre !== undefined"
            type="button"
            class="barres-canvas__action"
            data-retirer-filtre-segment
            :aria-label="`${FIGURE_BARRES_FILTRE_RETIRER_LABEL} — ${nomSegment(segmentIndex)}`"
            @click="surRetirerFiltreSegment(selectionUnique!, segmentIndex)"
          >{{ FIGURE_BARRES_FILTRE_RETIRER_LABEL }}</button>
          <button
            type="button"
            class="barres-canvas__action"
            :aria-label="`${FIGURE_BARRES_RETIRER_LABEL} ${nomSegment(segmentIndex)}`"
            @click="surRetrait(selectionUnique!, segmentIndex)"
          >{{ FIGURE_BARRES_RETIRER_LABEL }}</button>
        </li>
      </ul>
      <div class="barres-canvas__actions">
        <button type="button" class="barres-canvas__action" @click="emit('empiler', selectionUnique!)">{{ FIGURE_BARRES_EMPILER_LABEL }}</button>
        <button
          v-if="idGroupeChoisi !== null"
          type="button"
          class="barres-canvas__action"
          data-ajouter-dans-groupe
          @click="emit('ajouterDansGroupe', idGroupeChoisi)"
        >{{ FIGURE_BARRES_AJOUTER_DANS_GROUPE_LABEL }}</button>
        <button
          v-if="groupeChoisi !== null && groupeChoisi.barres.length > 1"
          type="button"
          class="barres-canvas__action"
          data-degager-groupe
          @click="surDegager"
        >{{ FIGURE_BARRES_HORS_GROUPE_LABEL }}</button>
      </div>
    </section>
    <p v-else class="barres-canvas__hint">Sélectionnez une barre du dessin pour régler ses Cellules.</p>

    <p class="barres-canvas__cible" aria-live="polite">{{ noteCible }}</p>
  </div>
</template>

<style scoped>
.barres-canvas { display: grid; gap: var(--space-2, 8px); min-width: 0; border: 1px solid color-mix(in srgb, var(--cahier-default) 22%, transparent); padding: var(--space-2, 8px); }
.barres-canvas__entete { display: flex; flex-wrap: wrap; align-items: center; justify-content: flex-start; gap: 8px; }
.barres-canvas__orientation { display: inline-flex; gap: 4px; }
.barres-canvas__tri-groupe { display: inline-flex; align-items: center; gap: 4px; min-width: 0; }
.barres-canvas__tri-niveau { font: var(--type-figure-label); color: var(--text-secondary); white-space: nowrap; }
.barres-canvas__segments-tri { display: inline-flex; gap: 4px; min-width: 0; }
.barres-canvas__bouton { min-height: 1.9rem; padding: 0.15rem 0.6rem; border: 1px solid color-mix(in srgb, var(--cahier-default) 30%, transparent); background: transparent; color: inherit; font: 500 0.85rem/1.3 var(--font-body); cursor: pointer; }
.barres-canvas__bouton[aria-pressed="true"] { background: var(--ink); color: var(--paper); border-color: var(--ink); }
.barres-canvas__unite { margin: 0 0 0 auto; color: var(--text-secondary); font: var(--type-figure-legend); }
.barres-canvas__dessin { min-width: 0; }
.barres-canvas__panneau { min-width: 0; display: grid; gap: 4px; padding: 6px; border: 1px solid color-mix(in srgb, var(--cahier-default) 16%, transparent); background: color-mix(in srgb, var(--paper) 92%, var(--cahier-default)); }
.barres-canvas__panneau-entete { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; min-width: 0; }
.barres-canvas__panneau-titre { font: 600 0.9rem/1.3 var(--font-body); min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; flex: 1 1 8rem; }
.barres-canvas__panneau-valeur { font: 600 0.85rem/1.3 var(--font-body); font-variant-numeric: tabular-nums; white-space: nowrap; }
.barres-canvas__segments { min-width: 0; list-style: none; margin: 0; padding: 0; display: grid; gap: 3px; }
.barres-canvas__actions { display: flex; flex-wrap: wrap; gap: 4px; }
.barres-canvas__segment { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; padding: 3px 0; border-top: 1px dashed color-mix(in srgb, var(--cahier-default) 18%, transparent); }
.barres-canvas__segment-nom { font: 400 0.82rem/1.3 var(--font-body); min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; flex: 1 1 7rem; }
.barres-canvas__segment-valeur { font: 500 0.82rem/1.3 var(--font-body); font-variant-numeric: tabular-nums; white-space: nowrap; }
.barres-canvas__territoire { position: relative; display: inline-flex; align-items: center; min-width: 0; max-width: 100%; flex: 0 1 auto; }
.barres-canvas__territoire-bouton { max-width: 14rem; min-height: 1.8rem; padding: 0 0.4rem; border: 1px solid color-mix(in srgb, var(--cahier-default) 25%, transparent); background: transparent; color: inherit; font: 400 0.8rem/1.2 var(--font-body); cursor: pointer; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.barres-canvas__action { min-height: 1.8rem; padding: 0 0.5rem; border: 1px solid color-mix(in srgb, var(--cahier-default) 35%, transparent); background: transparent; color: var(--text-secondary); font: 500 0.78rem/1.2 var(--font-body); cursor: pointer; }
.barres-canvas__action:hover:not(:disabled) { color: var(--red); border-color: var(--red); }
.barres-canvas__action:disabled { opacity: 0.45; cursor: not-allowed; }
.barres-canvas__hint, .barres-canvas__cible { margin: 0; color: var(--text-secondary); font: var(--type-figure-legend); }
.barres-canvas__raisons { position: absolute; width: 1px; height: 1px; margin: 0; padding: 0; overflow: hidden; clip-path: inset(50%); white-space: nowrap; border: 0; }
.barres-canvas__action[aria-pressed="true"] { background: var(--ink); color: var(--paper); border-color: var(--ink); }
.barres-canvas__nom, .barres-canvas__libelle-groupe { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; font: var(--type-figure-legend); color: var(--text-secondary); }
.barres-canvas__nom input, .barres-canvas__libelle-groupe input { flex: 1 1 10rem; min-width: 0; min-height: 1.8rem; padding: 0.15rem 0.4rem; border: 1px solid color-mix(in srgb, var(--cahier-default) 35%, transparent); background: transparent; color: inherit; font: 400 0.82rem/1.3 var(--font-body); }
@media (max-width: 760px) {
  .barres-canvas__territoire { flex: 1 1 9rem; }
  .barres-canvas__territoire-bouton { width: 100%; max-width: 100%; text-align: left; }
}
</style>
