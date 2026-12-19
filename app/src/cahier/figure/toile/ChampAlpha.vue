<script setup lang="ts">
/**
 * Le champ alpha (%) partagé des toiles et des lignes Territoire(s) (#1581) :
 * 0–100, 100 = pleine couleur (écrit absent côté spec). Une valeur `null`
 * signifie « plusieurs valeurs » : la saisie est vide, jamais une valeur pleine
 * inventée.
 */
import './toile.css'
import { FIGURE_TERRITOIRE_ALPHA_LABEL, FIGURE_TERRITOIRE_ALPHA_MIXTE_PLACEHOLDER } from '@/cahier/content'

const props = withDefaults(defineProps<{
  modelValue: number | null
  ariaLabel?: string
  attributs?: Record<string, string>
  placeholderMixte?: boolean
}>(), {
  ariaLabel: FIGURE_TERRITOIRE_ALPHA_LABEL,
  attributs: () => ({}),
  placeholderMixte: true,
})

const emit = defineEmits<{
  'update:modelValue': [valeur: number]
}>()

function surChange(event: Event): void {
  const valeur = Number((event.target as HTMLInputElement).value)
  if (!Number.isFinite(valeur)) return
  emit('update:modelValue', Math.max(0, Math.min(100, Math.round(valeur))))
}
</script>

<template>
  <label class="toile-alpha">
    <span>{{ FIGURE_TERRITOIRE_ALPHA_LABEL }}</span>
    <input
      type="number"
      class="toile-champ toile-champ--court"
      min="0"
      max="100"
      step="1"
      :value="props.modelValue === null ? '' : props.modelValue"
      :placeholder="props.modelValue === null && props.placeholderMixte ? FIGURE_TERRITOIRE_ALPHA_MIXTE_PLACEHOLDER : undefined"
      :aria-label="props.ariaLabel"
      v-bind="props.attributs"
      @change="surChange"
    />
  </label>
</template>
