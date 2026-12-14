<script setup lang="ts">
import { MARQUE_LUSK_ERMINE, REMPLISSAGES_MARQUE_LUSK } from './luskBrandMark'
import type { RoleRemplissageMarqueLusk } from './luskBrandMark'

/**
 * LuskErmine — leaf drawing of the locked ermine (#1455). Reads the artwork
 * from `luskBrandMark.ts` only; hosts size it through em/width and the
 * composer places it. The accent roles may be overridden by a host surface
 * (the fiche watermark passes its theme accent token); ink stays the locked
 * ink from the SVG artwork truth.
 */
const props = defineProps<{
  /** Accent fill override (e.g. `var(--filigrane-accent)`). */
  accent?: string
}>()

function remplissage(role: RoleRemplissageMarqueLusk): string {
  if (role === 'accent' && props.accent) return props.accent
  return REMPLISSAGES_MARQUE_LUSK[role]
}
</script>

<template>
  <svg
    :viewBox="MARQUE_LUSK_ERMINE.viewBox"
    aria-hidden="true"
    focusable="false"
  >
    <path
      v-for="chemin in MARQUE_LUSK_ERMINE.chemins"
      :key="chemin.d"
      :d="chemin.d"
      :fill="remplissage(chemin.role)"
    />
  </svg>
</template>
