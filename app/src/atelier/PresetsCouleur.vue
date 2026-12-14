<script setup lang="ts">
/**
 * La grille de couleurs unique (#1458) : UNE table plate et sans texte,
 * partagée par les deux flux de couleur de la boîte à outils — couleur de
 * catégorie et arrêt d'échelle numérique. Contenu = union dédupliquée par
 * hex (insensible à la casse) de tous les atomes (`FAMILLES_ATOMES`, dans
 * l'ordre des familles), puis des ensembles catégoriels, puis des arrêts
 * des préréglages d'échelle ; une couleur présente dans plusieurs sources
 * n'apparaît qu'une fois. Infobulle et nom accessible = le `ariaLabel` de
 * l'atome (nom + hex) quand la couleur est un atome, le hex seul sinon.
 * Le parent décide quoi faire du hex choisi ; `selection` souligne la
 * couleur courante de l'hôte.
 */
import { computed } from 'vue'

import { PRESETS_ECHELLES } from '@/cahier/figure/echellesCouleur'
import { ATOMES, ENSEMBLES_CATEGORIELS } from '@/couleurs/atomes'

const props = withDefaults(defineProps<{
  /** La couleur actuellement choisie par l'hôte (contour sur sa pastille), ou rien. */
  selection?: string | null
}>(), { selection: null })

const emit = defineEmits<{ choisir: [hex: string] }>()

interface PastilleCouleur {
  hex: string
  /** Infobulle = nom accessible : `ariaLabel` de l'atome, ou le hex seul hors atome. */
  libelle: string
  /** L'id de l'atome quand la couleur en est un, sinon rien. */
  atomeId?: string
}

/** L'union dédupliquée des trois sources, atomes d'abord (ordre des familles). */
const couleurs = computed<PastilleCouleur[]>(() => {
  const vus = new Map<string, PastilleCouleur>()
  const ajoute = (hex: string, libelle: string, atomeId?: string) => {
    const cle = hex.toLowerCase()
    if (vus.has(cle)) return
    vus.set(cle, { hex, libelle, ...(atomeId ? { atomeId } : {}) })
  }
  for (const atome of ATOMES) ajoute(atome.value, atome.ariaLabel, atome.id)
  for (const ensemble of ENSEMBLES_CATEGORIELS) for (const hex of ensemble.colors) ajoute(hex, hex)
  for (const preset of PRESETS_ECHELLES) for (const hex of preset.colors) ajoute(hex, hex)
  return [...vus.values()]
})

function estSelectionnee(hex: string): boolean {
  return props.selection?.toLowerCase() === hex.toLowerCase()
}
</script>

<template>
  <div class="presets-couleur" role="group" aria-label="Presets">
    <button
      v-for="pastille in couleurs"
      :key="pastille.hex.toLowerCase()"
      type="button"
      class="presets-couleur__pastille"
      :data-preset-color="pastille.hex"
      :data-atome="pastille.atomeId"
      :style="{ background: pastille.hex, outline: estSelectionnee(pastille.hex) ? '2px solid var(--accent-primary, #b3261e)' : 'none' }"
      :title="pastille.libelle"
      :aria-label="pastille.libelle"
      @mousedown.prevent
      @click="emit('choisir', pastille.hex)"
    />
  </div>
</template>

<style scoped>
/* 12 colonnes fluides (#1452 revue, grille unique #1458) : les pistes
   rétrécissent sous la largeur du panneau (jamais d'overflow horizontal,
   même à 280 px) ; à largeur de bureau la pastille reste à 20 px. */
.presets-couleur { display: grid; grid-template-columns: repeat(12, minmax(0, 1fr)); gap: 3px; width: 100%; min-width: 0; box-sizing: border-box; }
.presets-couleur__pastille { width: min(20px, 100%); aspect-ratio: 1; border: 1px solid var(--editorial-page-border-color, #ddd); padding: 0; cursor: pointer; background: transparent; }
</style>
