<script setup lang="ts">
/**
 * La toile de l'Anneau (#1575) : une maquette vivante de la Figure. Le dessin
 * est le composant partagé `CahierAnneauChart`, en petit et interactif ; la
 * sélection des parts passe par le modèle de sélection « façon bureau » partagé
 * (#1578), et chaque part s'édite en place (territoire, alpha, filtre retiré)
 * comme aux Barres.
 */
import { computed, ref, watch } from 'vue'
import type { Component } from 'vue'
import { ArrowDownWideNarrow, ArrowUpNarrowWide, GripVertical } from 'lucide-vue-next'

import {
  FIGURE_ANNEAU_BASCULER_COTE_A_COTE_LABEL, FIGURE_ANNEAU_CIBLE_NOUVEAU_TEXT,
  FIGURE_ANNEAU_CONCENTRIQUES_LABEL, FIGURE_ANNEAU_COTE_A_COTE_LABEL,
  FIGURE_ANNEAU_DISPOSITION_LABEL, FIGURE_ANNEAU_ECHELLE_CHACUN_LABEL,
  FIGURE_ANNEAU_ECHELLE_COMMUN_AIDE_TEXT, FIGURE_ANNEAU_ECHELLE_COMMUN_LABEL,
  FIGURE_ANNEAU_ECHELLE_LABEL, FIGURE_ANNEAU_HINT_TEXT,
  FIGURE_ANNEAU_NOUVEL_ANNEAU_LABEL, FIGURE_ANNEAU_RETIRER_ANNEAU_LABEL,
  FIGURE_ANNEAU_RETIRER_PART_LABEL, FIGURE_ANNEAU_TOUR_CELLULE_LABEL,
  FIGURE_ANNEAU_TOUR_LABEL, FIGURE_ANNEAU_TOUR_NOMBRE_LABEL,
  FIGURE_ANNEAU_TOUR_NOMBRE_PLACEHOLDER, FIGURE_ANNEAU_TOUR_POURCENT_LABEL,
  FIGURE_ANNEAU_TOUR_SOMME_LABEL, FIGURE_ANNEAU_TOUR_SANS_INDICATEUR_TEXT,
  FIGURE_ANNEAU_TOUR_TERRITOIRE_LABEL, FIGURE_ANNEAU_TOUR_UTILISER_CHOISI_LABEL,
  FIGURE_ANNEAU_LABEL,
  FIGURE_ANNEAU_TRI_LABEL, FIGURE_BARRES_FILTRE_RETIRER_LABEL,
  FIGURE_BARRES_NON_DISPONIBLE_LABEL, FIGURE_BARRES_TRI_ASCENDANT_LABEL,
  FIGURE_BARRES_TRI_DESCENDANT_LABEL, FIGURE_BARRES_TRI_MANUEL_LABEL,
  FIGURE_BARRES_TRIER_LABEL, FIGURE_TERRITOIRE_ALPHA_LABEL,
  figureAnneauCibleAnneauLabel, figureAnneauLabel, figureAnneauPartLabel,
  figureTerritoireAriaLabel, figureTerritoireCahierLabel, figureValeurIndisponibleLabel,
} from '@/cahier/content'
import type { Territoire } from '@/payload/types'
import { celluleTexte, resourceForCell } from '@/atelier/celluleLabels'
import MenuTerritoire from '@/cahier/MenuTerritoire.vue'
import CahierAnneauChart from './CahierAnneauChart.vue'
import {
  type CibleAnneau,
} from './brouillon'
import {
  definirAlphaPart, definirLibelleAnneau, definirTerritoirePart, definirTourComplet,
  definirDispositionAnneau, definirEchelleAnneau, definirTriAnneau, idAnneau,
  retirerAnneau, retirerFiltrePart, retirerPartAnneau, tourCompletEffectif,
  uniteVerrouilleeAnneau, unitesPartageesAnneau, parserClePartAnneau, clePartAnneau,
} from './brouillon'
import {
  FIGURE_ANNEAU_MAX_CONCENTRIQUES,
  type FigureAnneauModel, type FigureAnneauPartModel, type FigureAnneauRing,
  type FigureAnneauSpec, type FigureAnneauTourComplet,
} from './types'
import type { FigureSort } from '../core/tri'
import type { FigureCell } from '../types'
import { libelleTerritoireBinding } from '../core/generateur'
import { verbaliserFiltre } from '../core/filtre'
import { creerSelectionCles } from '../panneaux'
import type { FigureDiscoveryResource } from '../discovery'
import type { FigureTerritoryBinding } from '../core/segment'

