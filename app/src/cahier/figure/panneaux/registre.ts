import PanneauNuage, { creerPanneauNuage } from '../nuage/PanneauNuage.vue'
import PanneauBarres, { creerPanneauBarres } from '../barres/PanneauBarres.vue'
import PanneauCourbe, { creerPanneauCourbe } from '../courbe/PanneauCourbe.vue'
import type { EntreeRegistrePanneau } from './contrat'

export type IdPanneau = 'nuage' | 'barres' | 'courbe'

/**
 * Registre des panneaux du dialogue de données (#1556), clé = nom de panneau
 * porté par le descripteur de la marque. Un nouveau panneau = une entrée ici.
 */
export const PANNEAUX: Record<IdPanneau, EntreeRegistrePanneau> = {
  nuage: { composant: PanneauNuage, creer: creerPanneauNuage },
  barres: { composant: PanneauBarres, creer: creerPanneauBarres },
  courbe: { composant: PanneauCourbe, creer: creerPanneauCourbe },
}
