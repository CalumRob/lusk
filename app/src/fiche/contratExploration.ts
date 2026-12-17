/**
 * Le contrat de lien vers la fiche d'identité (#505).
 *
 * La passarelle fiche ↔ Page d'indicateur et ses routes sont retirées avec
 * l'API v1 (#1507). Ce module ne conserve que la couture encore consommée :
 * le retour vers la fiche d'un territoire, en préservant le thème actif dans
 * la query quand il y en a un — jamais un aller sans retour.
 */

import type { TerritoireType } from '@/payload/types'

/** Le paramètre de query qui préserve le thème actif sur le retour vers la fiche. */
export const PARAM_THEME = 'theme'

/** La référence minimale d'un territoire pour construire un lien de la couture. */
export interface RefTerritoire {
  territoire: string
  type: TerritoireType
}

/**
 * Le constructeur fiche : le chemin canonique de la fiche d'un territoire,
 * avec le thème actif préservé dans la query quand il en a un.
 */
export function lienFiche(territoire: RefTerritoire, theme?: string): string {
  const chemin = `/territoire/${territoire.type}/${territoire.territoire}`
  return theme === undefined ? chemin : `${chemin}?${PARAM_THEME}=${theme}`
}
