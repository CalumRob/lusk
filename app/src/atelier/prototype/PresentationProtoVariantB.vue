<script setup lang="ts">
import { computed, ref } from 'vue'

import ProtoAxesFields from './ProtoAxesFields.vue'
import ProtoCouleursFields from './ProtoCouleursFields.vue'
import ProtoDessinFields from './ProtoDessinFields.vue'
import ProtoDimensionsFields from './ProtoDimensionsFields.vue'
import ProtoElementsList from './ProtoElementsList.vue'
import ProtoSpacingFields from './ProtoSpacingFields.vue'
import {
  canvasKeysPourMarque,
  textKeysPourMarque,
  type ProtoMark,
  type ProtoState,
} from './presentationProtoState'

const props = defineProps<{
  state: ProtoState
  mark: ProtoMark
}>()

type TabId = 'elements' | 'axes' | 'dimensions' | 'espacement' | 'couleurs' | 'dessin'
const ONGLETS: ReadonlyArray<{ id: TabId; label: string; num: string }> = [
  { id: 'elements', label: 'Éléments', num: '01' },
  { id: 'axes', label: 'Axes', num: '02' },
  { id: 'dimensions', label: 'Dimensions', num: '03' },
  { id: 'espacement', label: 'Espacement', num: '04' },
  { id: 'couleurs', label: 'Couleurs', num: '05' },
  { id: 'dessin', label: 'Dessin', num: '06' },
]
const onglet = ref<TabId>('elements')

const ongletActif = computed(() => ONGLETS.find((item) => item.id === onglet.value) ?? ONGLETS[0]!)

const resume = computed(() => {
  const textKeys = textKeysPourMarque(props.mark)
  const canvasKeys = canvasKeysPourMarque(props.mark)
  const on = textKeys.filter((key) => props.state[key]).length + canvasKeys.filter((key) => props.state[key]).length
  const total = textKeys.length + canvasKeys.length
  const width = { full: '100 %', 'two-thirds': '2/3', half: '1/2', third: '1/3' }[props.state.width]
  const hauteur = { compact: 'Compacte', normal: 'Normale', tall: 'Haute' }[props.state.height]
  const densite = { compact: 'Compact', normal: 'Normal', aere: 'Aéré' }[props.state.density]
  return { elements: `${on} / ${total} affichés`, mise: `${width} · ${hauteur} · ${densite}` }
})
</script>

<template>
  <div class="pp-b">
    <div class="pb-rail">
      <div class="pb-tabs" role="tablist" aria-label="Présentation de la figure">
        <button
          v-for="item in ONGLETS"
          :id="`pb-tab-${item.id}`"
          :key="item.id"
          type="button"
          role="tab"
          class="pb-tab"
          :aria-selected="onglet === item.id"
          :aria-controls="`pb-panel-${item.id}`"
          :tabindex="onglet === item.id ? 0 : -1"
          @click="onglet = item.id"
        >
          <span class="pb-tab__num" aria-hidden="true">{{ item.num }}</span>
          <span class="pb-tab__label">{{ item.label }}</span>
        </button>
      </div>
      <div class="pb-summary" aria-live="polite">
        <span class="pb-summary__line">{{ resume.elements }}</span>
        <span class="pb-summary__line pb-summary__line--muted">{{ resume.mise }}</span>
        <span class="pb-summary__line pb-summary__line--muted">{{ props.mark === 'bar' ? 'Barres' : props.mark === 'line' ? 'Courbe' : 'Anneau' }} · {{ props.state.scaleKind === 'sequentielle' ? 'Séquentielle' : 'Divergente' }}</span>
      </div>
    </div>

    <div
      :id="`pb-panel-${onglet}`"
      class="pb-panel"
      role="tabpanel"
      :aria-labelledby="`pb-tab-${onglet}`"
    >
      <h3 class="pb-panel__titre">
        <span class="pb-panel__num" aria-hidden="true">{{ ongletActif.num }}</span>
        {{ ongletActif.label }}
      </h3>

      <ProtoElementsList v-if="onglet === 'elements'" :state="props.state" :mark="props.mark" />
      <ProtoAxesFields v-else-if="onglet === 'axes'" :state="props.state" :mark="props.mark" />
      <ProtoDimensionsFields v-else-if="onglet === 'dimensions'" :state="props.state" />
      <ProtoSpacingFields v-else-if="onglet === 'espacement'" :state="props.state" />
      <ProtoCouleursFields v-else-if="onglet === 'couleurs'" :state="props.state" />
      <ProtoDessinFields v-else :state="props.state" :mark="props.mark" />
    </div>
  </div>
</template>
