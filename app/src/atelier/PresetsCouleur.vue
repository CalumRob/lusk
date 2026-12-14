<script setup lang="ts">
/**
 * La boîte de couleurs préréglées partagée (#1452 revue) : UNE grille compacte
 * pour les deux flux de couleur de la boîte à outils — les ensembles
 * catégoriels du sélecteur de catégorie, et les arrêts des préréglages
 * d'échelle (séquentiels et divergentes) dans l'éditeur d'arrêt. Deux rangées
 * labellées (« Catégorielles » / « Échelles »), couleurs dédupliquées par hex
 * entre les deux familles (une couleur partagée n'apparaît qu'une fois, dans
 * les Catégorielles). Le parent décide quoi faire du hex choisi (couleur de
 * catégorie ou arrêt d'échelle) ; `selection` souligne la couleur courante.
 */
import { computed } from 'vue'

import { PRESETS_ECHELLES, PRESETS_PALETTES_CATEGORIELLES } from '@/cahier/figure/echellesCouleur'
import { FIGURE_PRESETS_CATEGORIELLES_LABEL, FIGURE_PRESETS_ECHELLES_LABEL } from '@/cahier/content'

const props = withDefaults(defineProps<{
  /** La couleur actuellement choisie par l'hôte (contour sur sa pastille), ou rien. */
  selection?: string | null
}>(), { selection: null })

const emit = defineEmits<{ choisir: [hex: string] }>()

interface CouleurPreset { hex: string; source: string }

function aplati(
  ensembles: readonly { label: string; colors: readonly string[] }[],
  vus: Set<string>,
): CouleurPreset[] {
  const out: CouleurPreset[] = []
  for (const ensemble of ensembles) {
    for (const hex of ensemble.colors) {
      const cle = hex.toLowerCase()
      if (vus.has(cle)) continue
      vus.add(cle)
      out.push({ hex, source: ensemble.label })
    }
  }
  return out
}

const rangees = computed(() => {
  const vus = new Set<string>()
  return [
    { id: 'categoriel', label: FIGURE_PRESETS_CATEGORIELLES_LABEL, couleurs: aplati(PRESETS_PALETTES_CATEGORIELLES, vus) },
    { id: 'echelle', label: FIGURE_PRESETS_ECHELLES_LABEL, couleurs: aplati(PRESETS_ECHELLES, vus) },
  ]
})

function estSelectionnee(hex: string): boolean {
  return props.selection?.toLowerCase() === hex.toLowerCase()
}
</script>

<template>
  <div class="presets-couleur">
    <div v-for="rangee in rangees" :key="rangee.id" class="presets-couleur__rangee" role="group" :aria-label="rangee.label">
      <span class="presets-couleur__label">{{ rangee.label }}</span>
      <div class="presets-couleur__grille">
        <button
          v-for="couleur in rangee.couleurs"
          :key="couleur.hex"
          type="button"
          class="presets-couleur__pastille"
          :data-preset-color="couleur.hex"
          :style="{ background: couleur.hex, outline: estSelectionnee(couleur.hex) ? '2px solid var(--accent-primary, #b3261e)' : 'none' }"
          :title="`${couleur.hex} — ${couleur.source}`"
          :aria-label="`${couleur.hex} (${couleur.source})`"
          @mousedown.prevent
          @click="emit('choisir', couleur.hex)"
        />
      </div>
    </div>
  </div>
</template>

<style scoped>
.presets-couleur { display: grid; gap: 4px; width: 100%; min-width: 0; box-sizing: border-box; }
.presets-couleur__rangee { display: grid; gap: 3px; }
.presets-couleur__label { font-size: 11px; font-weight: 700; color: var(--editorial-muted, var(--muted, #666)); }
.presets-couleur__grille { display: flex; flex-wrap: wrap; gap: 3px; align-items: center; }
.presets-couleur__pastille { width: 20px; height: 20px; border: 1px solid var(--editorial-page-border-color, #ddd); padding: 0; cursor: pointer; background: transparent; }
</style>