const props = withDefaults(defineProps<{
  spec: FigureAnneauSpec
  modele: FigureAnneauModel | null
  reference: readonly Territoire[]
  cahier: Territoire | null
  discovery?: readonly FigureDiscoveryResource[]
  cible: CibleAnneau
  celluleCourante?: FigureCell | null
  loading?: boolean
}>(), {
  discovery: () => [],
  celluleCourante: null,
  loading: false,
})

const emit = defineEmits<{
  'update:spec': [spec: FigureAnneauSpec]
  nouvelAnneau: []
  ciblerAnneau: [anneauId: string]
  selection: [cles: string[]]
  ajouter: []
}>()

const optionsTri: ReadonlyArray<{ valeur: FigureSort; label: string; icone: Component }> = [
  { valeur: 'descendant', label: FIGURE_BARRES_TRI_DESCENDANT_LABEL, icone: ArrowDownWideNarrow },
  { valeur: 'ascendant', label: FIGURE_BARRES_TRI_ASCENDANT_LABEL, icone: ArrowUpNarrowWide },
  { valeur: 'manuel', label: FIGURE_BARRES_TRI_MANUEL_LABEL, icone: GripVertical },
]

const nombre = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 })
function format(valeur: number): string { return nombre.format(valeur) }

const ringsEcrits = computed(() => props.spec.rings.map((anneau, index) => ({
  anneau, id: idAnneau(anneau, index), index,
})))

function ringModele(anneauId: string): FigureAnneauModel['rings'][number] | null {
  return props.modele?.rings.find((ring) => ring.id === anneauId) ?? null
}

/** Le modèle d'une part écrite (la première occurrence pour un générateur déployé). */
function partModele(anneauId: string, sourceKey: string): FigureAnneauPartModel | null {
  const ring = ringModele(anneauId)
  if (!ring) return null
  return ring.parts.find((part) => part.sourceKey === sourceKey) ?? null
}

function sourceKeyDe(anneauId: string, partIndex: number): string {
  return clePartAnneau(anneauId, partIndex)
}

function nomPart(part: FigureAnneauSpec['rings'][number]['parts'][number], modelePart: FigureAnneauPartModel | null): string {
  return modelePart?.cellLabel || celluleTexte(resourceForCell(props.discovery, part.cell.resource), part.cell)
    || resourceForCell(props.discovery, part.cell.resource)?.label?.trim()
    || part.cell.resource
}

function valeurAffichee(modelePart: FigureAnneauPartModel | null): string {
  if (!modelePart) return props.loading ? '…' : FIGURE_BARRES_NON_DISPONIBLE_LABEL
  if (modelePart.value === null) {
    return props.loading ? '…' : figureValeurIndisponibleLabel(modelePart.reason)
  }
  return `${format(modelePart.value)}${modelePart.unit ? ` ${modelePart.unit}` : ''}`
}

function alphaValeur(part: { alpha?: number }): number {
  return part.alpha ?? 100
}

function surAlpha(anneauId: string, partIndex: number, valeur: number): void {
  if (!Number.isFinite(valeur)) return
  const next = definirAlphaPart(props.spec, anneauId, partIndex, valeur)
  if (next !== props.spec) emit('update:spec', next)
}

function surTerritoirePart(anneauId: string, partIndex: number, binding: FigureTerritoryBinding): void {
  const next = definirTerritoirePart(props.spec, anneauId, partIndex, binding, props.discovery)
  if (next !== props.spec) emit('update:spec', next)
}

function surRetraitPart(anneauId: string, partIndex: number): void {
  const next = retirerPartAnneau(props.spec, anneauId, partIndex, props.discovery)
  if (next !== props.spec) emit('update:spec', next)
}

function surRetirerFiltrePart(sourceKey: string): void {
  const next = retirerFiltrePart(props.spec, sourceKey)
  if (next !== props.spec) emit('update:spec', next)
}

function resumeFiltrePart(part: FigureAnneauSpec['rings'][number]['parts'][number]): string | null {
  if (!part.filtre) return null
  return verbaliserFiltre(part.filtre, { discovery: props.discovery, reference: props.reference })
    ?? (part.filtre.expression?.trim() || null)
}

function libellePart(part: FigureAnneauSpec['rings'][number]['parts'][number], modelePart: FigureAnneauPartModel | null, position: number): string {
  return nomPart(part, modelePart) || figureAnneauPartLabel(position)
}

const menuOuvert = ref<string | null>(null)
const menuAncre = ref<HTMLElement | null>(null)
function basculerMenu(cle: string, event: Event): void {
  menuAncre.value = event.currentTarget as HTMLElement
  menuOuvert.value = menuOuvert.value === cle ? null : cle
}

