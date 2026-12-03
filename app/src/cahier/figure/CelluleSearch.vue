<script setup lang="ts">
/**
 * Choisir une Cellule entièrement adressée (find #1081, #1272).
 *
 * La recherche classe les déclarations producteur ; un résultat porte toutes
 * les coordonnées déclarées, donc un nombre par territoire. Le composant ne
 * possède aucun libellé métier : tout vient de la déclaration ou du contenu.
 */
import { computed, ref } from 'vue'

import { celluleLabel } from '@/atelier/celluleLabels'
import {
  FIGURE_AUCUNE_CELLULE_TEXT, FIGURE_AUTRE_CELLULE_LABEL, FIGURE_CELLULE_CHOISIE_LABEL,
  FIGURE_CHERCHER_CELLULE_LABEL, FIGURE_SANS_UNITE_TEXT,
} from '@/cahier/figure/content'
import type { FigureDiscoveryResource } from '@/cahier/figure/discovery'
import { searchCellules, type CelluleCandidate } from '@/cahier/figure/search'
import type { FigureCell, FigureLevel } from '@/cahier/figure/types'

const props = defineProps<{
  modelValue: FigureCell | null
  discovery: readonly FigureDiscoveryResource[]
  level: FigureLevel
  label: string
  /** Identifiant unique de la page pour le champ et sa liste. */
  uid: string
}>()
const emit = defineEmits<{ 'update:modelValue': [value: FigureCell | null] }>()

const query = ref('')
const results = computed(() => searchCellules(props.discovery, query.value, { level: props.level }))
const chosen = computed(() => {
  if (!props.modelValue) return null
  const resource = props.discovery.find((candidate) => candidate.resource_id === props.modelValue!.resource)
  return celluleLabel(resource, props.modelValue)
})

function pick(candidate: CelluleCandidate): void {
  emit('update:modelValue', { resource: candidate.resource, coordinates: { ...candidate.coordinates } })
  query.value = ''
}
function clear(): void {
  emit('update:modelValue', null)
}
function move(event: KeyboardEvent): void {
  const items = [...(document.getElementById(`${props.uid}-list`)?.querySelectorAll<HTMLElement>('button.resultat') ?? [])]
  if (!items.length || (event.key !== 'ArrowDown' && event.key !== 'ArrowUp')) return
  event.preventDefault()
  const index = items.indexOf(document.activeElement as HTMLElement)
  if (event.key === 'ArrowDown') items[(index + 1) % items.length]!.focus()
  else if (index <= 0) document.getElementById(`${props.uid}-q`)?.focus()
  else items[index - 1]!.focus()
}
</script>

<template>
  <div class="cellule-recherche">
    <template v-if="chosen && modelValue">
      <div class="cellule-choisie">
        <p class="cellule-choisie__kicker">{{ FIGURE_CELLULE_CHOISIE_LABEL }}</p>
        <p v-if="chosen.resourceLabel" class="cellule-choisie__titre">{{ chosen.resourceLabel }}</p>
        <p v-if="chosen.coordinateLabels.length" class="cellule-choisie__adresse">
          {{ chosen.coordinateLabels.join(' · ') }}
        </p>
        <p class="cellule-choisie__unite">{{ chosen.unit ?? FIGURE_SANS_UNITE_TEXT }}</p>
      </div>
      <button type="button" class="cellule-autre" @click="clear">{{ FIGURE_AUTRE_CELLULE_LABEL }}</button>
    </template>

    <template v-else>
      <label class="cellule-recherche__label" :for="`${uid}-q`">{{ label }}</label>
      <input
        :id="`${uid}-q`"
        v-model="query"
        class="cellule-recherche__champ"
        type="search"
        autocomplete="off"
        :placeholder="FIGURE_CHERCHER_CELLULE_LABEL"
        :aria-controls="`${uid}-list`"
        @keydown="move"
      />
      <ol v-if="results.length" :id="`${uid}-list`" class="cellule-recherche__resultats">
        <li v-for="(hit, index) in results" :key="`${hit.resource}-${JSON.stringify(hit.coordinates)}`">
          <button type="button" class="resultat" @click="pick(hit)" @keydown="move">
            <span class="resultat__rang">{{ String(index + 1).padStart(2, '0') }}</span>
            <span class="resultat__corps">
              <span v-if="hit.label" class="resultat__label">{{ hit.label }}</span>
              <span v-if="hit.coordinateLabels.length" class="resultat__adresse">
                {{ hit.coordinateLabels.join(' · ') }}
              </span>
            </span>
            <span class="resultat__unite">{{ hit.unit ?? FIGURE_SANS_UNITE_TEXT }}</span>
          </button>
        </li>
      </ol>
      <p v-else-if="query.trim()" class="cellule-recherche__vide">{{ FIGURE_AUCUNE_CELLULE_TEXT }}</p>
    </template>
  </div>
