<script setup lang="ts">
/**
 * Une source lecteur : l'attribution devient un lien vers son URL publique
 * quand le descripteur en déclare une ; sinon le formateur partagé rend la
 * ligne (attribution puis millésime, jamais `source_id`). Partagé par
 * l'Atelier et la carte (#1514, #1506).
 */
import { computed } from 'vue'

import type { CohortSource } from '@/atelier/types'
import { sourceTexte, sourceTexteSuite } from '@/cahier/figure/sources'

const props = defineProps<{ source: CohortSource }>()

const nom = computed(() => props.source.name.trim())
const href = computed(() => props.source.url?.trim() ?? '')
const lien = computed(() => (href.value && nom.value ? href.value : null))
const suite = computed(() => sourceTexteSuite(props.source))
</script>

<template>
  <template v-if="lien">
    <a :href="lien" target="_blank" rel="noopener noreferrer">{{ nom }}</a>{{ suite }}
  </template>
  <template v-else>{{ sourceTexte(source) }}</template>
</template>
