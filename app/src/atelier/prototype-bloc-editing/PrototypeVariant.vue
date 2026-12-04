<script setup lang="ts">
/**
 * PROTOTYPE — jetable, branche `prototype/atelier-bloc-editing`. Jamais fusionné.
 *
 * Monte la variante demandée par `?variant=` et n'importe le style partagé du
 * prototype qu'une fois. Les trois variantes partagent le même état en mémoire
 * (`pageDemo`), pour comparer les gestes sur le même modèle.
 */
import type { PrototypeVariante } from './variants'
import VariantA from './VariantA.vue'
import VariantB from './VariantB.vue'
import VariantC from './VariantC.vue'
import VariantD from './VariantD.vue'
import VariantE from './VariantE.vue'
import VariantF from './VariantF.vue'
import './prototype.css'

defineProps<{ variant: PrototypeVariante; pageId?: string }>()
</script>

<template>
  <VariantF v-if="variant === 'F'" :page-id="pageId" />
  <VariantE v-else-if="variant === 'E'" />
  <VariantD v-else-if="variant === 'D'" />
  <VariantA v-else-if="variant === 'A'" />
  <VariantB v-else-if="variant === 'B'" />
  <VariantC v-else />
</template>
