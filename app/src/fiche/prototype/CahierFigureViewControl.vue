<script setup lang="ts" generic="View extends string">
import CahierActionButton from './CahierActionButton.vue'

defineProps<{
  label: string
  controls: string
  options: readonly { value: View; label: string; disabled?: boolean }[]
}>()
const view = defineModel<View>({ required: true })
</script>

<template>
  <div class="cahier-figure-view-control" role="group" :aria-label="label">
    <CahierActionButton v-for="option in options" :key="option.value" :value="option.value"
      :aria-controls="controls" :aria-pressed="view === option.value" :disabled="option.disabled"
      @click="view = option.value">{{ option.label }}</CahierActionButton>
  </div>
</template>

<style scoped>
.cahier-figure-view-control { display: flex; flex-wrap: wrap; justify-content: center; gap: var(--space-2); }
</style>
