/**
 * The fiche's shared tab/type vocabulary.
 *
 * The theme tabs and their icons retired with the v1 theme pages (#1507).
 * The theme labels remain app-owned presentation used by the Cahier/Atelier
 * groupings; the kept tab colours and icons live in `contenu/themes/`.
 */

import type { TerritoireType, Theme } from '@/payload/types'

/** The theme labels (canonical order lives in the payload types).
 *  #408 : « Programmes et subventions » est le sixième thème — le libellé
 *  officiel du jeu de données, jamais « Programmes & financements ».
 *  #827 : ces libellés sont du contenu d'affichage app-owned ; le producteur
 *  garde l'identité du thème et ses faits, jamais la copie de l'onglet. */
export const NOMS_THEMES: Record<Theme, string> = {
  mobilite: 'Mobilité',
  demographie: 'Démographie',
  habitat: 'Habitat',
  economie: 'Économie',
  milieux: 'Milieux',
  programmes: 'Programmes et subventions',
}

/** The fiche's default tab when no theme is requested (theme= omitted). */
export const THEME_DEFAUT: Theme = 'programmes'

/** The territory types' French labels (the fiche's type chip). */
export const NOMS_TYPES: Record<TerritoireType, string> = {
  commune: 'Commune',
  epci: 'EPCI',
  departement: 'Département',
  region: 'Région',
}

/** The data-list page for each type (the fiche's breadcrumb last step). */
export const LIENS_LISTES: Record<
  TerritoireType,
  { nom: string; chemin: string } | null
> = {
  commune: { nom: 'Les communes', chemin: '/communes' },
  epci: { nom: 'Les EPCI', chemin: '/epcis' },
  departement: { nom: 'Les départements', chemin: '/departements' },
  region: null, // la région n'a pas de page liste
}
