<script setup lang="ts">
/**
 * Panneau ancré de la boîte à outils (#1391 retour propriétaire) : un seul
 * mécanisme pour tous les panneaux de l'EditorToolbar. Le panneau est
 * téléporté au `<body>` (contexte d'empilement racine, jeton `--z-popover`
 * sous les dialogues natifs) et se pose en surimpression fixe, à droite de
 * son déclencheur, entièrement dans le viewport — bascule à gauche ou
 * au-dessus quand la droite ne suffit pas (barre téléphone pleine largeur,
 * panneau de classes imbriqué), jamais rogné par le défilement du slot ni
 * peint sous le contenu de la page.
 *
 * Choix de comportement (#1452 revue) : le panneau ne se referme JAMAIS sur
 * défilement — un défilement extérieur (slot ou page) le REPLACE sur son
 * déclencheur, borné au viewport, au plus une fois par frame (rAF) pour ne
 * pas marteler le layout ; le redimensionnement le replace aussi. Le
 * défilement interne du panneau lui-même (panneau haut) ne le touche pas.
 * Seuls Échap, un clic extérieur et les actions du panneau le referment :
 * la table complète doit rester atteignable quelle que soit la place de
 * l'ancre dans la page.
 */
import { nextTick, onBeforeUnmount, ref, watch } from 'vue'

import { positionPanneau } from './panneauAncrePosition'

const props = withDefaults(defineProps<{
  ouvert: boolean
  /** L'élément déclencheur capturé à l'ouverture (bouton portant `data-popover`). */
  ancre: HTMLElement | null
  /** Panneau large (sélecteur Dégradé/Palette) : largeur fixe bornée au viewport. */
  large?: boolean
  /** Panneau compact (#1452 revue) : padding resserré pour les tables denses (couleur de catégorie). */
  compact?: boolean
}>(), { large: false, compact: false })

const emit = defineEmits<{ fermer: [] }>()

const el = ref<HTMLElement | null>(null)
const stylePos = ref<Record<string, string>>({ visibility: 'hidden' })

/** Évite d'émettre `fermer` en rafale tant que le parent n'a pas refermé (#1452 revue). */
let dejaFerme = false

function placer(): void {
  const panneau = el.value
  if (!panneau) return
  // Déclencheur capturé mais détaché du document : le panneau n'a plus d'ancre,
  // il se referme au lieu de sauter en haut à gauche et d'y traîner (#1452 revue).
  if (props.ancre && !props.ancre.isConnected) {
    if (!dejaFerme) {
      dejaFerme = true
      emit('fermer')
    }
    return
  }
  // Sans déclencheur capturé (montage détaché en test), le panneau se borne au viewport.
  const ancre = props.ancre?.isConnected ? props.ancre : null
  const r = ancre
    ? ancre.getBoundingClientRect()
    : { left: 0, right: 0, top: 0, bottom: 0 }
  const { left, top } = positionPanneau(
    { left: r.left, right: r.right, top: r.top, bottom: r.bottom },
    panneau.offsetWidth,
    panneau.offsetHeight,
    window.innerWidth,
    window.innerHeight,
  )
  stylePos.value = { left: `${left}px`, top: `${top}px`, visibility: 'visible' }
}

/** Repositionnement différé à la frame suivante, fusionné : une rafale de scrolls = un seul placer(). */
let rafEnAttente: number | null = null
function surDefilement(ev: Event): void {
  // Le défilement interne du panneau ne le touche pas ; tout autre défilement le replace (jamais de fermeture).
  if (el.value && ev.target instanceof Node && el.value.contains(ev.target)) return
  if (rafEnAttente !== null) return
  rafEnAttente = requestAnimationFrame(() => {
    rafEnAttente = null
    placer()
  })
}
function surRedimensionnement(): void { placer() }

function brancher(): void {
  window.addEventListener('resize', surRedimensionnement)
  window.addEventListener('scroll', surDefilement, true)
}
function debrancher(): void {
  window.removeEventListener('resize', surRedimensionnement)
  window.removeEventListener('scroll', surDefilement, true)
  if (rafEnAttente !== null) {
    cancelAnimationFrame(rafEnAttente)
    rafEnAttente = null
  }
}

watch(() => props.ouvert, async (estOuvert) => {
  if (!estOuvert) { debrancher(); return }
  dejaFerme = false
  stylePos.value = { visibility: 'hidden' }
  await nextTick()
  placer()
  brancher()
  // Le focus entre dans le panneau (Échap y reste pris en charge, voir plus bas).
  el.value?.focus({ preventScroll: true })
}, { immediate: true })

onBeforeUnmount(debrancher)

function surEchap(): void {
  emit('fermer')
  props.ancre?.focus({ preventScroll: true })
}
</script>

<template>
  <Teleport to="body">
    <div
      v-if="ouvert"
      ref="el"
      class="panneau-ancre"
      :class="{ 'panneau-ancre--large': large, 'panneau-ancre--compact': compact }"
      :style="stylePos"
      tabindex="-1"
      @keydown.escape.stop="surEchap"
    >
      <slot />
    </div>
  </Teleport>
</template>

<style scoped>
.panneau-ancre {
  position: fixed;
  /* Jeton toujours chargé (main.ts importe tokens.css) : pas de repli littéral. */
  z-index: var(--z-popover);
  width: max-content;
  max-width: calc(100vw - 24px);
  max-height: calc(100dvh - 24px);
  overflow-y: auto;
  padding: 10px;
  box-sizing: border-box;
  background: var(--editorial-paper, var(--paper, #fff));
  border: 1px solid var(--editorial-page-border-color, #ddd);
  border-radius: 2px;
  box-shadow: 0 6px 24px rgb(0 0 0 / 18%);
  color: var(--editorial-ink, var(--ink, #1b1b1b));
}
.panneau-ancre--large { width: min(20rem, calc(100vw - 24px)); }
.panneau-ancre--compact { padding: 8px; }
.panneau-ancre:focus { outline: none; }
</style>
