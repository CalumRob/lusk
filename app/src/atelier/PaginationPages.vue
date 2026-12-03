<script setup lang="ts">
/**
 * La navigation entre les Pages (#1285).
 *
 * Une seule composition pour la Page ouverte et la partie Sources : les deux
 * bouts nomment la destination qu'ils ouvrent et restent des boutons, donc
 * utilisables au clavier. L'Atelier la monte dans la Page affichée.
 */
import type { EntreeSommaire } from '@/atelier/SommairePages.vue'
import {
  NAVIGATION_PAGES_LABEL, pagePrecedenteLabel, pageSuivanteLabel,
} from '@/cahier/content'

defineProps<{
  precedente?: EntreeSommaire | null
  suivante?: EntreeSommaire | null
}>()

defineEmits<{ (e: 'selectionner', id: string): void }>()
</script>

<template>
  <nav
    v-if="precedente || suivante"
    class="atelier-page__pagination"
    :aria-label="NAVIGATION_PAGES_LABEL"
  >
    <button
      v-if="precedente"
      type="button"
      class="atelier-page__pagination-lien"
      :aria-label="pagePrecedenteLabel(precedente.label)"
      @click="$emit('selectionner', precedente.id)"
    >
      <span aria-hidden="true">←</span> {{ precedente.label }}
    </button>
    <span v-else />
    <button
      v-if="suivante"
      type="button"
      class="atelier-page__pagination-lien atelier-page__pagination-lien--suivant"
      :aria-label="pageSuivanteLabel(suivante.label)"
      @click="$emit('selectionner', suivante.id)"
    >
      {{ suivante.label }} <span aria-hidden="true">→</span>
    </button>
  </nav>
</template>
