<script setup lang="ts">
const props = defineProps<{
  checked: boolean
  label: string
}>()
const emit = defineEmits<{ toggle: [] }>()
</script>

<template>
  <button
    type="button"
    class="pp-switch"
    role="switch"
    :aria-checked="props.checked"
    :aria-label="props.label"
    @click="emit('toggle')"
  >
    <span class="pp-switch__thumb" aria-hidden="true"></span>
  </button>
</template>
