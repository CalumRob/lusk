<script setup lang="ts">
/**
 * La ligne d'une part ou d'un segment dans la toile d'une marque (#1581) :
 * nom, valeur, filtre, territoire (menu partagé), alpha (champ partagé),
 * retrait du filtre et retrait de la part — un seul composant pour les Barres
 * et les Anneaux.
 */
import { Trash2, X } from 'lucide-vue-next'
import AppIcon from '@/components/AppIcon.vue'

import type { Territoire } from '@/payload/types'
import type { FigureTerritoryBinding } from '@/cahier/figure/core/segment'
import './toile.css'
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
      class="toile-bouton toile-bouton--danger"
      :aria-label="props.ariaRetirerFiltre"
      v-bind="props.attributsRetirerFiltre"
      @click="emit('retirerFiltre')"
    ><AppIcon :icone="X" :taille="14" />{{ props.libelleRetirerFiltre }}</button>
    <button
      type="button"
      class="toile-bouton toile-bouton--danger"
      :aria-label="props.ariaRetirer"
      v-bind="props.attributsRetirer"
      @click="emit('retirer')"
    ><AppIcon :icone="Trash2" :taille="14" />{{ props.libelleRetirer }}</button>
  </li>
</template>
