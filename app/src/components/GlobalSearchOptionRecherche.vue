<script setup lang="ts">
/**
 * Une ligne de résultat de la recherche globale — le fragment partagé des
 * sites d'appel de la barre (héros de l'accueil, en-tête, carte). Une entrée
 * Territoire mène à sa fiche (ou zoome la carte en mode sans navigation).
 *
 * La ligne est purement présentationnelle : l'id plat (gsb-option-N — la liste
 * que le clavier traverse) et l'action de clic sont portés par HÉRITAGE
 * d'attributs depuis l'appelant, qui garde l'item dans sa portée.
 */
import { computed } from 'vue'
import { useRoute } from 'vue-router'

import type { Territoire } from '../payload/types'
import { libelleType } from '../search/recherche'

const props = defineProps<{
  resultat: Territoire
  /** L'état actif du clavier (aria-selected + la classe is-actif). */
  actif: boolean
  /** Mode sans navigation (#283) : les territoires deviennent des boutons. */
  sansNavigation?: boolean
}>()
const route = useRoute()

/** La racine : un bouton pour le zoom carte, un lien sinon. */
const racine = computed(() => (props.sansNavigation ? 'button' : 'router-link'))

const cible = computed(() => props.sansNavigation
  ? undefined
  : {
      name: 'territoire',
      params: { type: props.resultat.type, id: props.resultat.territoire },
      query: {
        ...(route.query.theme === 'mobilite' ? { theme: 'mobilite' } : {}),
        ...(route.query.comparaison !== undefined ? { comparaison: route.query.comparaison } : {}),
      },
    })
</script>

<template>
  <component
    :is="racine"
    role="option"
    :aria-selected="actif ? 'true' : 'false'"
    class="global-search__option"
    :class="{ 'is-actif': actif }"
    :type="racine === 'button' ? 'button' : undefined"
    :to="cible"
  >
    <span class="global-search__nom">{{ resultat.nom }}</span>
    <span class="global-search__chip">{{ libelleType(resultat.type) }}</span>
    <span class="global-search__action">
      {{ sansNavigation ? 'Sur la carte' : 'Voir la page' }}
    </span>
  </component>
</template>

<style scoped>
/* Les styles des lignes voyagent AVEC le fragment — les sites d'appel les
   partagent, le parent n'en garde aucune copie. */
.global-search__option {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  padding: var(--space-3) var(--space-4);
  border-radius: var(--radius-sm);
  color: var(--text-primary);
  text-decoration: none;
  transition: background-color 120ms ease-out;
}

/* Le mode sans navigation (#283) : les résultats sont des boutons — la carte
   zoome sur l'entité au lieu d'ouvrir la fiche. Même look que la ligne lien. */
button.global-search__option {
  width: 100%;
  border: 0;
  background: transparent;
  font: var(--text-body);
  text-align: start;
  cursor: pointer;
}

.global-search__option:hover,
.global-search__option.is-actif {
  background: var(--surface-tertiary);
}

.global-search__nom {
  font: var(--text-body);
  font-weight: 600;
}

.global-search__chip {
  font: var(--text-caption);
  letter-spacing: var(--text-caption-tracking);
  padding: 2px var(--space-2);
  border-radius: var(--radius-full);
  background: var(--surface-tertiary);
  color: var(--text-secondary);
  white-space: nowrap;
}

.global-search__action {
  margin-left: auto;
  font: var(--text-caption);
  letter-spacing: var(--text-caption-tracking);
  color: var(--accent-primary);
  white-space: nowrap;
}

.global-search__option:hover .global-search__action {
  color: var(--accent-hover);
}
</style>
