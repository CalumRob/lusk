<script setup lang="ts">
import { AlignCenter, AlignLeft, AlignRight } from 'lucide-vue-next'

import type { ProtoState } from './presentationProtoState'

const props = defineProps<{
  state: ProtoState
  /** Réglage seul (détail d'une ligne) ; sans champ, les trois. */
  field?: 'width' | 'height' | 'align'
}>()

const WIDTHS = [
  { value: 'full', label: '100 %', title: 'Pleine largeur' },
  { value: 'two-thirds', label: '2/3', title: 'Deux tiers' },
  { value: 'half', label: '1/2', title: 'Moitié' },
  { value: 'third', label: '1/3', title: 'Tiers' },
] as const

const HEIGHTS = [
  { value: 'compact', label: 'Compacte' },
  { value: 'normal', label: 'Normale' },
  { value: 'tall', label: 'Haute' },
] as const
</script>

<template>
  <div class="pp-dims" :class="{ 'pp-dims--single': props.field }">
    <div v-if="!props.field || props.field === 'width'" class="pp-field">
      <span v-if="!props.field" class="pp-label">Largeur</span>
      <div class="pp-seg" role="group" aria-label="Largeur">
        <button
          v-for="item in WIDTHS"
          :key="item.value"
          type="button"
          class="pp-seg__btn"
          :title="item.title"
          :aria-label="item.title"
          :aria-pressed="props.state.width === item.value"
          @click="props.state.width = item.value"
        >{{ item.label }}</button>
      </div>
    </div>

    <div v-if="!props.field || props.field === 'align'" class="pp-field">
      <span v-if="!props.field" class="pp-label">Alignement</span>
      <div class="pp-seg" role="group" aria-label="Alignement">
        <button
          type="button"
          class="pp-seg__btn"
          title="Aligner à gauche"
          aria-label="Aligner la figure à gauche"
          :aria-pressed="props.state.align === 'left'"
          @click="props.state.align = 'left'"
        ><AlignLeft :size="15" aria-hidden="true" /></button>
        <button
          type="button"
          class="pp-seg__btn"
          title="Centrer"
          aria-label="Centrer la figure"
          :aria-pressed="props.state.align === 'center'"
          @click="props.state.align = 'center'"
        ><AlignCenter :size="15" aria-hidden="true" /></button>
        <button
          type="button"
          class="pp-seg__btn"
          title="Aligner à droite"
          aria-label="Aligner la figure à droite"
          :aria-pressed="props.state.align === 'right'"
          @click="props.state.align = 'right'"
        ><AlignRight :size="15" aria-hidden="true" /></button>
      </div>
    </div>

    <div v-if="!props.field || props.field === 'height'" class="pp-field">
      <span v-if="!props.field" class="pp-label">Hauteur</span>
      <div class="pp-seg" role="group" aria-label="Hauteur">
        <button
          v-for="item in HEIGHTS"
          :key="item.value"
          type="button"
          class="pp-seg__btn"
          :aria-pressed="props.state.height === item.value"
          @click="props.state.height = item.value"
        >{{ item.label }}</button>
      </div>
    </div>
  </div>
</template>
