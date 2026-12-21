<script setup lang="ts">
import { computed, ref } from 'vue'
import { ChevronDown, ChevronRight } from 'lucide-vue-next'

import ProtoSwitch from './ProtoSwitch.vue'
import {
  PROTO_Y_DOMAIN,
  formatNaturel,
  valeursHorsEtendue,
  type ProtoMark,
  type ProtoState,
} from './presentationProtoState'

const props = defineProps<{
  state: ProtoState
  mark: ProtoMark
  /** Bloc seul (détail d'une ligne) ; sans partie, les deux blocs. */
  part?: 'categories' | 'values'
  /** Variante compacte (panneau latéral du schéma). */
  compact?: boolean
}>()

const renommerOuvert = ref(false)
const yAvecAxe = computed(() => props.mark !== 'arc')
const catAxisLabel = computed(() => (props.mark === 'arc' ? 'Catégories' : 'Axe des catégories (X)'))
const horsEtendue = computed(() => valeursHorsEtendue(props.state))
const placeholders = {
  min: formatNaturel(PROTO_Y_DOMAIN.min),
  max: formatNaturel(PROTO_Y_DOMAIN.max),
}
const FORMATS = [
  { value: 'auto', label: 'Auto' },
  { value: 'milliers', label: 'En milliers (÷ 1 000)' },
  { value: 'decimales1', label: 'Décimales (1)' },
  { value: 'pourcentage', label: 'Pourcentage' },
]

const montreCategories = computed(() => !props.part || props.part === 'categories')
const montreValeurs = computed(() => yAvecAxe.value && (!props.part || props.part === 'values'))

function renommer(i: number, event: Event): void {
  props.state.categories[i]!.label = (event.target as HTMLInputElement).value
}
</script>

<template>
  <div class="pp-axes" :class="{ 'pp-axes--compact': props.compact }">
    <div v-if="montreCategories" class="pp-axis">
      <h3 v-if="!props.part" class="pp-axis__title">{{ catAxisLabel }}</h3>
      <div class="pp-rows">
        <div class="pp-row">
          <span class="pp-row__label">Étiquettes</span>
          <ProtoSwitch
            :checked="props.state.catLabels"
            label="Étiquettes de l’axe des catégories"
            @toggle="props.state.catLabels = !props.state.catLabels"
          />
        </div>
        <div class="pp-row">
          <span class="pp-row__label">Étiquettes inclinées</span>
          <ProtoSwitch
            :checked="props.state.inclineLabels"
            label="Étiquettes inclinées"
            @toggle="props.state.inclineLabels = !props.state.inclineLabels"
          />
        </div>
      </div>
      <button
        type="button"
        class="pp-disclosure"
        :aria-expanded="renommerOuvert"
        @click="renommerOuvert = !renommerOuvert"
      >
        <component :is="renommerOuvert ? ChevronDown : ChevronRight" :size="14" aria-hidden="true" />
        Renommer les libellés
      </button>
      <ul v-if="renommerOuvert" class="pp-rename">
        <li v-for="(cat, index) in props.state.categories" :key="cat.id" class="pp-rename__row">
          <span class="pp-rename__initial" aria-hidden="true">{{ cat.label.slice(0, 1) }}</span>
          <input
            class="pp-input pp-input--small"
            type="text"
            :value="cat.label"
            :aria-label="`Libellé affiché de la catégorie ${index + 1}`"
            @input="renommer(index, $event)"
          />
        </li>
      </ul>
    </div>

    <div v-if="montreValeurs" class="pp-axis">
      <h3 v-if="!props.part" class="pp-axis__title">Axe des valeurs (Y)</h3>
      <div class="pp-rows">
        <div class="pp-row">
          <span class="pp-row__label">Graduations</span>
          <ProtoSwitch
            :checked="props.state.yTicks"
            label="Graduations de l’axe des valeurs"
            @toggle="props.state.yTicks = !props.state.yTicks"
          />
        </div>
        <div class="pp-row">
          <span class="pp-row__label">Étiquettes</span>
          <ProtoSwitch
            :checked="props.state.yLabels"
            label="Étiquettes de l’axe des valeurs"
            @toggle="props.state.yLabels = !props.state.yLabels"
          />
        </div>
      </div>
      <label class="pp-field">
        <span class="pp-label">Format des étiquettes</span>
        <select v-model="props.state.yFormat" class="pp-select">
          <option v-for="option in FORMATS" :key="option.value" :value="option.value">{{ option.label }}</option>
        </select>
      </label>
      <div class="pp-field">
        <span class="pp-label">Étendue</span>
        <div class="pp-range">
          <label class="pp-range__field">
            <span class="pp-range__tag">Min.</span>
            <input
              class="pp-input"
              type="number"
              inputmode="decimal"
              :value="props.state.yMin"
              :placeholder="placeholders.min"
              :aria-label="`Étendue minimale (naturel : ${placeholders.min})`"
              @input="props.state.yMin = ($event.target as HTMLInputElement).value"
            />
          </label>
          <span class="pp-range__sep" aria-hidden="true">–</span>
          <label class="pp-range__field">
            <span class="pp-range__tag">Max.</span>
            <input
              class="pp-input"
              type="number"
              inputmode="decimal"
              :value="props.state.yMax"
              :placeholder="placeholders.max"
              :aria-label="`Étendue maximale (naturel : ${placeholders.max})`"
              @input="props.state.yMax = ($event.target as HTMLInputElement).value"
            />
          </label>
        </div>
        <p class="pp-hint">Étendue naturelle : {{ placeholders.min }} – {{ placeholders.max }}</p>
        <p v-if="horsEtendue > 0" class="pp-note" role="status">
          {{ horsEtendue }} valeur{{ horsEtendue > 1 ? 's' : '' }} hors de l’étendue — flèche affichée au bord de l’axe
        </p>
      </div>
    </div>
  </div>
</template>
