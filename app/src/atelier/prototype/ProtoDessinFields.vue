<script setup lang="ts">
import { computed } from 'vue'

import type { ProtoMark, ProtoState } from './presentationProtoState'

const props = defineProps<{
  state: ProtoState
  mark: ProtoMark
  /** Réglage seul (détail d'une ligne) ; sans champ, tout le dessin de la marque. */
  field?: 'barWidth' | 'nameSource' | 'arcScale'
}>()

const LARGEURS = [
  { value: 'fine', label: 'Fines' },
  { value: 'moyenne', label: 'Moyennes' },
  { value: 'large', label: 'Larges' },
] as const

const SOURCES = [
  { value: 'cellule', label: 'Cellule' },
  { value: 'territoire', label: 'Territoire' },
] as const

const ECHELLES_ANNEAU = [
  { value: 'chacun-le-sien', label: 'Chacun le sien' },
  { value: 'commun', label: 'Commune' },
] as const

const montreLargeur = computed(
  () => props.mark === 'bar' && (!props.field || props.field === 'barWidth'),
)
const montreSource = computed(
  () => (props.mark === 'bar' || props.mark === 'line') && (!props.field || props.field === 'nameSource'),
)
const montreEchelle = computed(
  () => props.mark === 'arc' && (!props.field || props.field === 'arcScale'),
)
</script>

<template>
  <div class="pp-drawn">
    <template v-if="props.mark === 'bar'">
      <div v-if="montreLargeur" class="pp-field">
        <span v-if="!props.field" class="pp-label">Largeur des barres</span>
        <div class="pp-seg" role="group" aria-label="Largeur des barres">
          <button
            v-for="item in LARGEURS"
            :key="item.value"
            type="button"
            class="pp-seg__btn"
            :aria-pressed="props.state.barWidth === item.value"
            @click="props.state.barWidth = item.value"
          >{{ item.label }}</button>
        </div>
      </div>
      <div v-if="montreSource" class="pp-field">
        <span v-if="!props.field" class="pp-label">Nom source</span>
        <div class="pp-seg" role="group" aria-label="Nom source des barres">
          <button
            v-for="item in SOURCES"
            :key="item.value"
            type="button"
            class="pp-seg__btn"
            :aria-pressed="props.state.barNameSource === item.value"
            @click="props.state.barNameSource = item.value"
          >{{ item.label }}</button>
        </div>
      </div>
    </template>

    <template v-else-if="props.mark === 'line'">
      <div v-if="montreSource" class="pp-field">
        <span v-if="!props.field" class="pp-label">Nom source</span>
        <div class="pp-seg" role="group" aria-label="Nom source des séries">
          <button
            v-for="item in SOURCES"
            :key="item.value"
            type="button"
            class="pp-seg__btn"
            :aria-pressed="props.state.lineNameSource === item.value"
            @click="props.state.lineNameSource = item.value"
          >{{ item.label }}</button>
        </div>
      </div>
    </template>

    <template v-else>
      <div v-if="montreEchelle" class="pp-field">
        <span v-if="!props.field" class="pp-label">Échelle des anneaux</span>
        <div class="pp-seg" role="group" aria-label="Échelle des anneaux">
          <button
            v-for="item in ECHELLES_ANNEAU"
            :key="item.value"
            type="button"
            class="pp-seg__btn"
            :aria-pressed="props.state.arcScale === item.value"
            @click="props.state.arcScale = item.value"
          >{{ item.label }}</button>
        </div>
      </div>
    </template>
  </div>
</template>
