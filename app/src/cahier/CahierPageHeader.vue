<script setup lang="ts">
/**
 * L'en-tête de Page collant du Cahier, partagé par la production et l'Atelier
 * (#1274, #1285). Le composant possède les DEUX mises en page du heading de
 * Page : la rangée standard (bloc simple, titre centré) et la rangée indexée
 * (grille de la référence Mobilité), choisie par `indexed`. L'appelant fournit
 * le titre (éditable dans l'Atelier) et, s'il en a, la ligne d'index.
 */
import { SlidersHorizontal } from 'lucide-vue-next'

import BoutonComparaison from '@/components/fiche/BoutonComparaison.vue'
import type { ControleComparaison } from '@/fiche/comparisonContext'

withDefaults(defineProps<{
  /** Numéro de Page affiché à gauche du titre ; null ne rend rien. */
  index?: number | null
  totalPages?: number | null
  /** Identité portée par le titre (h2) quand il n'est pas dans le slot. */
  titre?: string
  titleId?: string | null
  /** Thème de la fiche : production seulement, l'Atelier n'en a pas. */
  themeLabel?: string | null
  /** Territoire du Cahier ; null quand le Cahier est ouvert. */
  territoryName?: string | null
  /** Le contrôle de comparaison partagé, exactement celui de la fiche. */
  comparison?: ControleComparaison | null
  /**
   * Faux masque le contrôle de comparaison même quand `comparison` est fourni :
   * l'Atelier n'a plus de groupe de comparaison de Page (#1465) ; la production
   * (défaut vrai) garde son en-tête inchangé.
   */
  showComparison?: boolean
  /** La fiche affiche le constructeur de groupe à côté du bouton. */
  showBuilderTrigger?: boolean
  builderOpen?: boolean
  /** La ligne de contexte (comparaison, thème · territoire) n'existe que là où la production l'affiche. */
  showContext?: boolean
  /**
   * La mise en page indexée (`cahier--indexed-sections`) : grille du heading,
   * index et contexte. Faux = la rangée standard de la production ordinaire.
   */
  indexed?: boolean
}>(), {
  index: null,
  totalPages: null,
  titre: '',
  titleId: null,
  themeLabel: null,
  territoryName: null,
  comparison: null,
  showComparison: true,
  showBuilderTrigger: false,
  builderOpen: false,
  showContext: true,
  indexed: false,
})

const emit = defineEmits<{
  construire: [declencheur: HTMLButtonElement | MouseEvent | null]
}>()
</script>

<template>
  <header
    class="page-heading editorial-rule"
    :class="indexed ? 'page-heading--indexed' : 'page-heading--standard'"
  >
    <span v-if="index !== null" class="page-heading-index">
      <span class="page-heading-sr-only">Page </span>
      <span>{{ String(index).padStart(2, '0') }}</span>
      <small v-if="totalPages">/{{ String(totalPages).padStart(2, '0') }}</small>
    </span>
    <slot name="titre">
      <h2 class="cahier-baseline-anchor editorial-page-title" :id="titleId ?? undefined">{{ titre }}</h2>
    </slot>
    <span v-if="showContext" class="page-heading-context">
      <span v-if="comparison && showComparison" class="page-heading-comparaison-controls">
        <BoutonComparaison
          class="page-heading-comparaison"
          :selection="comparison.selection"
          :libelle-actif="comparison.libelleActif"
          :preset-defaut="comparison.presetDefaut"
          :presets="comparison.presets"
          @choisir="comparison.choisir"
          @construire="(declencheur) => emit('construire', declencheur)"
        />
        <button
          v-if="showBuilderTrigger"
          type="button"
          class="page-heading-builder-trigger"
          aria-label="Construire un groupe de comparaison"
          aria-haspopup="dialog"
          :aria-expanded="builderOpen"
          @click="(event) => emit('construire', event)"
        >
          <SlidersHorizontal :size="15" aria-hidden="true" />
        </button>
      </span>
      <span class="page-heading-context-title">
        <span v-if="themeLabel" class="page-heading-theme">{{ themeLabel }}</span>
        <span v-if="themeLabel" class="page-heading-context-separator" aria-hidden="true">·</span>
        <slot name="territoire">
          <span class="page-heading-territory" :title="territoryName ?? undefined">{{ territoryName }}</span>
        </slot>
        <slot name="territoire-actions" />
      </span>
    </span>
  </header>
</template>

<style scoped>
/* ── Rangée standard (production hors indexed-sections) ────────────────────
   Déplacée de VarianteCahierLibre.vue (#1274) : le heading est un bloc simple,
   son retrait droit suit les marges de Page et le titre est centré ; sur la
   mise en page collante, les retraits sont annulés et le titre descend sous le
   bord supérieur de la carte. */
