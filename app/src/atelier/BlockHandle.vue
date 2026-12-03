<script setup lang="ts">
/**
 * La poignée de déplacement d'une liste (#1074, repris pour les Rangées et les
 * Blocs en #1273) : glisser à la souris, flèches haut et bas au clavier. Le
 * nom accessible porte la position et les bornes ; l'appelant garde le
 * libellé, donc la même poignée sert une Page, une Rangée ou un Bloc.
 */
import { GripVertical } from 'lucide-vue-next'

import AppIcon from '@/components/AppIcon.vue'

defineProps<{ label: string }>()
const emit = defineEmits<{
  move: [delta: -1 | 1]
  dragstart: [event: DragEvent]
  dragend: []
}>()
</script>

<template>
  <button
    type="button"
    class="atelier-poignee"
    draggable="true"
    :aria-label="label"
    :title="label"
    @keydown.up.prevent="emit('move', -1)"
    @keydown.down.prevent="emit('move', 1)"
    @dragstart="emit('dragstart', $event)"
    @dragend="emit('dragend')"
  >
    <AppIcon :icone="GripVertical" :taille="16" aria-hidden="true" />
  </button>
</template>

<style scoped>
.atelier-poignee {
  display: inline-grid;
  place-items: center;
  width: var(--atelier-icone-largeur, 32px);
  height: var(--atelier-icone-hauteur, 32px);
  padding: 0;
  border: 0;
  border-radius: 0;
  background: transparent;
  color: var(--muted);
  cursor: grab;
  touch-action: none;
}
.atelier-poignee:active { cursor: grabbing; }
.atelier-poignee:hover { background: color-mix(in srgb, currentColor 8%, transparent); color: var(--red); }
.atelier-poignee:focus-visible { outline: 2px solid var(--accent-primary); outline-offset: 2px; }
</style>
