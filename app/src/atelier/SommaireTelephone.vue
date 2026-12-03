<script setup lang="ts">
/**
 * Le sommaire téléphone du Cahier (#1286, décision propriétaire).
 *
 * Une seule composition pour l'Atelier et le Cahier de production : un repli
 * `<details>` léger (ni bande, ni filet) qui ouvre la même liste de Pages que le
 * spine de bureau (`SommairePages`). Les styles du repli vivent dans
 * `cahierShell.css` (base `.mobile-index`), jamais dans une seconde variante.
 *
 * Le composant ne choisit pas ce que « sélectionner » veut dire : il relaie
 * l'événement de la liste. En mode une Page, l'appelant ouvre la Page ; en
 * défilement continu, il vise l'ancre du spine.
 */
import type { EntreeSommaire } from '@/cahier/sommaire'
import SommairePages from './SommairePages.vue'

withDefaults(defineProps<{
  entrees: readonly EntreeSommaire[]
  selection: string
  label: string
  gestionnaire?: boolean
}>(), { gestionnaire: true })

const emit = defineEmits<{
  (e: 'selectionner', id: string): void
  (e: 'monter', id: string): void
  (e: 'descendre', id: string): void
  (e: 'ajouter'): void
  (e: 'deplacer-vers', id: string, cibleId: string): void
}>()
</script>

<template>
  <details class="mobile-index">
    <summary>{{ label }}</summary>
    <SommairePages
      :entrees="entrees"
      :selection="selection"
      :label="label"
      :gestionnaire="gestionnaire"
      @selectionner="emit('selectionner', $event)"
      @monter="emit('monter', $event)"
      @descendre="emit('descendre', $event)"
      @ajouter="emit('ajouter')"
      @deplacer-vers="(id, cibleId) => emit('deplacer-vers', id, cibleId)"
    />
  </details>
</template>
