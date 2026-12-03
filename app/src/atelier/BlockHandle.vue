<script setup lang="ts">
/**
 * La poignée de déplacement d'une liste (#1074, repris pour les Rangées et les
 * Blocs en #1273). Le nom accessible porte le même cadre de position que
 * l'annonce ; au clavier, haut et bas déplacent d'un cran, gauche et droite
 * changent de colonne (Bloc), Alt+haut et bas changent de Rangée (Bloc).
 * L'apparence est celle du bouton-icône partagé : la poignée n'ajoute que le
 * curseur de glissement.
 */
import { GripVertical } from 'lucide-vue-next'

import AppIcon from '@/components/AppIcon.vue'

defineProps<{ label: string }>()
const emit = defineEmits<{
  move: [delta: -1 | 1]
  'move-colonne': [delta: -1 | 1]
  'move-rangee': [delta: -1 | 1]
  dragstart: [event: DragEvent]
  dragend: []
}>()

function surTouche(event: KeyboardEvent): void {
  if (event.key === 'ArrowUp' && event.altKey) {
    event.preventDefault()
    emit('move-rangee', -1)
  } else if (event.key === 'ArrowDown' && event.altKey) {
    event.preventDefault()
    emit('move-rangee', 1)
  } else if (event.key === 'ArrowLeft') {
    event.preventDefault()
    emit('move-colonne', -1)
  } else if (event.key === 'ArrowRight') {
    event.preventDefault()
    emit('move-colonne', 1)
  } else if (event.key === 'ArrowUp') {
    event.preventDefault()
    emit('move', -1)
  } else if (event.key === 'ArrowDown') {
    event.preventDefault()
    emit('move', 1)
  }
}
</script>

<template>
  <button
    type="button"
    class="atelier-icone atelier-poignee"
    draggable="true"
    :aria-label="label"
    :title="label"
    @keydown="surTouche"
    @dragstart="emit('dragstart', $event)"
    @dragend="emit('dragend')"
  >
    <AppIcon :icone="GripVertical" :taille="16" aria-hidden="true" />
  </button>
</template>

<style scoped>
.atelier-poignee { cursor: grab; touch-action: none; }
.atelier-poignee:active { cursor: grabbing; }
</style>
