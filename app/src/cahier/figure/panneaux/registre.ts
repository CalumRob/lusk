import PanneauNuage, { creerPanneauNuage } from '../nuage/PanneauNuage.vue'
import PanneauBarres, { creerPanneauBarres } from '../barres/PanneauBarres.vue'
import PanneauCourbe, { creerPanneauCourbe } from '../courbe/PanneauCourbe.vue'
import PanneauAnneau, { creerPanneauAnneau } from '../anneau/PanneauAnneau.vue'
import type { DescripteurMarque } from '../operations/descripteurMarque'
import type { EntreeRegistrePanneau } from './contrat'

/** Le nom de panneau est celui du descripteur de marque : une seule liste, jamais dupliquée ici. */
export type IdPanneau = DescripteurMarque['panel']

/**
 * Registre des panneaux du dialogue de données (#1556), clé = nom de panneau
 * porté par le descripteur de la marque. Un nouveau panneau = une entrée ici.
 */
export const PANNEAUX: Record<IdPanneau, EntreeRegistrePanneau> = {
  nuage: { composant: PanneauNuage, creer: creerPanneauNuage },
  barres: { composant: PanneauBarres, creer: creerPanneauBarres },
  courbe: { composant: PanneauCourbe, creer: creerPanneauCourbe },
  anneau: { composant: PanneauAnneau, creer: creerPanneauAnneau },
}