.page-heading--standard {
  padding-right: calc(var(--page-left-inset) - var(--page-right-inset));
}
.page-heading--standard h2 { max-width: none; margin: 0; text-align: center; }
.page-heading--standard :slotted(h2) { max-width: none; margin: 0; text-align: center; }
.page-layout--sticky .page-heading--standard {
  padding-right: 0;
  padding-left: 0;
  padding-bottom: var(--space-2);
}
@media (min-width: 761px) {
  .page-layout--sticky .page-heading--standard { padding-top: var(--space-12); }
}

/* ── Rangée indexée (la référence Mobilité ; l'Atelier garde celle-ci) ─────
   La grille du heading de Page de la production, déplacée telle quelle pour
   que les deux surfaces partagent un seul propriétaire. Les mesures viennent
   des propriétés déclarées par .cahier--indexed-sections. */
.page-heading--indexed {
  display: grid;
  grid-template-columns: var(--cahier-indexed-heading-index-column, 72px) minmax(0, 1fr) auto;
  align-items: baseline;
  column-gap: var(--cahier-indexed-heading-column-gap, var(--space-6));
  margin-bottom: var(--cahier-indexed-heading-margin-block-end, calc(var(--space-6) + var(--space-1)));
  padding: var(--cahier-indexed-heading-padding-block-start, var(--space-4)) 0 var(--cahier-indexed-heading-padding-block-end, 14px);
}
.page-heading--indexed h2 { max-width: none; margin: 0; text-align: left; }
.page-heading--indexed :slotted(h2) { max-width: none; margin: 0; text-align: left; }
.page-heading--indexed .page-heading-index { color: var(--red); font: 500 12px/1.3 var(--font-ui); font-variant-numeric: tabular-nums; }
.page-heading--indexed .page-heading-index small { margin-left: 3px; color: var(--muted); font: var(--text-overline); letter-spacing: var(--text-overline-tracking); }
.page-heading--indexed .page-heading-sr-only { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; border: 0; }
.page-heading--indexed .page-heading-context { position: relative; inline-size: min(42vw, 24rem); display: flex; align-items: center; justify-self: end; justify-content: space-between; gap: 6px; max-width: min(42vw, 24rem); min-width: 0; font-family: var(--font-ui); font-size: var(--text-cahier-min-size); line-height: 1.3; white-space: nowrap; }
.page-heading--indexed .page-heading-context-title { display: flex; align-items: center; justify-content: flex-end; gap: 6px; min-width: 0; margin-inline-start: auto; text-align: right; }
.page-heading--indexed .page-heading-theme { flex: none; color: var(--cahier-theme-strong); font-weight: 600; }
.page-heading--indexed .page-heading-context-separator { flex: none; color: var(--muted); }
.page-heading--indexed .page-heading-territory { min-width: 0; overflow: hidden; color: var(--accent-primary); font-weight: 600; text-align: right; text-overflow: ellipsis; }
/* Le bouton « Comparaison » reste centré dans la rangée du heading
   (align-items: baseline) sans l'épaissir ; le territoire tronque à sa droite. */
.page-heading--indexed .page-heading-comparaison { position: static; align-self: center; flex: none; margin-inline-end: var(--space-2); }
.page-heading--indexed .page-heading-comparaison-controls { display: flex; align-items: center; flex: 0 0 auto; }
.page-heading-builder-trigger { display: grid; place-items: center; flex: 0 0 auto; inline-size: 1.8em; block-size: 1.3em; padding: 0; border: 0; border-radius: 0; background: transparent; color: var(--cahier-theme-strong); cursor: pointer; }
.page-heading-builder-trigger:hover { background: color-mix(in srgb, var(--cahier-theme) 8%, transparent); }
.page-heading-builder-trigger:focus-visible { outline: var(--focus-ring); outline-offset: 2px; }
@media (max-width: 600px) {
  .page-heading--indexed {
    grid-template-columns: var(--cahier-indexed-heading-index-column, 36px) minmax(0, 1fr);
  }
  .page-heading--indexed .page-heading-index { grid-column: 1; grid-row: 1; }
  .page-heading--indexed h2 { grid-column: 1 / -1; grid-row: 2; }
  .page-heading--indexed :slotted(h2) { grid-column: 1 / -1; grid-row: 2; }
  .page-heading--indexed .page-heading-context { grid-column: 2; grid-row: 1; gap: 0; max-width: 100%; inline-size: 100%; }
  .page-heading--indexed .page-heading-theme { margin-inline-start: 4px; }
}
@media (max-width: 639px) {
  .page-heading--indexed .page-heading-context-separator { display: none; }
  .page-heading--indexed .page-heading-context-title { flex: 1 1 auto; min-width: 0; }
  .page-heading--indexed .page-heading-theme { flex: 0 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; }
  .page-heading-builder-trigger { inline-size: 44px; block-size: 44px; }
}
</style>
