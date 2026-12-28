/**
 * Le chargement gardé du panneau « Conditions de la Page… » (#1631).
 *
 * En production, `import.meta.env.DEV` vaut `false` : la branche du composant
 * est éliminée à la compilation, et ni le panneau, ni ses éditeurs, ni son
 * libellé d'entrée ne figurent dans le bundle. C'est le seul chemin par lequel
 * l'Atelier atteint `PanneauConditionsPage.vue` — même garde que
 * `chargerComposantDepot.ts` (#1279).
 */
import { defineAsyncComponent, type Component } from 'vue'

export const composantConditionsPage: Component | null = import.meta.env.DEV
  ? defineAsyncComponent(() => import('./regles/PanneauConditionsPage.vue'))
  : null
