<script setup lang="ts">
/**
 * Éditeur du kind « niveau » (#1633), facette dev-only enregistrée dans
 * `editeurs/registre.ts`. Même mécanisme que les autres kinds à éditeur custom.
 */
import { TYPES_TERRITOIRE, type TerritoireType } from '@/payload/types'

import { NIVEAU_SINGULIER_LABELS } from '../../content'
import type { ConditionNiveau } from '../types'

const props = defineProps<{
  condition: ConditionNiveau
}>()

const emit = defineEmits<{
  'update:condition': [condition: ConditionNiveau]
}>()

function basculer(niveau: TerritoireType): void {
  const suivants = props.condition.niveaux.includes(niveau)
    ? props.condition.niveaux.filter((n) => n !== niveau)
    : [...props.condition.niveaux, ...(TYPES_TERRITOIRE.includes(niveau) ? [niveau] : [])]
  const ordonnes = TYPES_TERRITOIRE.flatMap((n) => (suivants.includes(n) ? [n] : []))
  emit('update:condition', { kind: 'niveau', niveaux: ordonnes })
}
</script>

<template>
  <div class="regle-panneau__cases" role="group">
    <label
      v-for="niveau in TYPES_TERRITOIRE"
      :key="niveau"
      class="regle-panneau__case"
    >
      <input
        type="checkbox"
        :checked="condition.niveaux.includes(niveau)"
        @change="basculer(niveau)"
      />
      {{ NIVEAU_SINGULIER_LABELS[niveau] }}
    </label>
  </div>
</template>

<style scoped>
.regle-panneau__cases { display: flex; flex-wrap: wrap; gap: 6px 14px; }
.regle-panneau__case { display: inline-flex; align-items: center; gap: 6px; font-size: 13px; }
</style>
