<script setup lang="ts">
/**
 * La ligne Territoire(s) partagée par les Barres et les Anneaux (#1581) : une
 * ligne par barre ou par anneau, avec le territoire et l'alpha de TOUTE la
 * barre/anneau (les valeurs mixtes se lisent comme telles), et un détail
 * repliable qui ouvre les contrôles de chaque segment/part. Les options propres
 * à la marque (Développer/Replier des Barres, Cercle complet des Anneaux)
 * s'insèrent dans le même emplacement `options`.
 */
import { computed, ref } from 'vue'

import type { Territoire } from '@/payload/types'
import type { FigureTerritoryBinding } from '@/cahier/figure/core/segment'
import { libelleTerritoireBinding } from '@/cahier/figure/core/generateur'
import {
  FIGURE_TERRITOIRE_ALPHA_LABEL, FIGURE_TOILE_DETAIL_LABEL,
  figureTerritoireAriaLabel, figureToileDetailLabel,
} from '@/cahier/content'
import type { LigneTerritoireItem } from './types'
import MenuTerritoireBouton from '../toile/MenuTerritoireBouton.vue'
import ChampAlpha from '../toile/ChampAlpha.vue'

const props = withDefaults(defineProps<{
  titre: string
  items: readonly LigneTerritoireItem[]
  /** Le rattachement commun de tous les segments/parts, ou null s'ils diffèrent. */
  bindingCommun: FigureTerritoryBinding | null
  /** L'alpha commun (100 = absent), ou null s'ils diffèrent. */
  alphaCommun: number | null
  selection: readonly string[]
  reference: readonly Territoire[]
  cahier: Territoire | null
  attributsLigne?: Record<string, string>
  attributsMenuLigne?: Record<string, string>
  attributsAlphaLigne?: Record<string, string>
}>(), {
  attributsLigne: () => ({}),
  attributsMenuLigne: () => ({}),
  attributsAlphaLigne: () => ({}),
})

const emit = defineEmits<{
  'update:binding': [binding: FigureTerritoryBinding]
  'update:alpha': [valeur: number]
  'update:item-binding': [key: string, binding: FigureTerritoryBinding]
  'update:item-alpha': [key: string, valeur: number]
  basculer: [key: string]
}>()

const ouvert = ref(false)
const libelleDetail = computed(() => figureToileDetailLabel(props.titre))
function libelle(binding: FigureTerritoryBinding): string {
  return libelleTerritoireBinding(binding, props.reference)
}
</script>

<template>
  <section class="ligne-territoire" :data-territoire-ligne-titre="titre" v-bind="attributsLigne">
    <div class="ligne-territoire__entete">
      <span class="ligne-territoire__titre">{{ titre }}</span>
      <MenuTerritoireBouton
        :territoires="reference"
        :cahier="cahier"
        :binding="bindingCommun"
        :ariaLabel="figureTerritoireAriaLabel(titre)"
        :declencheur-attributs="{ 'data-territoire-ligne-menu': '', ...attributsMenuLigne }"
        @choisir="(binding) => emit('update:binding', binding)"
      />
      <ChampAlpha
        :model-value="alphaCommun"
        :ariaLabel="`${FIGURE_TERRITOIRE_ALPHA_LABEL} — ${titre}`"
        :attributs="{ 'data-alpha-ligne': '', ...attributsAlphaLigne }"
        @update:model-value="(valeur) => emit('update:alpha', valeur)"
      />
      <button
        type="button"
        class="ligne-territoire__toggle"
        data-ligne-detail-toggle
        :aria-expanded="ouvert"
        :aria-label="libelleDetail"
        @click="ouvert = !ouvert"
      >{{ FIGURE_TOILE_DETAIL_LABEL }}</button>
      <slot name="options" />
    </div>
    <ul v-show="ouvert" class="ligne-territoire__items" data-ligne-detail>
      <li v-for="item in items" :key="item.key" class="ligne-territoire__item">
        <button
          type="button"
          class="ligne-territoire__item-cible"
          :data-territoire-cible="item.key"
          :aria-pressed="selection.includes(item.key)"
          @click="emit('basculer', item.key)"
        >
          <span class="ligne-territoire__item-nom">{{ item.label }}</span>
          <span class="ligne-territoire__item-binding" data-binding>{{ libelle(item.binding) }}</span>
        </button>
        <MenuTerritoireBouton
          :territoires="reference"
          :cahier="cahier"
          :binding="item.binding"
          :ariaLabel="figureTerritoireAriaLabel(item.label)"
          :declencheur-attributs="{ 'data-territoire-item-menu': item.key }"
          @choisir="(binding) => emit('update:item-binding', item.key, binding)"
        />
        <ChampAlpha
          :model-value="item.alpha ?? 100"
          :ariaLabel="`${FIGURE_TERRITOIRE_ALPHA_LABEL} — ${item.label}`"
          :attributs="{ 'data-alpha-detail': item.key }"
          @update:model-value="(valeur) => emit('update:item-alpha', item.key, valeur)"
        />
      </li>
    </ul>
  </section>
</template>

<style scoped>
.ligne-territoire { min-width: 0; display: grid; gap: 4px; padding: 4px 0; border-bottom: 1px dashed color-mix(in srgb, var(--cahier-default) 18%, transparent); }
.ligne-territoire__entete { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; min-width: 0; }
.ligne-territoire__titre { font: 500 0.85rem/1.3 var(--font-body); min-width: 0; flex: 1 1 7rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ligne-territoire__toggle { min-height: 1.8rem; padding: 0 0.5rem; border: 1px solid color-mix(in srgb, var(--cahier-default) 35%, transparent); background: transparent; color: var(--text-secondary); font: 500 0.78rem/1.2 var(--font-body); cursor: pointer; }
.ligne-territoire__toggle[aria-expanded="true"] { background: var(--ink); color: var(--paper); border-color: var(--ink); }
.ligne-territoire__items { list-style: none; margin: 0; padding: 0 0 0 0.75rem; display: grid; gap: 3px; }
.ligne-territoire__item { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; padding: 2px 0; }
.ligne-territoire__item-cible { display: inline-flex; flex-wrap: wrap; align-items: baseline; gap: 2px 8px; text-align: left; padding: 0.2rem 0.4rem; border: 1px solid transparent; border-bottom-color: var(--red-soft); background: transparent; color: inherit; font: inherit; cursor: pointer; min-width: 0; flex: 1 1 10rem; }
.ligne-territoire__item-cible[aria-pressed="true"] { border-color: var(--ink); background: color-mix(in srgb, var(--ink) 6%, transparent); }
.ligne-territoire__item-nom { font: 400 0.82rem/1.3 var(--font-body); min-width: 0; }
.ligne-territoire__item-binding { color: var(--text-secondary); font: var(--type-figure-legend); min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
</style>
