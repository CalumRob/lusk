<script setup lang="ts">
import type { ProtoMark, ProtoState } from './presentationProtoState'

const props = defineProps<{
  state: ProtoState
  mark: ProtoMark
}>()

const LARGEURS = [
  { value: 'fine', label: 'Fines' },
  { value: 'moyenne', label: 'Moyennes' },
  { value: 'large', label: 'Larges' },
] as const

const SOURCES = [
  { value: 'cellule', label: 'Indicateur' },
  { value: 'territoire', label: 'Territoire' },
] as const

const ECHELLES_ANNEAU = [
  { value: 'chacun-le-sien', label: 'Chacun le sien' },
  { value: 'commun', label: 'Commune' },
] as const
</script>

<template>
  <div class="pp-drawn">
    <template v-if="props.mark === 'bar'">
      <div class="pp-field">
        <span class="pp-label">Largeur des barres</span>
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
      <div class="pp-field">
        <span class="pp-label">Nom des barres</span>
        <div class="pp-seg" role="group" aria-label="Nom des barres">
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
      <div class="pp-field">
        <span class="pp-label">Nom des séries</span>
        <div class="pp-seg" role="group" aria-label="Nom des séries">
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
      <div class="pp-field">
        <span class="pp-label">Échelle des anneaux</span>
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
