<script setup lang="ts">
/**
 * Choix d'UNE variable pour un repère (#1369 r18) : le dialogue de données
 * lui-même, en mode variable — recherche, thèmes et détail d'une seule
 * Cellule, aucun type de figure ni bande d'encodages. Ne touche jamais la
 * Couleur de la figure : seul le repère reçoit la Cellule choisie.
 */
import CahierDialog from '@/fiche/prototype/CahierDialog.vue'
import DataChooser from '@/cahier/figure/DataChooser.vue'
import { FIGURE_REPERE_CHOISIR_VARIABLE_LABEL } from '@/cahier/content'
import type { FigureDiscoveryResource } from '@/cahier/figure/discovery'
import type { FigureCell, FigureLevel } from '@/cahier/figure/types'
import type { Territoire } from '@/payload/types'

const props = withDefaults(defineProps<{
  open: boolean
  discovery: readonly FigureDiscoveryResource[]
  loading: boolean
  error: string | null
  level: FigureLevel
  initiale?: FigureCell | null
  reference?: readonly Territoire[]
  territoire?: Territoire | null
}>(), { initiale: null, reference: () => [], territoire: null })

const emit = defineEmits<{
  choisir: [cellule: FigureCell]
  cancel: []
  retry: []
}>()

function onChoisir(cellule: FigureCell): void {
  emit('choisir', cellule)
}
</script>

<template>
  <CahierDialog
    v-if="open"
    class="atelier-dialog-figure"
    :open="open"
    :title="FIGURE_REPERE_CHOISIR_VARIABLE_LABEL"
    labelled-by="atelier-variable-repere-titre"
    @close="emit('cancel')"
  >
    <DataChooser
      :open="open"
      mode="variable"
      :discovery="discovery"
      :loading="loading"
      :error="error"
      :level="level"
      :initiale="initiale"
      :reference="reference"
      :territoire="territoire"
      @retry="emit('retry')"
      @choisir-variable="onChoisir"
      @cancel="emit('cancel')"
    />
  </CahierDialog>
</template>
