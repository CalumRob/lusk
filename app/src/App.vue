<script setup lang="ts">
import { RouterView, useRoute } from 'vue-router'
import { computed } from 'vue'

import AppFooter from '@/components/AppFooter.vue'
import AppHeader from '@/components/AppHeader.vue'
import FiligraneFiche from '@/components/fiche/FiligraneFiche.vue'

const route = useRoute()

/** Full-bleed tool pages (e.g. /carte — issue #67) own the viewport: no
    footer, so the page never scrolls as a whole. */
const afficherPied = computed(() => route.meta.sansPied !== true)

/** The watermark (DESIGN.md §7) lives once here, behind every page except the
 *  landing page (named once by route meta). Keyed by the full path so it
 *  re-draws on navigation. */
const afficherFiligrane = computed(() => route.meta.filigrane !== false)
const cleFiligrane = computed(() => String(route.path))
const estTerritoire = computed(() => route.name === 'territoire')
/** The canvas background lives on main (the watermark's stacking context) so the
 *  z-index:-1 watermark paints above it but below page content. The territory
 *  page uses the landing page's brand-mint gradient, never a route-theme wash. */
const fondMain = computed(() => {
  if (estTerritoire.value) return 'var(--surface-hero)'
  if (route.name === 'atelier') {
    // The Atelier uses the production fiche tint as its canvas.
    return 'var(--theme-mobilite-wash)'
  }
  return undefined
})
</script>

<template>
  <div class="app-shell">
    <a class="lien-evitement" href="#contenu-principal">Passer au contenu</a>
    <AppHeader />
    <main class="app-main" id="contenu-principal" :style="fondMain ? { background: fondMain } : undefined">
      <FiligraneFiche
        v-if="afficherFiligrane"
        :key="cleFiligrane"
        :zone-selector="estTerritoire ? '.fiche-corps' : undefined"
      />
      <RouterView />
    </main>
    <AppFooter v-if="afficherPied" />
  </div>
</template>

<style scoped>
.app-shell {
  display: flex;
  flex-direction: column;
  min-height: 100vh;
}

.app-main {
  position: relative;
  isolation: isolate;
  flex: 1;
  display: flex;
  flex-direction: column;
  transition: background-color 300ms ease-in-out;
}

.lien-evitement {
  position: absolute;
  top: -100px;
  left: var(--space-4);
  z-index: var(--z-toast);
  padding: var(--space-2) var(--space-4);
  background: var(--surface-primary);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-md);
  color: var(--text-primary);
  font: var(--text-body-sm);
  font-weight: 600;
}

.lien-evitement:focus {
  top: var(--space-4);
}
</style>
