<script setup lang="ts">
/**
 * Le sélecteur de territoires d'une Condition Territoire (#1665), PARTAGÉ
 * entre le Filtre de population et le panneau de Règle de Page : recherche
 * dans la Référence territoriale vivante (la recherche de territoires
 * existante de l'app, `rechercherTerritoires` — jamais une seconde), cases à
 * cocher pour les résultats, et la liste des territoires choisis avec leur
 * retrait. Il ne commit rien lui-même : il rend chaque bascule à l'éditeur
 * parent, qui remplace le test de la Condition.
 */
import { computed, ref } from 'vue'

import { libelleType, rechercherTerritoires } from '@/search/recherche'
import type { Territoire } from '@/payload/types'

import {
  CONDITION_TERRITOIRE_AUCUN_LABEL, CONDITION_TERRITOIRE_CHOISIS_LABEL,
  CONDITION_TERRITOIRE_RECHERCHER_LABEL, conditionTerritoireRetirerLabel,
} from '../content'
import { indexReference, parTypeEtId } from '../figure/referencesCouleur'
import type { TerritoireChoisi } from '../regles/types'

const props = withDefaults(defineProps<{
  reference: readonly Territoire[]
  selection: readonly TerritoireChoisi[]
}>(), { reference: () => [], selection: () => [] })

const emit = defineEmits<{
  basculer: [choisi: TerritoireChoisi, coche: boolean]
}>()

const recherche = ref('')

/** Les résultats de la recherche existante de l'app, bornés comme ses menus. */
const resultats = computed(() => rechercherTerritoires(props.reference, recherche.value, 10))

const parCle = computed(() => indexReference(props.reference))

const cleDe = (t: { type: string; territoire: string }): string => parTypeEtId(t.type, t.territoire)

const estChoisi = (t: { type: string; territoire: string }): boolean =>
  props.selection.some((choisi) => cleDe(choisi) === cleDe(t))

function basculer(territoire: Territoire, coche: boolean): void {
  emit('basculer', { type: territoire.type, territoire: territoire.territoire }, coche)
}
function retirer(choisi: TerritoireChoisi): void {
  emit('basculer', { type: choisi.type, territoire: choisi.territoire }, false)
}
function nomDe(choisi: TerritoireChoisi): string {
  return parCle.value.get(cleDe(choisi))?.nom ?? choisi.territoire
}
</script>

<template>
  <div class="territoires-condition">
    <label class="territoires-condition__champ">
      <span>{{ CONDITION_TERRITOIRE_RECHERCHER_LABEL }}</span>
      <input
        v-model="recherche" class="territoires-condition__input" type="search" autocomplete="off"
        data-condition-territoire-recherche
        :placeholder="CONDITION_TERRITOIRE_RECHERCHER_LABEL"
      />
    </label>
    <div v-if="resultats.length" class="territoires-condition__resultats" role="group">
      <label
        v-for="territoire in resultats" :key="cleDe(territoire)"
        class="territoires-condition__resultat"
      >
        <input
          type="checkbox"
          :data-condition-territoire-resultat="cleDe(territoire)"
          :checked="estChoisi(territoire)"
          @change="basculer(territoire, ($event.target as HTMLInputElement).checked)"
        />
        <span>{{ territoire.nom }}</span>
        <span class="territoires-condition__type">{{ libelleType(territoire.type) }}</span>
      </label>
    </div>
    <p class="territoires-condition__label">{{ CONDITION_TERRITOIRE_CHOISIS_LABEL }}</p>
    <p v-if="!selection.length" class="territoires-condition__vide">{{ CONDITION_TERRITOIRE_AUCUN_LABEL }}</p>
    <ul v-else class="territoires-condition__choisis">
      <li
        v-for="choisi in selection" :key="cleDe(choisi)"
        class="territoires-condition__choisi"
        :data-condition-territoire-choisi="cleDe(choisi)"
      >
        <span>{{ nomDe(choisi) }}</span>
        <span class="territoires-condition__type">{{ libelleType(choisi.type) }}</span>
        <button
          type="button"
          class="territoires-condition__retirer"
          :data-condition-territoire-retirer="cleDe(choisi)"
          :aria-label="conditionTerritoireRetirerLabel(nomDe(choisi))"
          @click="retirer(choisi)"
        >✕</button>
      </li>
    </ul>
  </div>
</template>

<style scoped>
.territoires-condition { display: grid; gap: 8px; min-width: 0; }
.territoires-condition__champ { display: grid; gap: 2px; font: var(--type-figure-label); color: var(--text-secondary); min-width: 0; }
.territoires-condition__input { box-sizing: border-box; width: 100%; min-width: 0; max-width: 100%; min-height: 2.2rem; padding: 0.4rem 0.55rem; border: 1px solid color-mix(in srgb, var(--cahier-default) 30%, transparent); background: transparent; color: inherit; font: 400 0.95rem/1.35 var(--font-body); }
.territoires-condition__resultats { display: grid; gap: 2px; }
.territoires-condition__resultat { display: flex; align-items: center; gap: 8px; font: 400 0.9rem/1.35 var(--font-body); cursor: pointer; }
.territoires-condition__label { margin: 0; color: var(--text-secondary); font: var(--type-figure-label); letter-spacing: var(--type-figure-label-tracking); }
.territoires-condition__vide { margin: 0; color: var(--text-secondary); font: var(--type-figure-legend); }
.territoires-condition__choisis { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
.territoires-condition__choisi { display: flex; align-items: center; gap: 8px; font: 500 0.9rem/1.35 var(--font-body); }
.territoires-condition__type { color: var(--text-secondary); font: var(--type-figure-legend); }
.territoires-condition__retirer { margin-left: auto; min-width: 2rem; min-height: 2rem; padding: 0.25rem 0.5rem; border: 1px solid color-mix(in srgb, var(--cahier-default) 30%, transparent); background: transparent; color: inherit; font: inherit; cursor: pointer; }
.territoires-condition__retirer:hover, .territoires-condition__retirer:focus-visible { outline: var(--focus-ring); outline-offset: 2px; }
</style>
