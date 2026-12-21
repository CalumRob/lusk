<script setup lang="ts">
/**
 * PROTOTYPE — en-tête du dialogue Données : ligne « Type » (ici la marque,
 * fixe) + la vraie bande OngletsDonnees pour les dimensions.
 */
import { computed } from 'vue'

import OngletsDonnees from '@/cahier/figure/OngletsDonnees.vue'
import { PROTO_MARKS, type ProtoMark } from './presentationProtoState'

const props = defineProps<{
  mark: ProtoMark
  onglets: ReadonlyArray<{ id: string; label: string; choix: string; actif: boolean }>
}>()

const emit = defineEmits<{ select: [id: string] }>()

const markLabel = computed(
  () => PROTO_MARKS.find((item) => item.id === props.mark)?.label ?? '')
</script>

<template>
  <header class="choix-donnees__entete pp-dc__entete">
    <div class="choix-donnees__type">
      <span class="choix-donnees__label">Type</span>
      <div class="choix-donnees__types">
        <span class="choix-donnees__type-btn choix-donnees__type-btn--fixe">{{ markLabel }}</span>
      </div>
    </div>
    <OngletsDonnees
      :onglets="props.onglets"
      aria-label="Présentation de la figure"
      @select="(id: string) => emit('select', id)"
    />
  </header>
</template>
