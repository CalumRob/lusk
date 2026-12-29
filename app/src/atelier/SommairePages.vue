<script setup lang="ts">
/**
 * Le sommaire du Cahier et son gestionnaire de Pages (#1285).
 *
 * Une seule entrée est affichée à la fois dans le Cahier ; le sommaire les
 * liste toutes et choisit celle qui est ouverte. Les commandes de déplacement
 * vivent sur l'entrée sélectionnée qu'elles déplacent, jamais dans un bloc
 * détaché : on voit quelle Page bouge, au clavier comme au doigt. L'entrée
 * courante porte `aria-current="page"`, le même repère sur ordinateur et au
 * téléphone. « Ajouter une page » vit sous la liste, sur le papier du Cahier.
 *
 * Le type d'entrée et sa composition (`EntreeSommaire`, `construireSommaire`)
 * vivent dans `@/cahier/sommaire`, partagés avec le Cahier de production (#1286).
 */
import { ChevronDown, ChevronUp } from 'lucide-vue-next'

import IconButton from '@/atelier/IconButton.vue'
import { useGlisserDeposer } from '@/atelier/deplacement'
import type { EntreeSommaire } from '@/cahier/sommaire'
import {
  AJOUTER_PAGE_LABEL, EVALUATION_CHARGEMENT_LABEL, REGLE_PAGE_MARQUE_SOMMAIRE_LABEL, descendrePageLabel, monterPageLabel,
} from '@/cahier/content'

withDefaults(defineProps<{
  entrees: readonly EntreeSommaire[]
  selection: string
  label: string
  /**
   * Page manager (#1285): reordering + « Ajouter une page ». A read-only Cahier
   * (production Mobilité, #1286) lists and selects Pages only.
   */
  gestionnaire?: boolean
}>(), { gestionnaire: true })

const emit = defineEmits<{
  (e: 'selectionner', id: string): void
  (e: 'monter', id: string): void
  (e: 'descendre', id: string): void
  (e: 'ajouter'): void
  (e: 'deplacer-vers', id: string, cibleId: string): void
}>()

/** Le geste de glissement des Pages, partagé avec les Rangées et les Blocs. */
const glisser = useGlisserDeposer()

function commencerGlisser(id: string, event: Event): void {
  glisser.commencer(id, event)
}

function deposer(cibleId: string, event: Event): void {
  const id = glisser.deposer(cibleId, event)
  if (id) emit('deplacer-vers', id, cibleId)
}
</script>

<template>
  <nav class="atelier-sommaire" :aria-label="label">
    <ol>
      <li
        v-for="entree in entrees"
        :key="entree.id"
        class="atelier-sommaire__entree"
        :class="{ 'atelier-sommaire__entree--regle-non-satisfaite': entree.regleNonSatisfaite }"
        :data-sommaire-id="entree.id"
        :data-regle-non-satisfaite="entree.regleNonSatisfaite || undefined"
        :data-en-attente="entree.enAttente || undefined"
        :draggable="gestionnaire && entree.page ? 'true' : undefined"
        @dragstart="gestionnaire && entree.page && commencerGlisser(entree.id, $event)"
        @dragend="glisser.terminer"
        @dragover.prevent
        @drop="gestionnaire && entree.page && deposer(entree.id, $event)"
      >
        <a
          :href="`#${entree.id}`"
          :aria-current="entree.id === selection ? 'page' : undefined"
          @click.prevent="emit('selectionner', entree.id)"
        >
          <span class="spine-number">{{ entree.numero }}</span>
          <span>{{ entree.label }}</span>
          <span v-if="entree.regleNonSatisfaite" class="atelier-sommaire__marque-regle">
            {{ REGLE_PAGE_MARQUE_SOMMAIRE_LABEL }}
          </span>
          <span v-if="entree.enAttente" class="atelier-sommaire__marque-attente">
            {{ EVALUATION_CHARGEMENT_LABEL }}
          </span>
        </a>

        <!-- Les commandes appartiennent à l'entrée qu'elles déplacent. -->
        <div
          v-if="gestionnaire && entree.id === selection && entree.page"
          class="atelier-sommaire__deplacer"
        >
          <IconButton
            :icon="ChevronUp"
            :label="monterPageLabel(entree.label)"
            :disabled="entree.premiere"
            @click="emit('monter', entree.id)"
          />
          <IconButton
            :icon="ChevronDown"
            :label="descendrePageLabel(entree.label)"
            :disabled="entree.derniere"
            @click="emit('descendre', entree.id)"
          />
        </div>
      </li>
    </ol>

    <div v-if="gestionnaire" class="atelier-sommaire__commandes">
      <button type="button" class="atelier-sommaire-ajouter" @click="emit('ajouter')">
        <span class="atelier-sommaire-ajouter__plus" aria-hidden="true">+</span>{{ AJOUTER_PAGE_LABEL }}
      </button>
    </div>
  </nav>
</template>

<style scoped>
.atelier-sommaire {
  display: grid;
  gap: var(--space-3);
}

.atelier-sommaire__entree {
  min-width: 0;
}

/* Règle de Page non Oui sur ce territoire (#1631) : en « Modifier » l'entrée
   reste sélectionnable, estompée et nommément marquée ; en Aperçu elle n'est
   pas fournie du tout. */
.atelier-sommaire__entree--regle-non-satisfaite { opacity: .55; }
.atelier-sommaire__entree a > span.atelier-sommaire__marque-regle {
  grid-column: 1 / -1;
  color: var(--muted);
  font-size: 11px;
  overflow-wrap: normal;
}

/* Page encore en attente de l'Évaluation (#1653) : repère léger sous le titre,
   la Page garde sa place et son numéro le temps de la lecture. */
.atelier-sommaire__entree a > span.atelier-sommaire__marque-attente {
  grid-column: 1 / -1;
  color: var(--muted);
  font-size: 11px;
  font-style: italic;
  overflow-wrap: normal;
}

.atelier-sommaire__deplacer {
  display: flex;
  justify-content: flex-end;
  gap: 2px;
  padding: var(--space-1) 0 var(--space-1) var(--space-4);
}

.atelier-sommaire__commandes {
  display: grid;
  gap: var(--space-2);
}

/* Le bouton d'ajout suit le papier du Cahier : normal au repos, profond au
   survol et au focus, comme les autres commandes d'insertion (#1271). */
.atelier-sommaire-ajouter {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: var(--space-2);
  width: 100%;
  min-height: 36px;
  padding: 0 var(--space-3);
  border: 1px dashed var(--red);
  border-radius: 0;
  background: var(--editorial-paper);
  color: var(--ink);
  font: var(--type-figure-label);
  cursor: pointer;
}

.atelier-sommaire-ajouter:hover,
.atelier-sommaire-ajouter:focus-visible {
  background: var(--editorial-paper-deep);
}

.atelier-sommaire-ajouter:focus-visible {
  outline: 2px solid var(--accent-primary);
  outline-offset: 2px;
}

.atelier-sommaire-ajouter__plus {
  font: 400 1.25rem/1 var(--font-figure-label);
}

@media (max-width: 760px) {
  /* Le repli téléphone ne porte pas la liste de production : sans remise à
     zéro, le numéro natif de `<ol>` doublerait le numéro du sommaire. */
  .atelier-sommaire ol { margin: 0; padding: 0; list-style: none; }
  .atelier-sommaire__commandes { margin-right: var(--space-4); }
}
</style>