/* ------------------------------------------------------- tour complet d'un anneau */
function unitAnneau(_anneau: FigureAnneauRing, anneauId: string): string | null {
  return ringModele(anneauId)?.unit ?? uniteVerrouilleeAnneau(props.spec, anneauId, props.discovery)
}
function proposePourCent(anneau: FigureAnneauRing, anneauId: string): boolean {
  return unitAnneau(anneau, anneauId) === '%'
}
function tourAffiche(anneau: FigureAnneauRing, anneauId: string): FigureAnneauTourComplet {
  return tourCompletEffectif(anneau.tourComplet, unitAnneau(anneau, anneauId))
}
function choisirTour(_anneau: FigureAnneauRing, anneauId: string, tour: FigureAnneauTourComplet): void {
  const next = definirTourComplet(props.spec, anneauId, tour, props.discovery)
  if (next !== props.spec) emit('update:spec', next)
}
function choisirTourCellule(anneau: FigureAnneauRing, anneauId: string): void {
  if (anneau.tourComplet.kind === 'cellule') return
  const cell = props.celluleCourante ?? anneau.parts[0]?.cell ?? null
  if (!cell) return
  choisirTour(anneau, anneauId, { kind: 'cellule', cell, territory: { kind: 'cahier' } })
}
function choisirTourNombre(anneau: FigureAnneauRing, anneauId: string): void {
  if (anneau.tourComplet.kind === 'nombre') return
  choisirTour(anneau, anneauId, { kind: 'nombre', valeur: 100 })
}
function surNombreTour(anneau: FigureAnneauRing, anneauId: string, valeur: number): void {
  if (!Number.isFinite(valeur) || valeur <= 0) return
  choisirTour(anneau, anneauId, { kind: 'nombre', valeur })
}
function tourCelluleLabel(tour: Extract<FigureAnneauTourComplet, { kind: 'cellule' }>): string {
  const resource = resourceForCell(props.discovery, tour.cell.resource)
  return celluleTexte(resource, tour.cell) || resource?.label?.trim() || tour.cell.resource
}
function utiliserIndicateurChoisi(anneau: FigureAnneauRing, anneauId: string): void {
  if (anneau.tourComplet.kind !== 'cellule' || !props.celluleCourante) return
  choisirTour(anneau, anneauId, { ...anneau.tourComplet, cell: props.celluleCourante })
}
function surTerritoireTour(anneau: FigureAnneauRing, anneauId: string, binding: FigureTerritoryBinding): void {
  if (anneau.tourComplet.kind !== 'cellule') return
  choisirTour(anneau, anneauId, { ...anneau.tourComplet, territory: binding })
}
function surTerritoirePartChoisi(anneauId: string, partIndex: number, territoire: Territoire): void {
  menuOuvert.value = null
  surTerritoirePart(anneauId, partIndex, { kind: 'fixed', type: territoire.type, id: territoire.territoire })
}
function surTerritoirePartCahier(anneauId: string, partIndex: number): void {
  menuOuvert.value = null
  surTerritoirePart(anneauId, partIndex, { kind: 'cahier' })
}
function surTerritoireTourChoisi(anneau: FigureAnneauRing, anneauId: string, territoire: Territoire): void {
  menuOuvert.value = null
  surTerritoireTour(anneau, anneauId, { kind: 'fixed', type: territoire.type, id: territoire.territoire })
}
function surTerritoireTourCahier(anneau: FigureAnneauRing, anneauId: string): void {
  menuOuvert.value = null
  surTerritoireTour(anneau, anneauId, { kind: 'cahier' })
}

/* ------------------------------------------------------- arrangement, échelle, tri */
const echelleCommuneOfferte = computed(() => unitesPartageesAnneau(props.spec, props.discovery).partage)
function choisirDisposition(disposition: FigureAnneauSpec['disposition']): void {
  const next = definirDispositionAnneau(props.spec, disposition)
  if (next !== props.spec) emit('update:spec', next)
}
function choisirEchelle(echelle: FigureAnneauSpec['echelle']): void {
  if (echelle === 'commun' && !echelleCommuneOfferte.value && props.spec.echelle !== 'commun') return
  const next = definirEchelleAnneau(props.spec, echelle, props.discovery)
  if (next !== props.spec) emit('update:spec', next)
}
function choisirTri(tri: FigureSort): void {
  const next = definirTriAnneau(props.spec, tri)
  if (next !== props.spec) emit('update:spec', next)
}
function surRetirerAnneau(anneauId: string): void {
  const next = retirerAnneau(props.spec, anneauId, props.discovery)
  if (next !== props.spec) emit('update:spec', next)
}
function surLibelleAnneau(anneauId: string, libelle: string | null): void {
  const next = definirLibelleAnneau(props.spec, anneauId, libelle)
  if (next !== props.spec) emit('update:spec', next)
}

