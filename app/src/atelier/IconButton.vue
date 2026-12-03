<script setup lang="ts">
/**
 * Bouton-icône — porté du prototype (0657b2fe) : AppIcon (lucide) avec un nom
 * accessible obligatoire, redoublé d'un `title` visible. L'apparence vit dans
 * `atelierPage.css` (`.atelier-icone`) pour que la poignée de déplacement
 * partage exactement les mêmes dimensions et états, sans les redéclarer.
 */
import type { Component } from 'vue'

import AppIcon from '@/components/AppIcon.vue'

withDefaults(defineProps<{ icon: Component; label: string; size?: number }>(), { size: 16 })
</script>

<template>
  <button type="button" class="atelier-icone" :aria-label="label" :title="label">
    <AppIcon :icone="icon" :taille="size" aria-hidden="true" />
  </button>
</template>
