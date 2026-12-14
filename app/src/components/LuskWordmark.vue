<script setup lang="ts">
import { MARQUE_LUSK_MOT, dimensionsMotEm } from './luskBrandMark'

/**
 * LuskWordmark — leaf drawing of the outlined `lusk` wordmark (#1455). Reads
 * the artwork and provenance from `luskBrandMark.ts` only; the path fills
 * `currentColor`, so hosts colour it by inherited colour. Its path also carries
 * the owner's optical weight calibration (a centred `currentColor` stroke in
 * font units, #1455 round 3), which reproduces the approved live-text weight.
 * Its box is sized in em from the source font's units-per-em, so it scales
 * with inherited font-size anywhere.
 *
 * By default the SVG carries the accessible name `lusk` (`role="img"` +
 * `aria-label`). A host that already labels the mark (the header link, the
 * hero's `role="img"` wrapper) passes `decoratif`, which hides the drawing
 * from assistive technology.
 */
const props = defineProps<{
  decoratif?: boolean
}>()

const { largeurEm, hauteurEm } = dimensionsMotEm()
const styleMot = {
  width: `${largeurEm}em`,
  height: `${hauteurEm}em`,
}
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
    <path
      :d="MARQUE_LUSK_MOT.chemin"
      :fill="MARQUE_LUSK_MOT.remplissage"
      :stroke="MARQUE_LUSK_MOT.trait.couleur"
      :stroke-width="MARQUE_LUSK_MOT.trait.largeurUnites"
      :stroke-linejoin="MARQUE_LUSK_MOT.trait.jointure"
    />
  </svg>
</template>
