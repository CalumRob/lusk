<script setup lang="ts">
/**
 * La boîte de presets partagée (#1452 revue) : UNE grille plate et sans texte
 * des couleurs préréglées, pour les deux flux de couleur de la boîte à
 * outils — ensembles catégoriels (couleur de catégorie) et arrêts des
 * préréglages d'échelle (éditeur d'arrêt). Union dédupliquée par hex entre
 * les deux familles, 12 pastilles par rangée, infobulle = le hex seul. Le
 * parent décide quoi faire du hex choisi ; `selection` souligne la couleur
 * courante de l'hôte.
 */
import { computed } from 'vue'

import { PRESETS_ECHELLES, PRESETS_PALETTES_CATEGORIELLES } from '@/cahier/figure/echellesCouleur'

const props = withDefaults(defineProps<{
  /** La couleur actuellement choisie par l'hôte (contour sur sa pastille), ou rien. */
  selection?: string | null
}>(), { selection: null })

const emit = defineEmits<{ choisir: [hex: string] }>()

/** L'union dédupliquée (par hex, insensible à la casse) des deux familles, dans leur ordre de présentation. */
const couleurs = computed<string[]>(() => {
  const vus = new Set<string>()
  const out: string[] = []
  for (const preset of [...PRESETS_PALETTES_CATEGORIELLES, ...PRESETS_ECHELLES]) {
    for (const hex of preset.colors) {
      const cle = hex.toLowerCase()
      if (vus.has(cle)) continue
      vus.add(cle)
      out.push(hex)
    }
  }
  return out
})

function estSelectionnee(hex: string): boolean {
  return props.selection?.toLowerCase() === hex.toLowerCase()
}
</script>

<template>
  <div class="presets-couleur" role="group" aria-label="Presets">
    <button
      v-for="hex in couleurs"
      :key="hex"
      type="button"
      class="presets-couleur__pastille"
      :data-preset-color="hex"
      :style="{ background: hex, outline: estSelectionnee(hex) ? '2px solid var(--accent-primary, #b3261e)' : 'none' }"
      :title="hex"
      :aria-label="hex"
      @mousedown.prevent
      @click="emit('choisir', hex)"
    />
  </div>
</template>

<style scoped>
/* 12 colonnes fluides (#1452 revue) : les pistes rétrécissent sous la largeur
   du panneau (jamais d'overflow horizontal, même à 280 px) ; à largeur de
   bureau la pastille reste à 20 px. */
.presets-couleur { display: grid; grid-template-columns: repeat(12, minmax(0, 1fr)); gap: 3px; width: 100%; min-width: 0; box-sizing: border-box; }
.presets-couleur__pastille { width: min(20px, 100%); aspect-ratio: 1; border: 1px solid var(--editorial-page-border-color, #ddd); padding: 0; cursor: pointer; background: transparent; }
</style>
