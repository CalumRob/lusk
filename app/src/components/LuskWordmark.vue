<script setup lang="ts">
import { computed } from 'vue'

import { MARQUE_LUSK_MOT } from './luskBrandMark'

/**
 * LuskWordmark — leaf drawing of the outlined `lusk` wordmark (#1455). Reads
 * the artwork and provenance from `luskBrandMark.ts` only; the path fills
 * `currentColor`, so hosts colour it by inherited colour. Its box is sized in
 * em from the source font's units-per-em, so it scales with inherited
 * font-size anywhere.
 *
 * By default the SVG carries the accessible name `lusk` (`role="img"` +
 * `aria-label`). A host that already labels the mark (the landing hero's
 * `aria-label`) passes `decoratif`, which hides the drawing from assistive
 * technology.
 */
const props = defineProps<{
  decoratif?: boolean
}>()

const styleMot = computed(() => {
  const [, , largeur, hauteur] = MARQUE_LUSK_MOT.viewBox.split(/\s+/).map(Number)
  const upem = MARQUE_LUSK_MOT.provenance.unitesParEm
  return {
    width: `${largeur! / upem}em`,
    height: `${hauteur! / upem}em`,
  }
})
</script>

<template>
  <svg
    :viewBox="MARQUE_LUSK_MOT.viewBox"
    :role="props.decoratif ? undefined : 'img'"
    :aria-label="props.decoratif ? undefined : 'lusk'"
    :aria-hidden="props.decoratif ? 'true' : undefined"
    focusable="false"
    :style="styleMot"
  >
    <path :d="MARQUE_LUSK_MOT.chemin" :fill="MARQUE_LUSK_MOT.remplissage" />
  </svg>
</template>
