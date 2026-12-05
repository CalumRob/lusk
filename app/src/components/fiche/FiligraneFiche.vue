<script setup lang="ts">
import { computed, inject, onBeforeUnmount, onMounted, ref } from 'vue'

import {
  MARQUE_LUSK_ERMINE,
  REMPLISSAGES_MARQUE_LUSK,
} from '@/components/luskBrandMark'
import type { RoleRemplissageMarqueLusk } from '@/components/luskBrandMark'
import {
  FILIGRANE_ALEA_KEY,
  bornesLargeurFiligrane,
  couleurFiligrane,
  tirerFiligrane,
} from '@/fiche/filigrane'
import type { TirageFiligrane } from '@/fiche/filigrane'
import type { Theme } from '@/payload/types'

/**
 * FiligraneFiche — the fiche watermark (DESIGN.md §7): the locked ermine
 * drawn behind the tab content, ink kept, accents in the active theme's
 * anchor. Size and position are drawn once per mount — a tab switch remounts
 * (new draw), a re-render never moves it.
 */
const props = defineProps<{ theme: Theme | null; zoneSelector?: string }>()

const alea = inject(FILIGRANE_ALEA_KEY, Math.random)

const racine = ref<HTMLElement | null>(null)
const tirage = ref<TirageFiligrane | null>(null)
let observateur: ResizeObserver | null = null

function resoutZone(parent: HTMLElement): HTMLElement {
  if (props.zoneSelector) {
    // Pick the first visible match (territory can mount before/after content).
    const candidates = Array.from(
      document.querySelectorAll<HTMLElement>(props.zoneSelector),
    )
    const visible = candidates.find((el) => {
      const r = el.getBoundingClientRect()
      return r.width > 0 && r.height > 0
    })
    if (visible) return visible
  }
  return parent
}

function dessiner(parent: HTMLElement): boolean {
  const zoneElement = resoutZone(parent)
  const zone = zoneElement.getBoundingClientRect()
  const parentRect = parent.getBoundingClientRect()
  if (zone.width <= 0 || zone.height <= 0) return false
  // Draw within the first screen of the zone so the watermark is visible on
  // load even when the page grows tall after content mounts.
  const hauteurZone = Math.min(zone.height, window.innerHeight)
  const t = tirerFiligrane(
    { largeur: zone.width, hauteur: hauteurZone },
    alea,
    bornesLargeurFiligrane(window.innerWidth),
  )
  // Position relative to the parent (positioning context).
  let left = t.x + (zone.left - parentRect.left)
  let top = t.y + (zone.top - parentRect.top)

  // Prefer a side gutter on wide layouts so the mark sits in the free area
  // around centered content (not behind the sheet/header cards).
  const wmW = t.largeur
  const wmH = wmW * (1094 / 2010)
  if (zone.width > 1100) {
    const gutterLeft = (zone.left - parentRect.left) + 24
    const gutterRight = (zone.left - parentRect.left) + zone.width - wmW - 24
    // Keep deterministic "random" choice but bias to gutter.
    left = (t.x > zone.width / 2) ? gutterRight : gutterLeft
    // keep vertical within first screen and below sticky headers
    const minTop = (zone.top - parentRect.top) + 180
    const maxTop = (zone.top - parentRect.top) + Math.max(0, hauteurZone - wmH - 24)
    top = Math.min(Math.max(minTop, top), Math.max(minTop, maxTop))
  }

  // Keep clear of the central editorial sheet when the zone is wide (Atelier).
  const sheet = zoneElement.querySelector<HTMLElement>('.editorial-sheet, .cahier-page')
  if (sheet && zone.width > 900) {
    const sr = sheet.getBoundingClientRect()
    const centerX = left + wmW / 2
    const centerY = top + wmH / 2
    const inSheet = centerX >= sr.left - parentRect.left && centerX <= sr.right - parentRect.left
      && centerY >= sr.top - parentRect.top && centerY <= sr.bottom - parentRect.top
    if (inSheet) {
      const leftMargin = sr.left - parentRect.left - wmW - 16
      const rightMargin = sr.right - parentRect.left + 16
      if (leftMargin >= (zone.left - parentRect.left) + 8) left = leftMargin
      else left = Math.min(rightMargin, (zone.left - parentRect.left) + zone.width - wmW - 8)
    }
  }

  // Avoid sticky headers at top of main on non-gutter layouts.
  if (zone.width <= 1100) {
    const minTop = (zone.top - parentRect.top) + 140
    const maxTop = (zone.top - parentRect.top) + Math.max(0, hauteurZone - wmH - 16)
    top = Math.min(Math.max(minTop, top), Math.max(minTop, maxTop))
  }

  tirage.value = { ...t, x: left, y: top }
  return true
}

onMounted(() => {
  const parent = racine.value?.parentElement
  if (!parent || dessiner(parent)) return
  observateur = new ResizeObserver(() => {
    if (tirage.value) return
    if (!dessiner(parent)) return
    observateur?.disconnect()
    observateur = null
  })
  observateur.observe(parent)
})

onBeforeUnmount(() => observateur?.disconnect())

const styleFiligrane = computed<Record<string, string>>(() => ({
  opacity: 'var(--filigrane-opacity)',
  '--filigrane-accent': couleurFiligrane(props.theme),
  ...(tirage.value
    ? {
        left: `${tirage.value.x}px`,
        top: `${tirage.value.y}px`,
        width: `${tirage.value.largeur}px`,
      }
    : {}),
}))

/** Ink stays the locked mark ink; the accent takes this surface's theme anchor. */
function remplissageFiligrane(role: RoleRemplissageMarqueLusk): string {
  return role === 'accent' ? 'var(--filigrane-accent)' : REMPLISSAGES_MARQUE_LUSK.ink
}
</script>

<template>
  <span
    ref="racine"
    class="filigrane-fiche"
    aria-hidden="true"
    :style="styleFiligrane"
  >
    <!-- The locked ermine geometry (luskBrandMark) with this surface's accent. -->
    <svg v-if="tirage" :viewBox="MARQUE_LUSK_ERMINE.viewBox" focusable="false">
      <path v-for="chemin in MARQUE_LUSK_ERMINE.chemins" :key="chemin.d" :d="chemin.d" :fill="remplissageFiligrane(chemin.role)" />
    </svg>
  </span>
</template>

<style scoped>
.filigrane-fiche {
  position: absolute;
  z-index: -1;
  pointer-events: none;
  user-select: none;
}

.filigrane-fiche svg {
  display: block;
  width: 100%;
  height: auto;
}
</style>
