<script lang="ts">
/** Une entrée du fil d'Ariane : un lien, ou l'étape courante. */
export interface FilArianeEntree {
  label: string
  to?: string
  current?: boolean
}
</script>

<script setup lang="ts">
/**
 * L'en-tête partagé d'une page éditoriale (#1285).
 *
 * Extrait de la fiche d'identité, il sert désormais les deux surfaces qui
 * portent le même en-tête : la fiche d'un Territoire et l'Atelier. Chaque
 * partie est facultative — fil d'Ariane, titre, puce de type, ligne
 * d'appartenance et onglets de thème — et n'apparaît que si l'appelant la
 * fournit. L'Atelier n'en garde que le fil, le titre (éditable) et une ligne
 * d'actions ; aucune copie du balisage n'existe ailleurs.
 *
 * Les états de chargement, d'erreur et de territoire inconnu remplacent le
 * contenu par le slot par défaut ; la bande blanche et les onglets restent.
 */
import { ChevronRight } from 'lucide-vue-next'

import AppIcon from '@/components/AppIcon.vue'
import ThemeTabs from '@/components/ThemeTabs.vue'
import { FIL_ARIANE_LABEL } from '@/components/enTeteContent'
import EchelleTerritoriale from '@/components/fiche/EchelleTerritoriale.vue'
import type { SlugOnglet } from '@/fiche/onglets'
import type { Territoire, Theme } from '@/payload/types'

defineProps<{
  fil?: readonly FilArianeEntree[]
  titre?: string
  typeLabel?: string
  echelons?: readonly Territoire[]
  themes?: readonly Theme[]
  selected?: SlugOnglet
  /** Facultatif : sans valeur, `ThemeTabs` garde son unique libellé par défaut. */
  ariaThemeLabel?: string
}>()

defineEmits<{ (e: 'select-theme', slug: SlugOnglet): void }>()
</script>

<template>
  <div class="fiche-en-tete-surface">
    <div class="fiche-en-tete">
      <slot>
        <nav v-if="fil?.length" class="fil-ariane" :aria-label="FIL_ARIANE_LABEL">
          <template v-for="(entree, index) in fil" :key="`${entree.label}-${index}`">
            <RouterLink
              v-if="entree.to"
              :to="entree.to"
              :aria-current="entree.current ? 'page' : undefined"
            >{{ entree.label }}</RouterLink>
            <span v-else aria-current="page">{{ entree.label }}</span>
            <AppIcon
              v-if="index < fil.length - 1"
              :icone="ChevronRight"
              :taille="14"
              class="fil-ariane-separateur"
            />
          </template>
        </nav>

        <div class="fiche-identite">
          <div class="fiche-titre">
            <slot name="titre"><h1>{{ titre }}</h1></slot>
          </div>
          <div v-if="typeLabel || echelons?.length || $slots.actions" class="fiche-actions">
            <span v-if="typeLabel" class="puce-type">{{ typeLabel }}</span>
            <EchelleTerritoriale v-if="echelons?.length" :echelons="[...echelons]" />
            <slot name="actions" />
          </div>
        </div>
      </slot>
    </div>

    <ThemeTabs
      v-if="themes?.length"
      :themes="themes"
      :selected="selected ?? null"
      :aria-label="ariaThemeLabel"
      masquer-onglet-initial
      @select="$emit('select-theme', $event)"
    />
  </div>
</template>

<style scoped>
.fiche-en-tete {
  width: 100%;
  max-width: var(--content-max-width);
  margin-inline: auto;
  padding: var(--space-8) var(--grid-margin-mobile) var(--space-6);
}

.fiche-en-tete-surface {
  background: var(--surface-primary);
}

.fil-ariane {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2);
  margin-bottom: var(--space-6);
  font: var(--text-caption);
  letter-spacing: var(--text-caption-tracking);
  color: var(--text-tertiary);
}

.fil-ariane a {
  color: var(--text-secondary);
}

.fil-ariane [aria-current='page'] {
  color: var(--text-primary);
}

.fil-ariane-separateur {
  color: var(--text-tertiary);
}

.fiche-identite {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-4);
  text-align: center;
}

.fiche-titre {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: var(--space-3) var(--space-4);
}

/* Le titre vient du composant (fiche) ou de son slot (Atelier, éditable) :
 * `:deep` couvre les deux sans dupliquer le rôle de titre. */
.fiche-titre :deep(h1) {
  margin: 0;
  font: var(--text-h1);
  letter-spacing: var(--text-h1-tracking);
}

.fiche-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: var(--space-3) var(--space-4);
}

.puce-type {
  padding: var(--space-1) var(--space-3);
  border-radius: var(--radius-full);
  background: var(--surface-tertiary);
  color: var(--text-secondary);
  font: var(--text-caption);
  letter-spacing: var(--text-caption-tracking);
  text-transform: uppercase;
}
</style>

<style>
/*
 * Le rôle de lien de l'en-tête (#1285, retour propriétaire).
 *
 * La ligne d'appartenance de la fiche (`EchelleTerritoriale`) et les actions
 * de l'Atelier (« Partager » · « Mes cahiers ») sont la même chrome de site :
 * une seule classe porte leur police, leur couleur et leur survol. L'Atelier
 * ne reprend donc jamais le rouge de marge du Cahier, et aucune valeur n'est
 * recopiée d'un composant à l'autre.
 */
.entete-lien {
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--accent-primary);
  font: var(--text-body-sm);
  font-weight: 500;
  white-space: nowrap;
  text-decoration: none;
  cursor: pointer;
}

.entete-lien:hover {
  color: var(--accent-hover);
}

.entete-lien--actuel,
.entete-lien--actuel:hover {
  color: var(--text-primary);
  font-weight: 600;
  cursor: default;
}
</style>
