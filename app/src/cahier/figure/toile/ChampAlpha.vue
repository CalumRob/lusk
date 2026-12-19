<script setup lang="ts">
/**
 * Le champ alpha (%) partagé des toiles et des lignes Territoire(s) (#1581) :
 * 0–100, 100 = pleine couleur (écrit absent côté spec). Une valeur `null`
 * signifie « plusieurs valeurs » : la saisie est vide, jamais une valeur pleine
 * inventée.
 */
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

<style scoped>
.toile-alpha { display: inline-flex; align-items: center; gap: 4px; font: var(--type-figure-legend); color: var(--text-secondary); }
.toile-alpha input { width: 4rem; min-height: 1.8rem; padding: 0 0.3rem; border: 1px solid color-mix(in srgb, var(--cahier-default) 25%, transparent); background: transparent; color: inherit; font: 400 0.8rem/1.2 var(--font-body); }
</style>
