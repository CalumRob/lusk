<script lang="ts">
/** Une entrée du sommaire : une Page du Cahier, ou la partie Sources. */
export interface EntreeSommaire {
  id: string
  ancre: string
  numero: string
  label: string
  /** Seules les Pages se réordonnent ; les Sources restent en fin de Cahier. */
  page: boolean
  premiere: boolean
  derniere: boolean
}
</script>

<script setup lang="ts">
/**
 * Le sommaire du Cahier et son gestionnaire de Pages (#1285).
 *
 * Une seule entrée est affichée à la fois dans le Cahier ; le sommaire les
 * liste toutes et choisit celle qui est ouverte. Les Pages se réordonnent ici
 * — au clavier par Monter/Descendre, au doigt par les mêmes boutons, à la
 * souris par glisser-déposer — et « Ajouter une page » vit sous la liste.
 * L'Atelier emploie le même composant dans la colonne de bureau et dans le
 * repli téléphone : aucune commande n'existe en deux exemplaires.
 */
import { ChevronDown, ChevronUp } from 'lucide-vue-next'
import { computed, ref } from 'vue'

import IconButton from '@/atelier/IconButton.vue'
import {
  AJOUTER_PAGE_LABEL, descendrePageLabel, monterPageLabel,
} from '@/cahier/content'

const props = defineProps<{
  entrees: readonly EntreeSommaire[]
  selection: string
  label: string
}>()

const emit = defineEmits<{
  (e: 'selectionner', id: string): void
  (e: 'monter'): void
  (e: 'descendre'): void
  (e: 'ajouter'): void
  (e: 'deplacer-vers', id: string, cibleId: string): void
}>()

const entreeSelectionnee = computed(() =>
  props.entrees.find((entree) => entree.id === props.selection) ?? null)

/** La Page en cours de glissement, quand le navigateur en fournit une. */
const glissee = ref<string | null>(null)

function commencerGlisser(id: string, event: Event): void {
  glissee.value = id
  const transfert = (event as DragEvent).dataTransfer
  transfert?.setData('text/plain', id)
  if (transfert) transfert.effectAllowed = 'move'
}

function deposer(cibleId: string, event: Event): void {
  event.preventDefault()
  const transfert = (event as DragEvent).dataTransfer
  const id = glissee.value ?? transfert?.getData('text/plain') ?? null
  glissee.value = null
  if (id && id !== cibleId) emit('deplacer-vers', id, cibleId)
}
</script>

<template>
  <nav class="atelier-sommaire" :aria-label="label">
    <ol>
      <li
        v-for="entree in entrees"
        :key="entree.id"
        class="atelier-sommaire__entree"
        :data-sommaire-id="entree.id"
        :draggable="entree.page ? 'true' : undefined"
        @dragstart="entree.page && commencerGlisser(entree.id, $event)"
        @dragover.prevent
        @drop="entree.page && deposer(entree.id, $event)"
      >
        <a
          :href="`#${entree.ancre}`"
          :aria-current="entree.id === selection ? 'page' : undefined"
          @click.prevent="emit('selectionner', entree.id)"
        >
          <span class="spine-number">{{ entree.numero }}</span>
          <span>{{ entree.label }}</span>
        </a>
      </li>
    </ol>

    <div class="atelier-sommaire__commandes">
      <div v-if="entreeSelectionnee?.page" class="atelier-sommaire__deplacer">
        <IconButton
          :icon="ChevronUp"
          :label="monterPageLabel(entreeSelectionnee.label)"
          :disabled="entreeSelectionnee.premiere"
          @click="emit('monter')"
        />
        <IconButton
          :icon="ChevronDown"
          :label="descendrePageLabel(entreeSelectionnee.label)"
          :disabled="entreeSelectionnee.derniere"
          @click="emit('descendre')"
        />
      </div>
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

.atelier-sommaire__commandes {
  display: grid;
  gap: var(--space-2);
}

.atelier-sommaire__deplacer {
  display: flex;
  justify-content: flex-end;
  gap: 2px;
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
  background: var(--paper);
  color: var(--ink);
  font: var(--type-figure-label);
  cursor: pointer;
}

.atelier-sommaire-ajouter:hover,
.atelier-sommaire-ajouter:focus-visible {
  background: var(--paper-deep);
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
