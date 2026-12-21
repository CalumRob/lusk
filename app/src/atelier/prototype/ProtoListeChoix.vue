<script setup lang="ts">
/**
 * PROTOTYPE — liste de réglages dans le style du dialogue Données
 * (choix-donnees__groupe / __theme / __item / __bascule).
 */
import { Check, Plus } from 'lucide-vue-next'

import type { ProtoGroupe, ProtoRow } from './protoReglages'

const props = defineProps<{
  groupes: readonly ProtoGroupe[]
  selectedId: string
  /** Affiche les intitulés de groupe (choix-donnees__theme). */
  titres?: boolean
}>()

const emit = defineEmits<{
  select: [id: string]
  basculer: [id: string]
}>()

function libelleBascule(row: ProtoRow): string {
  const toggle = row.toggle
  if (!toggle) return row.label
  if (toggle.kind === 'nue') {
    return toggle.checked ? 'Rétablir les textes de la figure' : 'Masquer tous les textes de la figure'
  }
  return toggle.checked ? `Masquer : ${row.label}` : `Afficher : ${row.label}`
}
</script>

<template>
  <div class="choix-donnees__liste pp-dc__liste">
    <div v-for="groupe in props.groupes" :key="groupe.id" class="choix-donnees__groupe" :data-dimension="groupe.id">
      <p v-if="props.titres !== false" class="choix-donnees__theme">{{ groupe.label }}</p>
      <ul class="choix-donnees__items">
        <li v-for="row in groupe.rows" :key="row.id" class="choix-donnees__ligne">
          <button
            type="button"
            class="choix-donnees__item"
            :aria-pressed="row.id === props.selectedId"
            :data-reglage="row.id"
            @click="emit('select', row.id)"
          >
            <span class="choix-donnees__item-label">
              {{ row.label }}
              <span v-if="row.tag" class="pp-mark-tag">{{ row.tag }}</span>
            </span>
            <span class="choix-donnees__item-detail">{{ row.summary }}</span>
          </button>
          <button
            v-if="row.toggle"
            type="button"
            class="choix-donnees__bascule"
            :aria-pressed="row.toggle.checked"
            :aria-label="libelleBascule(row)"
            :title="libelleBascule(row)"
            @click.stop="emit('basculer', row.id)"
          >
            <Check v-if="row.toggle.checked" :size="14" aria-hidden="true" />
            <Plus v-else :size="14" aria-hidden="true" />
          </button>
        </li>
      </ul>
    </div>
  </div>
</template>