/* ------------------------------------------------------- sélection des parts */
function partModeleParCle(cle: string): FigureAnneauPartModel | null {
  for (const ring of props.modele?.rings ?? []) {
    const trouve = ring.parts.find((part) => part.occurrenceKey === cle)
    if (trouve) return trouve
  }
  return null
}
function raisonPart(cle: string): string | null {
  const part = partModeleParCle(cle)
  if (!part || part.value === null) return FIGURE_BARRES_NON_DISPONIBLE_LABEL
  return null
}
const selection = creerSelectionCles(raisonPart)
const clesOrdonnees = computed(() => (props.modele?.rings ?? []).flatMap((ring) => ring.parts.map((part) => part.occurrenceKey)))
watch(clesOrdonnees, (cles) => selection.synchroniser(cles), { immediate: true })
watch(() => selection.cles.slice(), (cles) => emit('selection', [...cles]))

function ciblerDepuisOccurrence(cle: string): void {
  const part = partModeleParCle(cle)
  const sourceKey = part?.sourceKey ?? cle.split('#')[0]!
  const cible = parserClePartAnneau(sourceKey)
  if (cible) emit('ciblerAnneau', cible.anneauId)
}
function surSelectionSegment(cle: string, modifs: { ctrl: boolean; shift: boolean }): void {
  selection.clic(cle, modifs, clesOrdonnees.value)
  ciblerDepuisOccurrence(cle)
}
function surToucheSegment(cle: string, touche: ' ' | 'Enter' | 'ArrowUp' | 'ArrowDown', modifs: { shift: boolean }): void {
  selection.touche(cle, touche, clesOrdonnees.value, { shift: modifs.shift })
  ciblerDepuisOccurrence(cle)
}
function surClicAilleurs(): void {
  selection.clicAilleurs()
}

const noteCible = computed(() => {
  if (props.cible.kind === 'nouvelle') return FIGURE_ANNEAU_CIBLE_NOUVEAU_TEXT
  const ring = ringModele(props.cible.anneauId)
  return figureAnneauCibleAnneauLabel(ring?.label ?? null)
})

const partsSelectionnees = computed(() => new Set(selection.cles))
/** Une part écrite est sélectionnée si l'une de ses occurrences l'est (un générateur en déploie plusieurs). */
function partSelectionnee(anneauId: string, partIndex: number): boolean {
  const sourceKey = sourceKeyDe(anneauId, partIndex)
  return partsSelectionnees.value.has(sourceKey)
    || selection.cles.some((cle) => cle.startsWith(`${sourceKey}#`))
}
</script>

