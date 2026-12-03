<script setup lang="ts">
/**
 * La navigation entre les Pages (#1285, retour propriétaire #1286).
 *
 * Une seule composition pour la Page ouverte et la partie Sources : les deux
 * bouts nomment la destination qu'ils ouvrent et restent des boutons, donc
 * utilisables au clavier. Un libellé discret (« Page précédente » /
 * « Page suivante ») précède le titre ; précédent à gauche, suivant à droite,
 * séparés du contenu par un filet fin. Même composition partout (Atelier +
 * Cahier de production) : la composante possède ses styles, aucune classe
 * `atelier-*` ni boîte. Registre de lien tranquille de l'en-tête partagé
 * (`entete-lien` : `--accent-primary` / `--accent-hover`), et tokens du Cahier.
 * Les libellés viennent de `@/cahier/content`.
 */
import type { EntreeSommaire } from '@/cahier/sommaire'
import {
  NAVIGATION_PAGES_LABEL, PAGE_PRECEDENTE_LABEL, PAGE_SUIVANTE_LABEL, pagePrecedenteLabel, pageSuivanteLabel,
} from '@/cahier/content'

defineProps<{
  precedente?: EntreeSommaire | null
  suivante?: EntreeSommaire | null
}>()

defineEmits<{ (e: 'selectionner', id: string): void }>()
</script>

<template>
  <nav
    v-if="precedente || suivante"
    class="cahier-pagination"
    :aria-label="NAVIGATION_PAGES_LABEL"
  >
    <button
      v-if="precedente"
      type="button"
      class="cahier-pagination__lien cahier-pagination__lien--precedente"
      :aria-label="pagePrecedenteLabel(precedente.label)"
      @click="$emit('selectionner', precedente.id)"
    >
      <span class="cahier-pagination__libelle" aria-hidden="true">{{ PAGE_PRECEDENTE_LABEL }}</span>
      <span class="cahier-pagination__titre">
        <span class="cahier-pagination__sens" aria-hidden="true">←</span>
        <span>{{ precedente.label }}</span>
      </span>
    </button>
    <span v-else class="cahier-pagination__vide" aria-hidden="true" />
    <button
      v-if="suivante"
      type="button"
      class="cahier-pagination__lien cahier-pagination__lien--suivante"
      :aria-label="pageSuivanteLabel(suivante.label)"
      @click="$emit('selectionner', suivante.id)"
    >
      <span class="cahier-pagination__libelle" aria-hidden="true">{{ PAGE_SUIVANTE_LABEL }}</span>
      <span class="cahier-pagination__titre">
        <span>{{ suivante.label }}</span>
        <span class="cahier-pagination__sens" aria-hidden="true">→</span>
      </span>
    </button>
  </nav>
</template>

<style scoped>
/* Lien de bas de Page tranquille : registre `entete-lien`, aucune boîte.
   Filet fin au-dessus ; précédent à gauche, suivant à droite. */
.cahier-pagination {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  gap: var(--space-3);
  margin-top: var(--space-8);
  padding-top: var(--space-4);
  border-top: 1px solid var(--fine-rule, var(--red-soft));
}

.cahier-pagination__lien {
  display: grid;
  align-content: start;
  gap: var(--space-1, 4px);
  min-width: 0;
  min-height: 44px;
  padding: var(--space-2, 8px) 0;
  border: 0;
  background: transparent;
  /* Registre partagé `entete-lien` (EnTeteEditorial) : lien de site, jamais le
     rouge de marge du Cahier ; la couleur vient du token, aucune valeur recopiée. */
  color: var(--accent-primary);
  font: var(--text-body-sm);
  font-weight: 500;
  text-align: left;
  text-decoration: none;
  overflow-wrap: anywhere;
  cursor: pointer;
}

.cahier-pagination__lien:hover { color: var(--accent-hover); }
.cahier-pagination__lien:focus-visible { outline: 2px solid var(--accent-primary); outline-offset: 2px; }

.cahier-pagination__lien--precedente { justify-items: start; }
.cahier-pagination__lien--suivante { text-align: right; justify-items: end; }
.cahier-pagination__lien--suivante:only-child { grid-column: 2; }
.cahier-pagination__vide { min-width: 0; }

.cahier-pagination__libelle {
  color: var(--muted);
  font: var(--text-overline);
  letter-spacing: var(--text-overline-tracking);
  text-transform: uppercase;
}

.cahier-pagination__titre {
  display: flex;
  align-items: baseline;
  gap: var(--space-1, 4px);
  color: inherit;
}

.cahier-pagination__lien:hover .cahier-pagination__libelle { color: var(--accent-hover); }

.cahier-pagination__sens { color: var(--muted); }

/* Téléphone : pleine largeur, cibles tactiles confortables. */
@media (max-width: 760px) {
  .cahier-pagination { grid-template-columns: minmax(0, 1fr); }
  .cahier-pagination__lien { width: 100%; min-height: 48px; }
  .cahier-pagination__lien--suivante:only-child { grid-column: 1; }
}
</style>
