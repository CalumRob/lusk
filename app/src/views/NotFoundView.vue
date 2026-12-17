<script setup lang="ts">
/**
 * Page introuvable — the app's not-found page. Removed routes (the retired
 * indicator pages and theme tabs, #1507) answer it with no redirect.
 */
import { SearchX } from 'lucide-vue-next'

import AppIcon from '@/components/AppIcon.vue'
</script>

<template>
  <section class="introuvable" aria-labelledby="introuvable-titre">
    <AppIcon :icone="SearchX" :taille="32" class="introuvable-icone" aria-hidden="true" />
    <h1 id="introuvable-titre" class="introuvable-titre">Page introuvable</h1>
    <p class="introuvable-texte">
      Cette adresse n’existe pas ou n’est plus proposée.
    </p>
    <RouterLink to="/" class="introuvable-lien">Retour à l’accueil</RouterLink>
  </section>
</template>

<style scoped>
.introuvable {
  display: flex;
  flex: 1;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: var(--space-3);
  padding: var(--space-12) var(--grid-margin-mobile);
  text-align: center;
  background: var(--surface-secondary);
}

.introuvable-icone {
  color: var(--text-tertiary);
}

.introuvable-titre {
  margin: 0;
  font: var(--text-h1);
  letter-spacing: var(--text-h1-tracking);
  color: var(--text-primary);
}

.introuvable-texte {
  margin: 0;
  font: var(--text-body-lg);
  color: var(--text-secondary);
}

.introuvable-lien {
  margin-top: var(--space-2);
  font: var(--text-body);
  font-weight: 600;
  color: var(--accent-primary);
}

.introuvable-lien:hover {
  color: var(--accent-hover);
}
</style>