</template>

<style scoped>
.cellule-recherche { display: grid; gap: var(--space-2); min-width: 0; }
.cellule-recherche__label { color: var(--text-secondary); font: var(--type-figure-label); letter-spacing: var(--type-figure-label-tracking); }
.cellule-recherche__champ {
  box-sizing: border-box;
  width: 100%;
  min-height: 2.5rem;
  padding: 0.4rem 0.55rem;
  border: 1px solid color-mix(in srgb, var(--cahier-default) 30%, transparent);
  border-radius: 0;
  background: transparent;
  color: inherit;
  font: 400 1rem/1.35 var(--font-body);
}
.cellule-recherche__champ:focus-visible { outline: 2px solid var(--red); outline-offset: 2px; }
.cellule-recherche__resultats { display: grid; margin: 0; padding: 0; list-style: none; border-top: 1px solid var(--red-soft); }
.cellule-recherche__resultats li + li { border-top: 1px solid var(--red-soft); }
.resultat {
  display: grid;
  grid-template-columns: 1.8rem minmax(0, 1fr) auto;
  gap: var(--space-2);
  align-items: baseline;
  width: 100%;
  padding: 0.4rem 0.25rem;
  border: 0;
  border-left: 2px solid transparent;
  border-radius: 0;
  background: transparent;
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
}
.resultat:hover, .resultat:focus-visible { background: color-mix(in srgb, var(--ink) 5%, transparent); outline: none; }
.resultat__rang { color: var(--red); font: var(--type-figure-value); font-size: 0.75rem; }
.resultat__corps { display: grid; gap: 1px; min-width: 0; }
.resultat__label { font: 600 0.9375rem/1.3 var(--font-body); overflow-wrap: anywhere; }
.resultat__adresse { color: var(--cahier-default); font: 400 0.875rem/1.4 var(--font-body); overflow-wrap: anywhere; }
.resultat__unite { color: var(--text-secondary); font: var(--type-figure-legend); text-align: right; }
.cellule-recherche__vide { margin: 0; color: var(--text-secondary); font: var(--type-figure-legend); }
.cellule-choisie { display: grid; gap: 1px; min-width: 0; padding: 0.5rem 0.6rem; border: 1px solid var(--red-soft); }
.cellule-choisie__kicker { margin: 0; color: var(--red); font: var(--type-figure-label); letter-spacing: var(--type-figure-label-tracking); }
.cellule-choisie__titre { margin: 0; font: 600 1rem/1.3 var(--font-body); overflow-wrap: anywhere; }
.cellule-choisie__adresse { margin: 0; font: 400 0.875rem/1.4 var(--font-body); overflow-wrap: anywhere; }
.cellule-choisie__unite { margin: 0; color: var(--text-secondary); font: var(--type-figure-legend); }
.cellule-autre { justify-self: start; padding: 0; border: 0; background: transparent; color: var(--red); font: 500 0.875rem/1.4 var(--font-body); text-decoration: underline; text-underline-offset: 2px; cursor: pointer; }
@media (max-width: 560px) {
  .resultat { grid-template-columns: 1.4rem minmax(0, 1fr); }
  .resultat__unite { grid-column: 2; text-align: left; }
}
</style>