<template>
  <div class="anneau-canvas" data-anneau-canvas :data-disposition="props.spec.disposition">
    <div class="anneau-canvas__entete">
      <div class="anneau-canvas__groupe" role="group" :aria-label="FIGURE_ANNEAU_DISPOSITION_LABEL">
        <span class="anneau-canvas__niveau">{{ FIGURE_ANNEAU_DISPOSITION_LABEL }}</span>
        <button
          type="button"
          class="anneau-canvas__bouton"
          data-disposition-anneau="concentriques"
          :aria-pressed="props.spec.disposition === 'concentriques'"
          @click="choisirDisposition('concentriques')"
        >{{ FIGURE_ANNEAU_CONCENTRIQUES_LABEL }}</button>
        <button
          type="button"
          class="anneau-canvas__bouton"
          data-disposition-anneau="cote-a-cote"
          :aria-pressed="props.spec.disposition === 'cote-a-cote'"
          @click="choisirDisposition('cote-a-cote')"
        >{{ FIGURE_ANNEAU_COTE_A_COTE_LABEL }}</button>
        <button
          v-if="props.spec.disposition === 'concentriques' && props.spec.rings.length > FIGURE_ANNEAU_MAX_CONCENTRIQUES"
          type="button"
          class="anneau-canvas__bouton anneau-canvas__bouton--offre"
          data-basculer-cote-a-cote
          @click="choisirDisposition('cote-a-cote')"
        >{{ FIGURE_ANNEAU_BASCULER_COTE_A_COTE_LABEL }}</button>
      </div>

      <div class="anneau-canvas__groupe" role="group" :aria-label="FIGURE_ANNEAU_ECHELLE_LABEL">
        <span class="anneau-canvas__niveau">{{ FIGURE_ANNEAU_ECHELLE_LABEL }}</span>
        <button
          type="button"
          class="anneau-canvas__bouton"
          data-echelle-anneau="chacun-le-sien"
          :aria-pressed="props.spec.echelle === 'chacun-le-sien'"
          @click="choisirEchelle('chacun-le-sien')"
        >{{ FIGURE_ANNEAU_ECHELLE_CHACUN_LABEL }}</button>
        <button
          v-if="echelleCommuneOfferte || props.spec.echelle === 'commun'"
          type="button"
          class="anneau-canvas__bouton"
          data-echelle-anneau="commun"
          :aria-pressed="props.spec.echelle === 'commun'"
          :title="FIGURE_ANNEAU_ECHELLE_COMMUN_AIDE_TEXT"
          @click="choisirEchelle('commun')"
        >{{ FIGURE_ANNEAU_ECHELLE_COMMUN_LABEL }}</button>
      </div>

      <div class="anneau-canvas__tri-groupe" role="group" :aria-label="FIGURE_ANNEAU_TRI_LABEL">
        <span class="anneau-canvas__niveau">{{ FIGURE_ANNEAU_TRI_LABEL }}</span>
        <div class="anneau-canvas__tri-options">
          <button
            v-for="option in optionsTri"
            :key="option.valeur"
            type="button"
            class="anneau-canvas__bouton"
            :data-tri-anneau="option.valeur"
            :aria-pressed="props.spec.tri === option.valeur"
            :aria-label="`${FIGURE_ANNEAU_TRI_LABEL} : ${option.label}`"
            :title="`${FIGURE_BARRES_TRIER_LABEL} — ${option.label}`"
            @click="choisirTri(option.valeur)"
          ><component :is="option.icone" :size="16" aria-hidden="true" /></button>
        </div>
      </div>

      <button
        type="button"
        class="anneau-canvas__bouton"
        data-nouvel-anneau
        :aria-pressed="props.cible.kind === 'nouvelle'"
        @click="emit('nouvelAnneau')"
      >{{ FIGURE_ANNEAU_NOUVEL_ANNEAU_LABEL }}</button>
    </div>

    <div v-if="props.modele" class="anneau-canvas__dessin" data-dessin contenteditable="false">
      <CahierAnneauChart
        :anneau="props.modele"
        :title="props.modele ? '' : FIGURE_ANNEAU_LABEL"
        selectable
        :selected-keys="selection.cles"
        :loading="props.loading"
        @select-segment="surSelectionSegment"
        @touche-segment="surToucheSegment"
        @clic-ailleurs="surClicAilleurs"
      />
    </div>
    <p v-else class="anneau-canvas__hint">{{ props.loading ? '…' : FIGURE_ANNEAU_HINT_TEXT }}</p>

    <section
      v-for="ringEcrit in ringsEcrits"
      :key="ringEcrit.id"
      class="anneau-canvas__anneau"
      :data-anneau="ringEcrit.id"
    >
      <header class="anneau-canvas__anneau-entete">
        <label class="anneau-canvas__nom-anneau">
          <span>{{ figureAnneauLabel(ringEcrit.index + 1) }}</span>
          <input
            type="text"
            maxlength="120"
            :value="ringEcrit.anneau.label ?? ''"
            :placeholder="ringModele(ringEcrit.id)?.label ?? figureAnneauLabel(ringEcrit.index + 1)"
            :aria-label="figureAnneauLabel(ringEcrit.index + 1)"
            @change="surLibelleAnneau(ringEcrit.id, ($event.target as HTMLInputElement).value || null)"
          />
        </label>
        <button
          type="button"
          class="anneau-canvas__action"
          :aria-label="`${FIGURE_ANNEAU_RETIRER_ANNEAU_LABEL} — ${ringModele(ringEcrit.id)?.label ?? figureAnneauLabel(ringEcrit.index + 1)}`"
          @click="surRetirerAnneau(ringEcrit.id)"
        >{{ FIGURE_ANNEAU_RETIRER_ANNEAU_LABEL }}</button>
      </header>

      <fieldset class="anneau-canvas__tour" :aria-label="`${FIGURE_ANNEAU_TOUR_LABEL} — ${ringModele(ringEcrit.id)?.label ?? figureAnneauLabel(ringEcrit.index + 1)}`">
        <legend class="anneau-canvas__niveau">{{ FIGURE_ANNEAU_TOUR_LABEL }}</legend>
        <div class="anneau-canvas__tour-options">
          <button
            type="button"
            class="anneau-canvas__bouton"
            data-tour-anneau="somme"
            :aria-pressed="tourAffiche(ringEcrit.anneau, ringEcrit.id).kind === 'somme'"
            @click="choisirTour(ringEcrit.anneau, ringEcrit.id, { kind: 'somme' })"
          >{{ FIGURE_ANNEAU_TOUR_SOMME_LABEL }}</button>
          <button
            v-if="proposePourCent(ringEcrit.anneau, ringEcrit.id)"
            type="button"
            class="anneau-canvas__bouton"
            data-tour-anneau="pour-cent"
            :aria-pressed="tourAffiche(ringEcrit.anneau, ringEcrit.id).kind === 'pour-cent'"
            @click="choisirTour(ringEcrit.anneau, ringEcrit.id, { kind: 'pour-cent' })"
          >{{ FIGURE_ANNEAU_TOUR_POURCENT_LABEL }}</button>
          <button
            type="button"
            class="anneau-canvas__bouton"
            data-tour-anneau="cellule"
            :aria-pressed="tourAffiche(ringEcrit.anneau, ringEcrit.id).kind === 'cellule'"
            :disabled="tourAffiche(ringEcrit.anneau, ringEcrit.id).kind !== 'cellule' && !props.celluleCourante && !ringEcrit.anneau.parts[0]"
            @click="choisirTourCellule(ringEcrit.anneau, ringEcrit.id)"
          >{{ FIGURE_ANNEAU_TOUR_CELLULE_LABEL }}</button>
          <button
            type="button"
            class="anneau-canvas__bouton"
            data-tour-anneau="nombre"
            :aria-pressed="tourAffiche(ringEcrit.anneau, ringEcrit.id).kind === 'nombre'"
            @click="choisirTourNombre(ringEcrit.anneau, ringEcrit.id)"
          >{{ FIGURE_ANNEAU_TOUR_NOMBRE_LABEL }}</button>
        </div>
        <div v-if="ringEcrit.anneau.tourComplet.kind === 'nombre'" class="anneau-canvas__tour-detail">
          <input
            type="number"
            min="0"
            step="any"
            data-tour-nombre
            :value="ringEcrit.anneau.tourComplet.valeur"
            :placeholder="FIGURE_ANNEAU_TOUR_NOMBRE_PLACEHOLDER"
            :aria-label="`${FIGURE_ANNEAU_TOUR_NOMBRE_LABEL} — ${ringModele(ringEcrit.id)?.label ?? figureAnneauLabel(ringEcrit.index + 1)}`"
            @change="surNombreTour(ringEcrit.anneau, ringEcrit.id, Number(($event.target as HTMLInputElement).value))"
          />
        </div>
        <div v-if="tourAffiche(ringEcrit.anneau, ringEcrit.id).kind === 'cellule' && ringEcrit.anneau.tourComplet.kind === 'cellule'" class="anneau-canvas__tour-detail">
          <span data-tour-cellule-label>{{ tourCelluleLabel(ringEcrit.anneau.tourComplet) }}</span>
          <span class="anneau-canvas__territoire">
            <button
              type="button"
              class="anneau-canvas__territoire-bouton"
              data-tour-territoire-declencheur
              aria-haspopup="menu"
              :aria-expanded="menuOuvert === `tour:${ringEcrit.id}`"
              :aria-label="`${FIGURE_ANNEAU_TOUR_TERRITOIRE_LABEL} : ${libelleTerritoireBinding(ringEcrit.anneau.tourComplet.territory, props.reference)}`"
              @click="basculerMenu(`tour:${ringEcrit.id}`, $event)"
            >{{ libelleTerritoireBinding(ringEcrit.anneau.tourComplet.territory, props.reference) }}</button>
            <MenuTerritoire
              v-if="menuOuvert === `tour:${ringEcrit.id}`"
              :territoires="props.reference"
              teleporte
              :ancre="menuAncre"
              :libelle-cahier="figureTerritoireCahierLabel(props.cahier?.nom)"
              :cahier-actif="ringEcrit.anneau.tourComplet.territory.kind === 'cahier'"
              :actif="ringEcrit.anneau.tourComplet.territory.kind === 'fixed' ? ringEcrit.anneau.tourComplet.territory.id : null"
              @choisir-cahier="surTerritoireTourCahier(ringEcrit.anneau, ringEcrit.id)"
              @choisir="(territoire: Territoire) => surTerritoireTourChoisi(ringEcrit.anneau, ringEcrit.id, territoire)"
              @fermer="menuOuvert = null"
            />
          </span>
          <button
            type="button"
            class="anneau-canvas__action"
            data-utiliser-indicateur-choisi
            :disabled="!props.celluleCourante"
            @click="utiliserIndicateurChoisi(ringEcrit.anneau, ringEcrit.id)"
          >{{ FIGURE_ANNEAU_TOUR_UTILISER_CHOISI_LABEL }}</button>
          <span v-if="!props.celluleCourante" class="anneau-canvas__aide">{{ FIGURE_ANNEAU_TOUR_SANS_INDICATEUR_TEXT }}</span>
        </div>
      </fieldset>

      <ul class="anneau-canvas__parts">
        <li
          v-for="(part, partIndex) in ringEcrit.anneau.parts"
          :key="partIndex"
          class="anneau-canvas__part"
          :class="{ 'is-selectionnee': partSelectionnee(ringEcrit.id, partIndex) }"
          :data-part="sourceKeyDe(ringEcrit.id, partIndex)"
        >
          <span class="anneau-canvas__part-nom">{{ libellePart(part, partModele(ringEcrit.id, sourceKeyDe(ringEcrit.id, partIndex)), partIndex + 1) }}</span>
          <span class="anneau-canvas__part-valeur" data-valeur>{{ valeurAffichee(partModele(ringEcrit.id, sourceKeyDe(ringEcrit.id, partIndex))) }}</span>
          <span v-if="resumeFiltrePart(part)" class="anneau-canvas__part-filtre" data-filtre-part>{{ resumeFiltrePart(part) }}</span>
          <span class="anneau-canvas__territoire">
            <button
              type="button"
              class="anneau-canvas__territoire-bouton"
              data-territoire-declencheur
              aria-haspopup="menu"
              :aria-expanded="menuOuvert === `part:${sourceKeyDe(ringEcrit.id, partIndex)}`"
              :aria-label="figureTerritoireAriaLabel(libelleTerritoireBinding(part.territory, props.reference))"
              @click="basculerMenu(`part:${sourceKeyDe(ringEcrit.id, partIndex)}`, $event)"
            >{{ libelleTerritoireBinding(part.territory, props.reference) }}</button>
            <MenuTerritoire
              v-if="menuOuvert === `part:${sourceKeyDe(ringEcrit.id, partIndex)}`"
              :territoires="props.reference"
              teleporte
              :ancre="menuAncre"
              :libelle-cahier="figureTerritoireCahierLabel(props.cahier?.nom)"
              :cahier-actif="part.territory.kind === 'cahier'"
              :actif="part.territory.kind === 'fixed' ? part.territory.id : null"
              @choisir-cahier="surTerritoirePartCahier(ringEcrit.id, partIndex)"
              @choisir="(territoire: Territoire) => surTerritoirePartChoisi(ringEcrit.id, partIndex, territoire)"
              @fermer="menuOuvert = null"
            />
          </span>
          <label class="anneau-canvas__alpha">
            <span>{{ FIGURE_TERRITOIRE_ALPHA_LABEL }}</span>
            <input
              type="number"
              min="0"
              max="100"
              step="1"
              data-alpha-part
              :value="alphaValeur(part)"
              :aria-label="`${FIGURE_TERRITOIRE_ALPHA_LABEL} — ${libellePart(part, partModele(ringEcrit.id, sourceKeyDe(ringEcrit.id, partIndex)), partIndex + 1)}`"
              @change="surAlpha(ringEcrit.id, partIndex, Number(($event.target as HTMLInputElement).value))"
            />
          </label>
          <button
            v-if="part.filtre !== undefined"
            type="button"
            class="anneau-canvas__action"
            data-retirer-filtre-part
            :aria-label="`${FIGURE_BARRES_FILTRE_RETIRER_LABEL} — ${libellePart(part, partModele(ringEcrit.id, sourceKeyDe(ringEcrit.id, partIndex)), partIndex + 1)}`"
            @click="surRetirerFiltrePart(sourceKeyDe(ringEcrit.id, partIndex))"
          >{{ FIGURE_BARRES_FILTRE_RETIRER_LABEL }}</button>
          <button
            type="button"
            class="anneau-canvas__action"
            data-retirer-part
            :aria-label="`${FIGURE_ANNEAU_RETIRER_PART_LABEL} — ${libellePart(part, partModele(ringEcrit.id, sourceKeyDe(ringEcrit.id, partIndex)), partIndex + 1)}`"
            @click="surRetraitPart(ringEcrit.id, partIndex)"
          >{{ FIGURE_ANNEAU_RETIRER_PART_LABEL }}</button>
        </li>
      </ul>
    </section>

    <p v-if="!ringsEcrits.length" class="anneau-canvas__hint">{{ FIGURE_ANNEAU_HINT_TEXT }}</p>
    <p class="anneau-canvas__cible" aria-live="polite">{{ noteCible }}</p>
  </div>
