<script setup lang="ts">
/**
 * Les contrôles du cercle complet d'un anneau (#1575, renommé et complété
 * #1581), partagés par la toile et l'onglet Territoire(s) : somme des parts,
 * 100 % (offert seulement sur une unité en pourcentage), total d'un indicateur
 * (indicateur choisi dans la liste ou la sélection courante du catalogue, son
 * propre rattachement territorial) et nombre écrit.
 */
import { computed } from 'vue'

import type { Territoire } from '@/payload/types'
import type { FigureDiscoveryResource } from '../discovery'
import type { FigureCell } from '../types'
import type { FigureTerritoryBinding } from '../core/segment'
import { celluleTexte, resourceForCell } from '@/atelier/celluleLabels'
import {
  FIGURE_ANNEAU_TOUR_CELLULE_LABEL, FIGURE_ANNEAU_TOUR_INDICATEUR_LABEL,
  FIGURE_ANNEAU_TOUR_INDICATEUR_VIDE_LABEL, FIGURE_ANNEAU_TOUR_LABEL,
  FIGURE_ANNEAU_TOUR_NOMBRE_LABEL, FIGURE_ANNEAU_TOUR_NOMBRE_PLACEHOLDER,
  FIGURE_ANNEAU_TOUR_POURCENT_LABEL, FIGURE_ANNEAU_TOUR_SANS_INDICATEUR_TEXT,
  FIGURE_ANNEAU_TOUR_SOMME_LABEL, FIGURE_ANNEAU_TOUR_TERRITOIRE_LABEL,
  FIGURE_ANNEAU_TOUR_UTILISER_CHOISI_LABEL,
} from '@/cahier/content'
import { unitePremierSegment } from '../core/unite'
import { tourCompletEffectif } from './brouillon'
import type { FigureAnneauRing, FigureAnneauTourComplet } from './types'
import MenuTerritoireBouton from '../toile/MenuTerritoireBouton.vue'
import BoutonToile from '../toile/BoutonToile.vue'

const props = withDefaults(defineProps<{
  anneau: FigureAnneauRing
  anneauId: string
  libelle: string
  reference: readonly Territoire[]
  cahier: Territoire | null
  discovery: readonly FigureDiscoveryResource[]
  celluleCourante?: FigureCell | null
}>(), {
  celluleCourante: null,
})

const emit = defineEmits<{
  changerTour: [tour: FigureAnneauTourComplet]
}>()

const unite = computed(() => unitePremierSegment(props.anneau.parts, props.discovery))
const proposePourCent = computed(() => unite.value === '%')
const affiche = computed<FigureAnneauTourComplet>(() => tourCompletEffectif(props.anneau.tourComplet, unite.value))
const celluleTotal = computed(() => (props.anneau.tourComplet.kind === 'cellule' ? props.anneau.tourComplet : null))

function choisir(tour: FigureAnneauTourComplet): void {
  emit('changerTour', tour)
}

function choisirCellule(): void {
  if (props.anneau.tourComplet.kind === 'cellule') return
  const cell = props.celluleCourante ?? props.anneau.parts[0]?.cell ?? null
  if (!cell) return
  choisir({ kind: 'cellule', cell, territory: { kind: 'cahier' } })
}

function choisirNombre(): void {
  if (props.anneau.tourComplet.kind === 'nombre') return
  choisir({ kind: 'nombre', valeur: 100 })
}

function surNombre(event: Event): void {
  const valeur = Number((event.target as HTMLInputElement).value)
  if (!Number.isFinite(valeur) || valeur <= 0) return
  choisir({ kind: 'nombre', valeur })
}

function tourCelluleLabel(): string {
  const tour = celluleTotal.value
  if (!tour) return ''
  const resource = resourceForCell(props.discovery, tour.cell.resource)
  return celluleTexte(resource, tour.cell) || resource?.label?.trim() || tour.cell.resource
}

function changerIndicateur(event: Event): void {
  const tour = celluleTotal.value
  if (!tour) return
  const id = (event.target as HTMLSelectElement).value
  const resource = props.discovery.find((r) => r.resource_id === id)
  if (!resource) return
  const coordinates: Record<string, string> = {}
  for (const coord of resource.cellule?.coordinates ?? []) {
    const valeur = resource.cellule?.default_point?.[coord.name] ?? coord.values[0]?.value
    if (valeur) coordinates[coord.name] = valeur
  }
  choisir({
    kind: 'cellule',
    cell: { resource: resource.resource_id, coordinates },
    territory: tour.territory,
  })
}

function surTerritoire(binding: FigureTerritoryBinding): void {
  const tour = celluleTotal.value
  if (!tour) return
  choisir({ ...tour, territory: binding })
}

function utiliserIndicateurChoisi(): void {
  const tour = celluleTotal.value
  if (!tour || !props.celluleCourante) return
  choisir({ ...tour, cell: props.celluleCourante })
}

const valeurIndicateur = computed(() => celluleTotal.value?.cell.resource ?? '')
</script>

