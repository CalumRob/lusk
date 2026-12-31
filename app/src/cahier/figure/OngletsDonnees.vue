<script setup lang="ts">
/**
 * La bande d'onglets des Données (#1089 revue) : UNE forme partagée pour les
 * pas du Nuage (X / Y / Taille / Couleur / Filtre) et les onglets des Barres
 * (Barres / Filtre) — mêmes cellules (nom + choix courant), mêmes classes.
 * Sémantique honnête (#1089 revue S4) : boutons-presse simples (`aria-pressed`)
 * dans un `role="group"` — ce ne sont pas des tabs ARIA (aucun panneau lié,
 * aucune navigation clavier en flèches à promettre).
 *
 * Depuis #1663, la cellule de la bande et l'en-tête de section de l'Éditeur de
 * figure partagent UNE implémentation (`dialogue/EnteteDimension.vue`, variantes
 * `bande` / `section`) ; ce composant ne garde que la bande et ses cellules.
 */
import type { CleIconeSection } from '@/cahier/content'
import EnteteDimension from './dialogue/EnteteDimension.vue'

export interface OngletDonnee {
  id: string
  label: string
  choix: string
  actif: boolean
  requis?: boolean
  rempli?: boolean
  retirerLabel?: string | null
  /** Section ouverte (mode sections de l'Éditeur, #1663 revue) : porté par l'hôte via `sectionsOuvertes`. */
  ouvert?: boolean
  /** Clé d'icône de l'en-tête de section (`content.ts`, `FIGURE_SECTION_ICONE`). */
  icone?: CleIconeSection
}

withDefaults(defineProps<{
  onglets: readonly OngletDonnee[]
  ariaLabel?: string
}>(), { ariaLabel: undefined })

const emit = defineEmits<{
  select: [id: string]
  retirer: [id: string]
}>()
</script>

<template>
  <div class="choix-donnees__strip" role="group" :aria-label="ariaLabel">
    <div v-for="onglet in onglets" :key="onglet.id" class="choix-donnees__enc-cell">
      <EnteteDimension
        variante="bande"
        :dimension="onglet"
        @select="(id: string) => emit('select', id)"
        @retirer="(id: string) => emit('retirer', id)"
      />
    </div>
  </div>
</template>

<style scoped>
.choix-donnees__strip { display: grid; grid-template-columns: repeat(auto-fit, minmax(0, 1fr)); gap: 6px; }
.choix-donnees__enc-cell { display: grid; gap: 2px; min-width: 0; }

@media (max-width: 760px) {
  .choix-donnees__strip { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
</style>
