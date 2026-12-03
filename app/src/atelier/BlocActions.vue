<script setup lang="ts">
/**
 * Les commandes communes à tout Bloc (#1273) : poignée de déplacement, flèches
 * de toucher, « Placer à côté », puis les actions propres au Bloc (édition,
 * réglages…) et le retrait. Un seul propriétaire, partagé par le texte et la
 * Figure : un nouveau type de Bloc n'invente pas ses gestes.
 */
import { ChevronDown, ChevronUp, Columns2, Trash2 } from 'lucide-vue-next'

import {
  DESCENDRE_BLOC_LABEL, MONTER_BLOC_LABEL, PLACER_A_COTE_LABEL, poigneeDeplacementLabel,
  type PositionDeplacement,
} from '@/cahier/content'

import BlockHandle from './BlockHandle.vue'
import IconButton from './IconButton.vue'

const props = defineProps<{
  position: PositionDeplacement
  removeLabel: string
}>()
const emit = defineEmits<{
  remove: []
  move: [delta: -1 | 1]
  'move-colonne': [delta: -1 | 1]
  'move-rangee': [delta: -1 | 1]
  'placer-a-cote': []
  dragstart: [event: DragEvent]
  dragend: []
}>()
</script>

<template>
  <div class="atelier-bloc__actions">
    <BlockHandle
      :label="poigneeDeplacementLabel(props.position)"
      @move="emit('move', $event)"
      @move-colonne="emit('move-colonne', $event)"
      @move-rangee="emit('move-rangee', $event)"
      @dragstart="emit('dragstart', $event)"
      @dragend="emit('dragend')"
    />
    <IconButton
      class="atelier-touch-only"
      :icon="ChevronUp"
      :label="MONTER_BLOC_LABEL"
      :disabled="props.position.position === 1"
      @click="emit('move', -1)"
    />
    <IconButton
      class="atelier-touch-only"
      :icon="ChevronDown"
      :label="DESCENDRE_BLOC_LABEL"
      :disabled="props.position.position === props.position.total"
      @click="emit('move', 1)"
    />
    <IconButton
      :icon="Columns2"
      :label="PLACER_A_COTE_LABEL"
      @click="emit('placer-a-cote')"
    />
    <slot />
    <IconButton :icon="Trash2" :label="props.removeLabel" @click="emit('remove')" />
  </div>
</template>
