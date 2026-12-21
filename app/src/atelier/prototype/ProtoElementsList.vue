<script setup lang="ts">
import { computed } from 'vue'

import ProtoSwitch from './ProtoSwitch.vue'
import {
  canvasKeysPourMarque,
  estNue,
  passerNue,
  textKeysPourMarque,
  type ProtoCanvasKey,
  type ProtoElementKey,
  type ProtoMark,
  type ProtoState,
  type ProtoTextKey,
} from './presentationProtoState'

const props = defineProps<{
  state: ProtoState
  mark: ProtoMark
}>()

interface ElementItem {
  key: ProtoElementKey
  label: string
  tag?: string
}

const TEXT_LABELS: Record<ProtoTextKey, string> = {
  title: 'Titre',
  subtitle: 'Sous-titre',
  axisX: 'Titre de l’axe X',
  axisY: 'Titre de l’axe Y',
  legend: 'Légende',
  sources: 'Sources',
  groupNames: 'Noms de groupe',
}

const CANVAS_ITEMS: Record<ProtoCanvasKey, { label: string; tag: string }> = {
  points: { label: 'Points', tag: 'Courbe' },
  barNames: { label: 'Noms des barres', tag: 'Barres' },
}

const textItems = computed<ElementItem[]>(() =>
  textKeysPourMarque(props.mark).map((key) => ({
    key,
    label: TEXT_LABELS[key],
    ...(key === 'groupNames' ? { tag: 'Anneau' } : {}),
  })))

const canvasItems = computed<ElementItem[]>(() =>
  canvasKeysPourMarque(props.mark).map((key) => ({ key, ...CANVAS_ITEMS[key] })))

const nue = computed(() => estNue(props.state, props.mark))

function toggle(key: ProtoElementKey): void {
  props.state[key] = !props.state[key]
}
function nueAction(): void {
  passerNue(props.state, props.mark)
}
</script>

<template>
  <div class="pp-elements">
    <div class="pp-subhead">
      <span class="pp-label">Textes de la figure</span>
      <button
        type="button"
        class="pp-chip"
        :aria-pressed="nue"
        title="Masquer tous les textes de la figure"
        @click="nueAction"
      >Nue</button>
    </div>
    <ul class="pp-rows">
      <li v-for="item in textItems" :key="item.key" class="pp-row">
        <span class="pp-row__label">
          {{ item.label }}
          <span v-if="item.tag" class="pp-mark-tag">{{ item.tag }}</span>
        </span>
        <ProtoSwitch
          :checked="props.state[item.key]"
          :label="item.label"
          @toggle="toggle(item.key)"
        />
      </li>
    </ul>

    <template v-if="canvasItems.length">
      <p class="pp-label pp-label--sub">Sur le dessin</p>
      <ul class="pp-rows">
        <li v-for="item in canvasItems" :key="item.key" class="pp-row">
          <span class="pp-row__label">
            {{ item.label }}
            <span v-if="item.tag" class="pp-mark-tag">{{ item.tag }}</span>
          </span>
          <ProtoSwitch
            :checked="props.state[item.key]"
            :label="item.label"
            @toggle="toggle(item.key)"
          />
        </li>
      </ul>
    </template>
  </div>
</template>