<template>
  <fieldset class="cercle-complet" :aria-label="`${FIGURE_ANNEAU_TOUR_LABEL} — ${props.libelle}`">
    <legend class="cercle-complet__legende">{{ FIGURE_ANNEAU_TOUR_LABEL }}</legend>
    <div class="cercle-complet__options">
      <BoutonToile
        data-tour-anneau="somme"
        :presse="affiche.kind === 'somme'"
        @click="choisir({ kind: 'somme' })"
      >{{ FIGURE_ANNEAU_TOUR_SOMME_LABEL }}</BoutonToile>
      <BoutonToile
        v-if="proposePourCent"
        data-tour-anneau="pour-cent"
        :presse="affiche.kind === 'pour-cent'"
        @click="choisir({ kind: 'pour-cent' })"
      >{{ FIGURE_ANNEAU_TOUR_POURCENT_LABEL }}</BoutonToile>
      <BoutonToile
        data-tour-anneau="cellule"
        :presse="affiche.kind === 'cellule'"
        :disabled="affiche.kind !== 'cellule' && !props.celluleCourante && !props.anneau.parts[0]"
        @click="choisirCellule"
      >{{ FIGURE_ANNEAU_TOUR_CELLULE_LABEL }}</BoutonToile>
      <BoutonToile
        data-tour-anneau="nombre"
        :presse="affiche.kind === 'nombre'"
        @click="choisirNombre"
      >{{ FIGURE_ANNEAU_TOUR_NOMBRE_LABEL }}</BoutonToile>
    </div>
    <div v-if="props.anneau.tourComplet.kind === 'nombre'" class="cercle-complet__detail">
      <input
        type="number"
        min="0"
        step="any"
        data-tour-nombre
        :value="props.anneau.tourComplet.valeur"
        :placeholder="FIGURE_ANNEAU_TOUR_NOMBRE_PLACEHOLDER"
        :aria-label="`${FIGURE_ANNEAU_TOUR_NOMBRE_LABEL} — ${props.libelle}`"
        @change="surNombre"
      />
    </div>
    <div v-if="celluleTotal" class="cercle-complet__detail cercle-complet__detail--cellule">
      <label class="cercle-complet__champ">
        <span>{{ FIGURE_ANNEAU_TOUR_INDICATEUR_LABEL }}</span>
        <select
          data-tour-indicateur
          :value="valeurIndicateur"
          :aria-label="`${FIGURE_ANNEAU_TOUR_INDICATEUR_LABEL} — ${props.libelle}`"
          @change="changerIndicateur"
        >
          <option v-if="!props.discovery.some((r) => r.resource_id === valeurIndicateur)" :value="valeurIndicateur">
            {{ tourCelluleLabel() }}
          </option>
          <option v-if="!valeurIndicateur" value="">{{ FIGURE_ANNEAU_TOUR_INDICATEUR_VIDE_LABEL }}</option>
          <option v-for="resource in props.discovery" :key="resource.resource_id" :value="resource.resource_id">
            {{ resource.label?.trim() || resource.resource_id }}
          </option>
        </select>
      </label>
      <span data-tour-cellule-label>{{ tourCelluleLabel() }}</span>
      <MenuTerritoireBouton
        :territoires="props.reference"
        :cahier="props.cahier"
        :binding="celluleTotal.territory"
        :ariaLabel="`${FIGURE_ANNEAU_TOUR_TERRITOIRE_LABEL} : ${tourCelluleLabel()}`"
        :declencheur-attributs="{ 'data-tour-territoire-declencheur': '' }"
        @choisir="surTerritoire"
      />
      <button
        type="button"
        class="cercle-complet__action"
        data-utiliser-indicateur-choisi
        :disabled="!props.celluleCourante"
        @click="utiliserIndicateurChoisi"
      >{{ FIGURE_ANNEAU_TOUR_UTILISER_CHOISI_LABEL }}</button>
      <span v-if="!props.celluleCourante" class="cercle-complet__aide">{{ FIGURE_ANNEAU_TOUR_SANS_INDICATEUR_TEXT }}</span>
    </div>
  </fieldset>
</template>

<style scoped>
.cercle-complet { border: 0; margin: 0; padding: 0; display: grid; gap: 4px; min-width: 0; }
.cercle-complet__legende { padding: 0; margin-bottom: 2px; font: var(--type-figure-label); color: var(--text-secondary); }
.cercle-complet__options { display: flex; flex-wrap: wrap; gap: 4px; }
.cercle-complet__detail { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; font: var(--type-figure-legend); color: var(--text-secondary); }
.cercle-complet__detail input, .cercle-complet__detail select { min-height: 1.8rem; padding: 0.15rem 0.4rem; border: 1px solid color-mix(in srgb, var(--cahier-default) 35%, transparent); background: transparent; color: inherit; font: 400 0.82rem/1.3 var(--font-body); max-width: 100%; }
.cercle-complet__detail input { width: 6rem; }
.cercle-complet__champ { display: inline-flex; flex-wrap: wrap; align-items: center; gap: 4px; min-width: 0; }
.cercle-complet__action { min-height: 1.8rem; padding: 0 0.5rem; border: 1px solid color-mix(in srgb, var(--cahier-default) 35%, transparent); background: transparent; color: var(--text-secondary); font: 500 0.78rem/1.2 var(--font-body); cursor: pointer; }
.cercle-complet__action:disabled { opacity: 0.45; cursor: not-allowed; }
.cercle-complet__aide { font: var(--type-figure-legend); color: var(--text-secondary); }
</style>