</template>

<style scoped>
.anneau-canvas { display: grid; gap: var(--space-2, 8px); min-width: 0; border: 1px solid color-mix(in srgb, var(--cahier-default) 22%, transparent); padding: var(--space-2, 8px); }
.anneau-canvas__entete { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.anneau-canvas__groupe, .anneau-canvas__tri-groupe { display: inline-flex; flex-wrap: wrap; align-items: center; gap: 4px; min-width: 0; }
.anneau-canvas__niveau { font: var(--type-figure-label); color: var(--text-secondary); white-space: nowrap; }
.anneau-canvas__tri-options { display: inline-flex; gap: 4px; min-width: 0; }
.anneau-canvas__bouton { min-height: 1.9rem; padding: 0.15rem 0.6rem; border: 1px solid color-mix(in srgb, var(--cahier-default) 30%, transparent); background: transparent; color: inherit; font: 500 0.85rem/1.3 var(--font-body); cursor: pointer; }
.anneau-canvas__bouton[aria-pressed="true"] { background: var(--ink); color: var(--paper); border-color: var(--ink); }
.anneau-canvas__bouton:disabled { opacity: 0.45; cursor: not-allowed; }
.anneau-canvas__dessin { min-width: 0; }
.anneau-canvas__anneau { min-width: 0; display: grid; gap: 6px; padding: 6px; border: 1px solid color-mix(in srgb, var(--cahier-default) 16%, transparent); background: color-mix(in srgb, var(--paper) 92%, var(--cahier-default)); }
.anneau-canvas__anneau-entete { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
.anneau-canvas__nom-anneau { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; flex: 1 1 12rem; font: var(--type-figure-legend); color: var(--text-secondary); }
.anneau-canvas__nom-anneau input { flex: 1 1 8rem; min-width: 0; min-height: 1.8rem; padding: 0.15rem 0.4rem; border: 1px solid color-mix(in srgb, var(--cahier-default) 35%, transparent); background: transparent; color: inherit; font: 400 0.82rem/1.3 var(--font-body); }
.anneau-canvas__tour { border: 0; margin: 0; padding: 0; display: grid; gap: 4px; min-width: 0; }
.anneau-canvas__tour-options { display: flex; flex-wrap: wrap; gap: 4px; }
.anneau-canvas__tour-detail { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; font: var(--type-figure-legend); color: var(--text-secondary); }
.anneau-canvas__tour-detail input { min-height: 1.8rem; padding: 0.15rem 0.4rem; border: 1px solid color-mix(in srgb, var(--cahier-default) 35%, transparent); background: transparent; color: inherit; font: 400 0.82rem/1.3 var(--font-body); width: 6rem; }
.anneau-canvas__parts { list-style: none; margin: 0; padding: 0; display: grid; gap: 3px; min-width: 0; }
.anneau-canvas__part { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; padding: 3px 0; border-top: 1px dashed color-mix(in srgb, var(--cahier-default) 18%, transparent); }
.anneau-canvas__part.is-selectionnee { background: color-mix(in srgb, var(--cahier-default) 10%, transparent); }
.anneau-canvas__part-nom { font: 400 0.82rem/1.3 var(--font-body); min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; flex: 1 1 7rem; }
.anneau-canvas__part-valeur { font: 500 0.82rem/1.3 var(--font-body); font-variant-numeric: tabular-nums; white-space: nowrap; }
.anneau-canvas__part-filtre { font: var(--type-figure-legend); color: var(--text-secondary); }
.anneau-canvas__territoire { position: relative; display: inline-flex; align-items: center; min-width: 0; max-width: 100%; flex: 0 1 auto; }
.anneau-canvas__territoire-bouton { max-width: 14rem; min-height: 1.8rem; padding: 0 0.4rem; border: 1px solid color-mix(in srgb, var(--cahier-default) 25%, transparent); background: transparent; color: inherit; font: 400 0.8rem/1.2 var(--font-body); cursor: pointer; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.anneau-canvas__alpha { display: inline-flex; align-items: center; gap: 4px; font: var(--type-figure-legend); color: var(--text-secondary); }
.anneau-canvas__alpha input { width: 4rem; min-height: 1.8rem; padding: 0 0.3rem; border: 1px solid color-mix(in srgb, var(--cahier-default) 25%, transparent); background: transparent; color: inherit; font: 400 0.8rem/1.2 var(--font-body); }
.anneau-canvas__action { min-height: 1.8rem; padding: 0 0.5rem; border: 1px solid color-mix(in srgb, var(--cahier-default) 35%, transparent); background: transparent; color: var(--text-secondary); font: 500 0.78rem/1.2 var(--font-body); cursor: pointer; }
.anneau-canvas__action:disabled { opacity: 0.45; cursor: not-allowed; }
.anneau-canvas__hint, .anneau-canvas__cible, .anneau-canvas__aide { margin: 0; color: var(--text-secondary); font: var(--type-figure-legend); }
@media (max-width: 760px) {
  .anneau-canvas__territoire { flex: 1 1 9rem; }
  .anneau-canvas__territoire-bouton { width: 100%; max-width: 100%; text-align: left; }
}
</style>
