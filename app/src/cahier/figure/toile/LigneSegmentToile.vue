<script setup lang="ts">
/**
 * La ligne d'une part ou d'un segment dans la toile d'une marque (#1581) :
 * nom, valeur, filtre, territoire (menu partagé), alpha (champ partagé),
 * retrait du filtre et retrait de la part — un seul composant pour les Barres
 * et les Anneaux.
 */
import type { Territoire } from '@/payload/types'
import type { FigureTerritoryBinding } from '@/cahier/figure/core/segment'
import MenuTerritoireBouton from './MenuTerritoireBouton.vue'
import ChampAlpha from './ChampAlpha.vue'

const props = withDefaults(defineProps<{
  nom: string
  valeur: string
  filtreResume: string | null
  binding: FigureTerritoryBinding
  alpha: number | undefined
  reference: readonly Territoire[]
  cahier: Territoire | null
  libelleRetirer: string
  libelleRetirerFiltre: string
  ariaTerritoire: string
  ariaAlpha: string
  ariaRetirer: string
  ariaRetirerFiltre: string
  selectionnee?: boolean
  /** Attributs de la ligne (ex. `data-part` ou `data-segment`). */
  attributsLigne?: Record<string, string>
  /** Attributs du badge de filtre (ex. `data-filtre-part`). */
  attributsFiltre?: Record<string, string>
  attributsRetirerFiltre?: Record<string, string>
  attributsRetirer?: Record<string, string>
  attributsAlpha?: Record<string, string>
}>(), {
  selectionnee: false,
  attributsLigne: () => ({}),
  attributsFiltre: () => ({}),
  attributsRetirerFiltre: () => ({}),
  attributsRetirer: () => ({}),
  attributsAlpha: () => ({}),
})

const emit = defineEmits<{
  choisirTerritoire: [binding: FigureTerritoryBinding]
  changerAlpha: [valeur: number]
  retirerFiltre: []
  retirer: []
}>()
</script>

<template>
  <li class="toile-segment" :class="{ 'is-selectionnee': props.selectionnee }" v-bind="props.attributsLigne">
    <span class="toile-segment__nom">{{ props.nom }}</span>
    <span class="toile-segment__valeur" data-valeur>{{ props.valeur }}</span>
    <span v-if="props.filtreResume" class="toile-segment__filtre" v-bind="props.attributsFiltre">{{ props.filtreResume }}</span>
    <MenuTerritoireBouton
      :territoires="props.reference"
      :cahier="props.cahier"
      :binding="props.binding"
      :ariaLabel="props.ariaTerritoire"
      :declencheur-attributs="{ 'data-territoire-declencheur': '' }"
      @choisir="(binding) => emit('choisirTerritoire', binding)"
    />
    <ChampAlpha
      :model-value="props.alpha ?? 100"
      :ariaLabel="props.ariaAlpha"
      :attributs="props.attributsAlpha"
      @update:model-value="(valeur) => emit('changerAlpha', valeur)"
    />
    <button
      v-if="props.filtreResume"
      type="button"
      class="toile-segment__action"
      :aria-label="props.ariaRetirerFiltre"
      v-bind="props.attributsRetirerFiltre"
      @click="emit('retirerFiltre')"
    >{{ props.libelleRetirerFiltre }}</button>
    <button
      type="button"
      class="toile-segment__action"
      :aria-label="props.ariaRetirer"
      v-bind="props.attributsRetirer"
      @click="emit('retirer')"
    >{{ props.libelleRetirer }}</button>
  </li>
</template>

<style scoped>
.toile-segment { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; padding: 3px 0; border-top: 1px dashed color-mix(in srgb, var(--cahier-default) 18%, transparent); }
.toile-segment.is-selectionnee { background: color-mix(in srgb, var(--cahier-default) 10%, transparent); }
.toile-segment__nom { font: 400 0.82rem/1.3 var(--font-body); min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; flex: 1 1 7rem; }
.toile-segment__valeur { font: 500 0.82rem/1.3 var(--font-body); font-variant-numeric: tabular-nums; white-space: nowrap; }
.toile-segment__filtre { font: var(--type-figure-legend); color: var(--text-secondary); }
.toile-segment__action { min-height: 1.8rem; padding: 0 0.5rem; border: 1px solid color-mix(in srgb, var(--cahier-default) 35%, transparent); background: transparent; color: var(--text-secondary); font: 500 0.78rem/1.2 var(--font-body); cursor: pointer; }
.toile-segment__action:hover:not(:disabled) { color: var(--red); border-color: var(--red); }
.toile-segment__action:disabled { opacity: 0.45; cursor: not-allowed; }
</style>
