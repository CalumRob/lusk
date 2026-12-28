<script setup lang="ts">
/**
 * La liste des cartes de Conditions lettrées, PARTAGÉE entre le Filtre de
 * population et le panneau de Règle de Page (amendement ADR-0059 du
 * 2026-12-28 : l'Atelier écrit une condition d'une seule façon). Présentation
 * seule : chaque éditeur lui fournit ses lignes déjà verbalisées et son nom
 * de variable (le découpage autour du nom, cliquable, vit ici une fois) ;
 * la sélection, le retrait et l'ajout remontent en événements. La valeur
 * éventuelle d'une Condition sur le territoire courant (`valeurTexte`,
 * Règle seulement) s'ajoute en fin de ligne — absente chez le Filtre, son
 * rendu y est inchangé.
 */
export interface CarteCondition {
  lettre: string
  /** La ligne pleine de la Condition, sans la lettre (« X ≥ 1 000 — mesurée sur… »). */
  ligne: string
  /** Le nom de la variable dans la ligne, rendu cliquable (ouvre le sélecteur). */
  nom: string
  /** La valeur pour le territoire courant, quand l'éditeur la fournit (Règle). */
  valeurTexte?: string
}

withDefaults(defineProps<{
  entrees: readonly CarteCondition[]
  selectionnee: string | null
  label: string
  videTexte: string
  ajouterLabel: string
  retirerLabel: string
  choisirVariableLabel: string
}>(), {})

const emit = defineEmits<{
  selectionner: [lettre: string]
  choisirVariable: [lettre: string]
  retirer: [lettre: string]
  ajouter: []
}>()

/** La ligne découpée autour du nom de variable, pour le clic ciblé sur le nom. */
function partiesLigne(entree: CarteCondition): { avant: string; nom: string; apres: string } {
  const indice = entree.ligne.toLocaleLowerCase('fr-FR').indexOf(entree.nom.toLocaleLowerCase('fr-FR'))
  if (indice < 0) return { avant: '', nom: entree.ligne, apres: '' }
  return {
    avant: entree.ligne.slice(0, indice),
    nom: entree.ligne.slice(indice, indice + entree.nom.length),
    apres: entree.ligne.slice(indice + entree.nom.length),
  }
}
</script>

<template>
  <section class="filtre-editeur__gauche" :aria-label="label">
    <p class="filtre-editeur__label">{{ label }}</p>
    <ul v-if="entrees.length" class="filtre-editeur__conditions">
      <li v-for="entree in entrees" :key="entree.lettre" class="filtre-editeur__condition-ligne">
        <div
          class="filtre-editeur__condition-carte"
          :class="{ 'filtre-editeur__condition-carte--active': entree.lettre === selectionnee }"
        >
          <button
            type="button"
            class="filtre-editeur__condition"
            :data-filtre-condition-lettre="entree.lettre"
            :aria-pressed="entree.lettre === selectionnee"
            :aria-label="entree.ligne"
            @click="emit('selectionner', entree.lettre)"
          >
            <span class="filtre-editeur__lettre">{{ entree.lettre }}</span>
          </button>
          <span class="filtre-editeur__condition-texte">
            {{ partiesLigne(entree).avant }}<button
              type="button"
              class="filtre-editeur__variable"
              :data-filtre-choisir-variable="entree.lettre"
              :aria-label="`${choisirVariableLabel} (${entree.lettre})`"
              @click.stop="emit('choisirVariable', entree.lettre)"
            >{{ partiesLigne(entree).nom }}</button>{{ partiesLigne(entree).apres }}<span
              v-if="entree.valeurTexte"
              class="filtre-editeur__condition-valeur"
            > · {{ entree.valeurTexte }}</span>
          </span>
          <button
            type="button" class="filtre-editeur__retirer-croix"
            :data-filtre-retirer-condition="entree.lettre"
            :aria-label="`${retirerLabel} ${entree.lettre}`"
            @click.stop="emit('retirer', entree.lettre)"
          >×</button>
        </div>
      </li>
    </ul>
    <p v-else class="filtre-editeur__vide">{{ videTexte }}</p>
    <button
      type="button" class="filtre-editeur__ajout" data-filtre-ajouter-condition
      @click="emit('ajouter')"
    >{{ ajouterLabel }}</button>
  </section>
</template>

<style scoped>
.filtre-editeur__gauche { display: grid; gap: var(--space-3); min-width: 0; }
.filtre-editeur__label { display: block; color: var(--text-secondary); font: var(--type-figure-label); letter-spacing: var(--type-figure-label-tracking); margin: 0 0 4px; }
.filtre-editeur__conditions { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
.filtre-editeur__condition-ligne { display: grid; gap: 2px; }
.filtre-editeur__condition-carte { display: flex; align-items: flex-start; gap: 2px; border: 1px solid color-mix(in srgb, var(--cahier-default) 22%, transparent); min-width: 0; }
.filtre-editeur__condition-carte--active { outline: 2px solid var(--red); outline-offset: 1px; background: color-mix(in srgb, var(--red) 8%, transparent); }
.filtre-editeur__condition { flex: 0 0 auto; padding: 0.4rem 0.2rem 0.4rem 0.5rem; border: 0; background: transparent; cursor: pointer; }
.filtre-editeur__lettre { flex: 0 0 auto; font: 700 0.95rem/1.2 var(--font-body); color: var(--red); }
.filtre-editeur__condition-texte { flex: 1 1 auto; min-width: 0; overflow-wrap: anywhere; padding: 0.4rem 0; font: 400 0.9rem/1.35 var(--font-body); }
.filtre-editeur__variable { padding: 0; border: 0; background: transparent; font: inherit; color: var(--red); text-decoration: underline; cursor: pointer; }
.filtre-editeur__variable:hover, .filtre-editeur__variable:focus-visible { outline: none; font-weight: 600; }
.filtre-editeur__condition-valeur { color: var(--text-secondary); font-variant-numeric: tabular-nums; }
.filtre-editeur__retirer-croix { flex: 0 0 auto; padding: 0.3rem 0.5rem; border: 0; background: transparent; color: var(--text-secondary); font: 400 1rem/1 var(--font-body); cursor: pointer; }
.filtre-editeur__retirer-croix:hover { color: var(--red); }
.filtre-editeur__vide { margin: 0; color: var(--text-secondary); font: var(--type-figure-legend); }
.filtre-editeur__ajout { justify-self: start; min-height: 2.2rem; padding: 0.35rem 0.8rem; border: 1px solid var(--red); background: transparent; color: var(--red); font: 600 0.9rem/1.3 var(--font-body); cursor: pointer; }
.filtre-editeur__ajout:hover { background: var(--red); color: var(--paper); }
</style>
