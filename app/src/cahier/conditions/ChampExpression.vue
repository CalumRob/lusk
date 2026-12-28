<script setup lang="ts">
/**
 * Le champ d'expression d'une Règle ou d'un Filtre de population, PARTAGÉ
 * (amendement ADR-0059 du 2026-12-28) : texte tapé verbatim, erreur du
 * parseur partagé avec sa position, aperçu du Filtre le cas échéant, aides
 * des opérateurs. Aucune case « automatique » dans aucun éditeur : comme
 * dans le Filtre, l'expression suit les Conditions automatiquement
 * (`auto`) tant que l'auteur n'a rien tapé — taper coupe le mode auto,
 * dans les deux éditeurs à l'identique. Le slot `apres` accueille ce qui
 * est propre à l'éditeur après le champ (lettres inutilisées pour une Règle).
 */
withDefaults(defineProps<{
  label: string
  texte: string
  erreur?: { message: string; position: number } | null
  /** L'aperçu du Filtre (compte du modèle composé) ; absent = rien. */
  apercu?: string | null
  aideOperateurs: string
  aideExemples?: string
  maxlength?: number
}>(), { erreur: null, apercu: null, aideExemples: '', maxlength: undefined })

const emit = defineEmits<{
  'update:texte': [texte: string]
}>()
</script>

<template>
  <label class="filtre-editeur__champ">
    <span>{{ label }}</span>
    <input
      class="filtre-editeur__input filtre-editeur__input--expression" type="text"
      data-filtre-expression autocomplete="off" spellcheck="false"
      :maxlength="maxlength"
      :value="texte"
      @input="emit('update:texte', ($event.target as HTMLInputElement).value)"
    />
  </label>
  <p v-if="erreur" class="filtre-editeur__erreur" data-filtre-erreur role="alert">
    {{ erreur.message }} (position {{ erreur.position + 1 }})
  </p>
  <p v-else-if="apercu" class="filtre-editeur__apercu" data-filtre-apercu role="status">{{ apercu }}</p>
  <p class="filtre-editeur__aide">{{ aideOperateurs }}</p>
  <p v-if="aideExemples" class="filtre-editeur__aide">{{ aideExemples }}</p>
  <slot name="apres" />
</template>

<style scoped>
.filtre-editeur__champ { display: grid; gap: 2px; font: var(--type-figure-label); color: var(--text-secondary); min-width: 0; }
.filtre-editeur__input { box-sizing: border-box; width: 100%; min-width: 0; max-width: 100%; min-height: 2.2rem; padding: 0.4rem 0.55rem; border: 1px solid color-mix(in srgb, var(--cahier-default) 30%, transparent); background: transparent; color: inherit; font: 400 0.95rem/1.35 var(--font-body); }
.filtre-editeur__input--expression { font-family: ui-monospace, monospace; }
.filtre-editeur__erreur { margin: 0; color: var(--red); font: var(--type-figure-legend); }
.filtre-editeur__apercu { margin: 0; font: 600 0.9rem/1.35 var(--font-body); white-space: pre-line; }
.filtre-editeur__aide { margin: 0; color: var(--text-secondary); font: var(--type-figure-legend); }
</style>
