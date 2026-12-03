<script setup lang="ts">
/**
 * PROTOTYPE — jetable, branche `prototype/atelier-bloc-editing`. Jamais fusionné.
 *
 * Le panneau d'état du prototype : il montre le modèle réel (rangées, colonnes,
 * poids, Encadrés) après chaque geste. Repliable, en bas à gauche, jamais monté
 * hors du prototype.
 */
import { ChevronDown, ChevronUp } from 'lucide-vue-next'
import { computed, ref } from 'vue'

import type { CahierPage } from '@/cahier/cahier'

import { modeleTexte } from './operations'

const props = defineProps<{
  page?: CahierPage
  /** Le modèle déjà mis en lignes (variante D, conteneurs). */
  model?: readonly string[]
}>()
const emit = defineEmits<{ reinitialiser: [] }>()

const ouvert = ref(true)
const lignes = computed<readonly string[]>(() => props.model ?? (props.page ? modeleTexte(props.page) : []))
</script>

<template>
  <aside class="proto-etat" aria-label="Modèle du prototype">
    <button
      type="button"
      class="proto-etat__entete"
      aria-controls="proto-etat-modele"
      :aria-expanded="ouvert"
      @click="ouvert = !ouvert"
    >
      <span>Modèle</span>
      <ChevronDown v-if="ouvert" :size="14" aria-hidden="true" />
      <ChevronUp v-else :size="14" aria-hidden="true" />
    </button>
    <div v-if="ouvert" id="proto-etat-modele" class="proto-etat__corps">
      <pre class="proto-etat__modele">{{ lignes.join('\n') }}</pre>
      <button type="button" class="proto-etat__reset" @click="emit('reinitialiser')">
        Réinitialiser la démo
      </button>
    </div>
  </aside>
</template>

<style scoped>
.proto-etat {
  position: fixed;
  bottom: 64px;
  left: var(--space-4);
  z-index: 60;
  width: min(260px, calc(100vw - 2 * var(--space-4)));
  border: 1px solid var(--editorial-page-border-color);
  background: var(--editorial-paper);
  box-shadow: 0 2px 10px color-mix(in srgb, var(--ink) 18%, transparent);
  font: var(--type-figure-legend, 12px/1.4 var(--font-body));
}
.proto-etat__entete {
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  min-height: 34px;
  padding: 0 var(--space-3);
  border: 0;
  border-bottom: 1px solid var(--editorial-page-border-color);
  background: var(--editorial-paper-deep);
  color: var(--ink);
  font: 600 12px/1 var(--font-body);
  cursor: pointer;
}
.proto-etat__entete:focus-visible { outline: 2px solid var(--accent-primary); outline-offset: 2px; }
.proto-etat__corps { padding: var(--space-2) var(--space-3) var(--space-3); }
.proto-etat__modele {
  max-height: 128px;
  margin: 0;
  overflow: auto;
  color: var(--ink);
  font: 10px/1.45 var(--font-mono, monospace);
  white-space: pre-wrap;
}
.proto-etat__reset {
  margin-top: var(--space-2);
  min-height: 28px;
  padding: 0 var(--space-2);
  border: 1px solid color-mix(in srgb, var(--ink) 30%, transparent);
  background: transparent;
  color: var(--red);
  font: 12px/1 var(--font-body);
  cursor: pointer;
}
.proto-etat__reset:hover { background: var(--editorial-paper-deep); }
.proto-etat__reset:focus-visible { outline: 2px solid var(--accent-primary); outline-offset: 2px; }
</style>
