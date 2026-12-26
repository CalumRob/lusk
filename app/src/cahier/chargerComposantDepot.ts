/**
 * Le chargement gardé du bouton d'enregistrement dans le dépôt (#1279).
 *
 * En production, `import.meta.env.DEV` vaut `false` : la branche du composant
 * est éliminée à la compilation, et ni le composant, ni son libellé, ni le
 * point d'entrée d'écriture ne figurent dans le bundle. C'est le seul chemin
 * par lequel l'Atelier atteint `EnregistrerDepot.vue`.
 */
import { defineAsyncComponent, type Component } from 'vue'

export const composantEnregistrerDepot: Component | null = import.meta.env.DEV
  ? defineAsyncComponent(() => import('./EnregistrerDepot.vue'))
  : null
