<script setup lang="ts">
import { computed } from 'vue'

import LuskErmine from './LuskErmine.vue'
import LuskWordmark from './LuskWordmark.vue'
import {
  MARQUE_LUSK_LOCKUP,
  decalageHautMotEm,
  decalageMotVerticalEm,
  margeBasMotVerticalEm,
} from './luskBrandMark'

/**
 * LuskBrand — the locked brand lockup (mock/brand/final.html, état
 * verrouillé): the ermine in course + "lusk" wordmark, ink only. A thin
 * composer over the two leaf drawings (`LuskErmine.vue`, `LuskWordmark.vue`),
 * which read the SVG artwork truth through `luskBrandMark.ts` — the single
 * runtime owner shared by this lockup, the fiche watermark and the document
 * painter (#1455).
 *
 * The wordmark leaf is decorative here: every composed host supplies the
 * accessible name (the header link's `aria-label`, the hero's labelled
 * `role="img"` block), so the drawing is never announced twice. The standalone
 * `LuskWordmark.vue` leaf keeps its own `role="img"` + `aria-label="lusk"`.
 *
 * `verticale` (mock/brand/iterations/v8.html - the hero lock-up): the ermine
 * stacks ABOVE the word, the mark reads as a column (hero right column), not
 * the horizontal header lock-up.
 *
 * The ermine box is em-relative to the word and comes from the shared lockup
 * owner: the PDF painter consumes the same `ermineEm`/`ermineVerticaleEm` and
 * the same baseline geometry (`sommetErmineEm`), so the lockup cannot drift
 * between the screen and the document (#1024).
 *
 * Hosts scale through inherited font-size/em and colour through `currentColor`
 * (`color` on the host cascades into the wordmark). Host tuning is expressed
 * through the public custom properties on this composer root:
 *
 *  - `--lusk-marque-ecart` — lockup gap (default: the owner's `--space-2`).
 *  - `--lusk-marque-ermine-em` — ermine box side in em (default: `ermineEm`
 *    horizontally, `ermineVerticaleEm` vertically).
 *  - `--lusk-marque-ermine-marge-bas` — bottom margin of the ermine box
 *    (default `0`; the hero's negative tuck).
 *  - `--lusk-marque-ligne-mot` — line-height of the old live-text word line
 *    box in the vertical lockup, unitless (default `1`; hero `0.9`). The
 *    composer derives the tight-ink wordmark's vertical offset and bottom
 *    margin from it with the owner's baseline/ascender facts, reproducing the
 *    pre-#1455 ink placement and vertical footprint.
 *
 * Hosts never reach into composer internals with `:deep()`.
 */
const props = defineProps<{
  verticale?: boolean
}>()

const formatEm = (valeur: number) => `${Number(valeur.toFixed(6))}em`

const styleMarque = computed(() => {
  const em = props.verticale
    ? MARQUE_LUSK_LOCKUP.ermineVerticaleEm
    : MARQUE_LUSK_LOCKUP.ermineEm
  return {
    '--lusk-marque-ecart-defaut': `var(${MARQUE_LUSK_LOCKUP.ecartToken})`,
    '--lusk-marque-ermine-em-defaut': `${em}em`,
    '--lusk-marque-mot-decalage-haut': formatEm(decalageHautMotEm()),
    /* Base terms of the linear line-box model: offset(L) = base + L * 0.5em,
       bottomMargin(L) = base + L * 0.5em (see `decalageMotVerticalEm` /
       `margeBasMotVerticalEm`). The host sets `--lusk-marque-ligne-mot`. */
    '--lusk-marque-mot-calage-vertical-base': formatEm(decalageMotVerticalEm(0)),
    '--lusk-marque-mot-marge-bas-base': formatEm(margeBasMotVerticalEm(0)),
  }
})
</script>

<template>
  <span
    class="lusk-marque"
    :class="{ 'lusk-marque--verticale': verticale }"
    :style="styleMarque"
  >
    <LuskErmine class="lusk-marque__ermine" />
    <LuskWordmark class="lusk-marque__mot" decoratif />
  </span>
</template>

<style scoped>
.lusk-marque {
  display: inline-flex;
  align-items: flex-start;
  /* Shared owner injection: `var(--space-2)` named by `MARQUE_LUSK_LOCKUP`;
     a host may override the gap through `--lusk-marque-ecart`. */
  gap: var(--lusk-marque-ecart, var(--lusk-marque-ecart-defaut));
  font-size: 1.375rem;
  line-height: 1;
  color: var(--text-primary);
  transition: color 150ms ease-out;
}

.lusk-marque--verticale {
  flex-direction: column;
  align-items: center;
  gap: var(--lusk-marque-ecart, var(--lusk-marque-ecart-defaut));
}

.lusk-marque__ermine {
  /* The em-relative box is the shared lockup owner's (`MARQUE_LUSK_LOCKUP`),
     injected as `--lusk-marque-ermine-em-defaut`: l'hermine suit la taille du
     wordmark, jamais une taille fixe — la marque garde ses proportions à toute
     taille de texte. A host may override it through `--lusk-marque-ermine-em`. */
  width: var(--lusk-marque-ermine-em, var(--lusk-marque-ermine-em-defaut));
  height: var(--lusk-marque-ermine-em, var(--lusk-marque-ermine-em-defaut));
  flex-shrink: 0;
  margin-bottom: var(--lusk-marque-ermine-marge-bas, 0);
}

/* The outlined wordmark's viewBox is tight ink: its box top is the ascender
   ink. In the horizontal lockup this offset preserves the measured ink gap
   (`ecartEncreMotErmineEm`) below the ermine box top. */
.lusk-marque:not(.lusk-marque--verticale) .lusk-marque__mot {
  margin-top: var(--lusk-marque-mot-decalage-haut);
}

/* Vertical lockup: reproduce the pre-#1455 live-text line box. The tight-ink
   SVG top sits where the old glyph ascender ink sat (which overflowed above
   the old line box for a line-height below 1), and its outer flex box spans
   the old line box height `--lusk-marque-ligne-mot` so the hero footprint is
   unchanged. */
.lusk-marque--verticale .lusk-marque__mot {
  margin-top: calc(
    var(--lusk-marque-mot-calage-vertical-base) +
    var(--lusk-marque-ligne-mot, 1) * 0.5em
  );
  margin-bottom: calc(
    var(--lusk-marque-mot-marge-bas-base) +
    var(--lusk-marque-ligne-mot, 1) * 0.5em
  );
}

.lusk-marque__mot {
  flex-shrink: 0;
}
</style>
