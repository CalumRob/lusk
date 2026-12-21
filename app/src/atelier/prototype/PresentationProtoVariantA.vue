<script setup lang="ts">
import { computed, reactive } from 'vue'
import { ChevronDown, ChevronRight } from 'lucide-vue-next'

import ProtoAxesFields from './ProtoAxesFields.vue'
import ProtoCouleursFields from './ProtoCouleursFields.vue'
import ProtoDessinFields from './ProtoDessinFields.vue'
import ProtoDimensionsFields from './ProtoDimensionsFields.vue'
import ProtoElementsList from './ProtoElementsList.vue'
import ProtoSpacingFields from './ProtoSpacingFields.vue'
import {
  canvasKeysPourMarque,
  estNue,
  textKeysPourMarque,
  type ProtoMark,
  type ProtoState,
} from './presentationProtoState'

const props = defineProps<{
  state: ProtoState
  mark: ProtoMark
}>()

type SectionId = 'elements' | 'axes' | 'dimensions' | 'espacement' | 'couleurs' | 'dessin'
const ouvert = reactive<Record<SectionId, boolean>>({
  elements: true,
  axes: true,
  dimensions: true,
  espacement: true,
  couleurs: true,
  dessin: true,
})

function basculer(id: SectionId): void {
  ouvert[id] = !ouvert[id]
}

const resumeElements = computed(() => {
  const textKeys = textKeysPourMarque(props.mark)
  const canvasKeys = canvasKeysPourMarque(props.mark)
  const on = textKeys.filter((key) => props.state[key]).length + canvasKeys.filter((key) => props.state[key]).length
  const total = textKeys.length + canvasKeys.length
  return estNue(props.state, props.mark) ? 'Nue' : `${on} / ${total} affichés`
})

const resumeDimensions = computed(() => {
  const width = { full: '100 %', 'two-thirds': '2/3', half: '1/2', third: '1/3' }[props.state.width]
  const height = { compact: 'Compacte', normal: 'Normale', tall: 'Haute' }[props.state.height]
  return `${width} · ${height}`
})

const resumeCouleurs = computed(() =>
  props.state.scaleKind === 'sequentielle' ? 'Séquentielle' : 'Divergente')
const resumeDessin = computed(() => {
  if (props.mark === 'bar') {
    const width = { fine: 'Fines', moyenne: 'Moyennes', large: 'Larges' }[props.state.barWidth]
    return `Barres · ${width}`
  }
  if (props.mark === 'line') return 'Courbe'
  return `Anneau · ${props.state.arcScale === 'commun' ? 'Commune' : 'Chacun le sien'}`
})
</script>

<template>
  <div class="pp-a">
    <div class="pp-a__col">
      <section class="pa-section">
        <button type="button" class="pa-head" :aria-expanded="ouvert.elements" @click="basculer('elements')">
          <span class="pa-num" aria-hidden="true">01</span>
          <span class="pa-title">Éléments</span>
          <span class="pa-resume">{{ resumeElements }}</span>
          <component :is="ouvert.elements ? ChevronDown : ChevronRight" class="pa-chevron" :size="16" aria-hidden="true" />
        </button>
        <div v-if="ouvert.elements" class="pa-body">
          <ProtoElementsList :state="props.state" :mark="props.mark" />
        </div>
      </section>

      <section class="pa-section">
        <button type="button" class="pa-head" :aria-expanded="ouvert.axes" @click="basculer('axes')">
          <span class="pa-num" aria-hidden="true">02</span>
          <span class="pa-title">Axes</span>
          <span class="pa-resume">{{ props.mark === 'arc' ? 'Catégories' : 'Catégories · Valeurs' }}</span>
          <component :is="ouvert.axes ? ChevronDown : ChevronRight" class="pa-chevron" :size="16" aria-hidden="true" />
        </button>
        <div v-if="ouvert.axes" class="pa-body">
          <ProtoAxesFields :state="props.state" :mark="props.mark" />
        </div>
      </section>

      <section class="pa-section">
        <button type="button" class="pa-head" :aria-expanded="ouvert.dimensions" @click="basculer('dimensions')">
          <span class="pa-num" aria-hidden="true">03</span>
          <span class="pa-title">Dimensions</span>
          <span class="pa-resume">{{ resumeDimensions }}</span>
          <component :is="ouvert.dimensions ? ChevronDown : ChevronRight" class="pa-chevron" :size="16" aria-hidden="true" />
        </button>
        <div v-if="ouvert.dimensions" class="pa-body">
          <ProtoDimensionsFields :state="props.state" />
        </div>
      </section>

      <section class="pa-section">
        <button type="button" class="pa-head" :aria-expanded="ouvert.espacement" @click="basculer('espacement')">
          <span class="pa-num" aria-hidden="true">04</span>
          <span class="pa-title">Espacement</span>
          <span class="pa-resume">{{ { compact: 'Compact', normal: 'Normal', aere: 'Aéré' }[props.state.density] }}</span>
          <component :is="ouvert.espacement ? ChevronDown : ChevronRight" class="pa-chevron" :size="16" aria-hidden="true" />
        </button>
        <div v-if="ouvert.espacement" class="pa-body">
          <ProtoSpacingFields :state="props.state" />
        </div>
      </section>

      <section class="pa-section">
        <button type="button" class="pa-head" :aria-expanded="ouvert.couleurs" @click="basculer('couleurs')">
          <span class="pa-num" aria-hidden="true">05</span>
          <span class="pa-title">Couleurs</span>
          <span class="pa-resume">{{ resumeCouleurs }}</span>
          <component :is="ouvert.couleurs ? ChevronDown : ChevronRight" class="pa-chevron" :size="16" aria-hidden="true" />
        </button>
        <div v-if="ouvert.couleurs" class="pa-body">
          <ProtoCouleursFields :state="props.state" />
        </div>
      </section>

      <section class="pa-section">
        <button type="button" class="pa-head" :aria-expanded="ouvert.dessin" @click="basculer('dessin')">
          <span class="pa-num" aria-hidden="true">06</span>
          <span class="pa-title">Dessin</span>
          <span class="pa-resume">{{ resumeDessin }}</span>
          <component :is="ouvert.dessin ? ChevronDown : ChevronRight" class="pa-chevron" :size="16" aria-hidden="true" />
        </button>
        <div v-if="ouvert.dessin" class="pa-body">
          <ProtoDessinFields :state="props.state" :mark="props.mark" />
        </div>
      </section>
    </div>
  </div>
</template>
