/**
 * Le chargement gardé de l’éditeur de Règle « S’applique si… » (#1655 ;
 * panneau « Conditions de la Page… » de #1631).
 *
 * En production, `import.meta.env.DEV` vaut `false` : la branche du composant
 * est éliminée à la compilation, et ni l’éditeur, ni ses éditeurs internes,
 * ni ses libellés propres ne figurent dans le bundle. C’est le seul chemin
 * par lequel l’Atelier atteint `PanneauConditionsPage.vue` — même garde que
 * `chargerComposantDepot.ts` (#1279).
 */
import { defineAsyncComponent, type Component } from 'vue'

export const composantConditionsPage: Component | null = import.meta.env.DEV
  ? defineAsyncComponent(() => import('./regles/PanneauConditionsPage.vue'))
  : null
