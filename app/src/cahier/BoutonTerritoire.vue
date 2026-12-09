<script setup lang="ts">
/**
 * Le nom du territoire du Cahier comme contr��le, dans l'en-tǦte de Page
 * partagǸ (#1274). MǦme dǸclencheur visuel que « Comparaison » : une seule
 * apparence pour les deux contr��les (comparaisonTrigger.css).
 */
import { ChevronDown } from 'lucide-vue-next'

import AppIcon from '@/components/AppIcon.vue'
import '@/components/fiche/comparaisonTrigger.css'

defineProps<{
  /** Le nom servi ; absent, le Cahier est ouvert. */
  nom: string | null
  /** Le libellǸ quand aucun territoire n'est choisi. */
  libelleVide: string
  labelAccessible: string
}>()

defineEmits<{ ouvrir: [] }>()
</script>

<template>
  <div class="bouton-territoire">
    <button type="button" class="bouton-comparaison__declencheur" :aria-label="labelAccessible" @click="$emit('ouvrir')">
      <span class="bouton-comparaison__type">{{ nom ?? libelleVide }}</span>
      <AppIcon :icone="ChevronDown" :taille="12" class="bouton-comparaison__fleche" aria-hidden="true" />
    </button>
  </div>
</template>

<style scoped>
.bouton-territoire { display: flex; align-items: center; flex: none; min-width: 0; }
.bouton-territoire .bouton-comparaison__declencheur { max-width: 100%; }
</style>
