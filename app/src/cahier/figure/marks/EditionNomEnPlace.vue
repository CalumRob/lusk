<script setup lang="ts">
/**
 * La boîte d'édition en place d'un libellé de Figure (#1598), partagée par
 * Barres et Anneau : le champ (Entrée/flou valident, Échap annule) et le
 * bouton « Automatique » quand un libellé écrit surcharge le nom automatique.
 * Le parent fournit le positionnement (`style`) et pilote l'état avec
 * `useEditionNomEnPlace` ; les styles de la boîte vivent une seule fois dans
 * `editionNomEnPlace.css`.
 */
import './editionNomEnPlace.css'

const props = withDefaults(defineProps<{
  texte: string
  etiquetteAria: string
  aAuto?: boolean
  libelleAuto?: string
}>(), {
  aAuto: false,
  libelleAuto: '',
})

const emit = defineEmits<{
  'update:texte': [texte: string]
  valider: [retourFocus: boolean]
  annuler: []
  reinitialiser: []
}>()

function surSaisie(evenement: Event): void {
  emit('update:texte', (evenement.target as HTMLInputElement).value)
}
</script>

<template>
  <div class="cahier-edition-nom" data-edition-nom-boite>
    <input
      class="cahier-edition-nom__champ"
      data-edition-nom
      type="text"
      maxlength="120"
      :value="props.texte"
      :aria-label="props.etiquetteAria"
      @input="surSaisie"
      @keydown.stop.enter.prevent="emit('valider', true)"
      @keydown.stop.esc.prevent="emit('annuler')"
      @blur="emit('valider', false)"
    />
    <button
      v-if="props.aAuto"
      type="button"
      class="cahier-edition-nom__auto"
      data-edition-auto
      @pointerdown.prevent="emit('reinitialiser')"
      @click.stop.prevent="emit('reinitialiser')"
    >{{ props.libelleAuto }}</button>
  </div>
</template>
