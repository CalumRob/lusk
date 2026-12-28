<script setup lang="ts">
import { FIGURE_FILTRE_MESUREE_SUR_LABEL, FIGURE_FILTRE_NIVEAU_PLURIEL_ARTICULE } from '@/cahier/content'
import type { FigureLevel } from '../figure/types'

const props = withDefaults(defineProps<{
  niveau: FigureLevel
  niveauxOptions: readonly FigureLevel[]
  label?: string
  libellesNiveaux?: Partial<Record<FigureLevel, string>>
  idSelect?: string
  disposition?: 'inline' | 'bloc'
}>(), { label: FIGURE_FILTRE_MESUREE_SUR_LABEL, libellesNiveaux: undefined, idSelect: undefined, disposition: 'inline' })

const emit = defineEmits<{ change: [niveau: FigureLevel] }>()

function onChange(event: Event): void {
  const target = event.target
  if (!(target instanceof HTMLSelectElement)) return
  const value = props.niveauxOptions.find((n) => n === target.value)
  if (value) emit('change', value)
}
</script>

<template>
  <label class="filtre-editeur__champ" :class="disposition === 'inline' ? 'filtre-editeur__champ--inline' : 'filtre-editeur__champ--bloc'" :for="idSelect">
    <span>{{ label }}</span>
    <select
      :id="idSelect"
      class="filtre-editeur__input" data-filtre-niveau :value="niveau"
      @change="onChange"
    >
      <option v-for="option in niveauxOptions" :key="option" :value="option">
        {{ libellesNiveaux?.[option] ?? FIGURE_FILTRE_NIVEAU_PLURIEL_ARTICULE[option] }}
      </option>
    </select>
  </label>
</template>

<style scoped>
.filtre-editeur__champ { display: grid; gap: 2px; font: var(--type-figure-label); color: var(--text-secondary); min-width: 0; }
.filtre-editeur__champ.filtre-editeur__champ--inline { display: inline-flex; flex-wrap: wrap; align-items: center; gap: 8px; max-width: 100%; }
.filtre-editeur__champ.filtre-editeur__champ--bloc { display: grid; gap: 2px; }
.filtre-editeur__input { box-sizing: border-box; width: 100%; min-width: 0; max-width: 100%; min-height: 2.2rem; padding: 0.4rem 0.55rem; border: 1px solid color-mix(in srgb, var(--cahier-default) 30%, transparent); background: transparent; color: inherit; font: 400 0.95rem/1.35 var(--font-body); }
</style>
