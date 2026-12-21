<script setup lang="ts">
import type { ProtoState } from './presentationProtoState'

const props = defineProps<{ state: ProtoState }>()

const DENSITES = [
  { value: 'compact', label: 'Compact' },
  { value: 'normal', label: 'Normal' },
  { value: 'aere', label: 'Aéré' },
] as const
</script>

<template>
  <div class="pp-field">
    <span class="pp-label">Densité</span>
    <div class="pp-seg" role="group" aria-label="Densité">
      <button
        v-for="item in DENSITES"
        :key="item.value"
        type="button"
        class="pp-seg__btn"
        :aria-pressed="props.state.density === item.value"
        @click="props.state.density = item.value"
      >{{ item.label }}</button>
    </div>
  </div>
</template>
