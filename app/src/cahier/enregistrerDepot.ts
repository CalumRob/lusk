/**
 * L'enregistrement dans le dépôt, côté client (#1279).
 *
 * Ce module n'est atteint que par le composant chargé en développement
 * (`chargerComposantDepot.ts`, branche morte en production) : aucun chemin
 * d'écriture n'entre dans le build de production. Le serveur valide le
 * Cahier reçu avec la même loi que le build avant d'écrire le fichier.
 */

import type { Cahier } from './cahier'

/** Le point d'entrée du dev server (voir `scripts/depot-publie.ts`). */
export const POINT_ENTREE_DEPOT_CLIENT = '/__lusk/depot/cahiers'

export interface ResultatDepot {
  identite: string
  chemin: string
  modele: boolean
}

export async function enregistrerDansDepot(
  cahier: Cahier,
  fetchFn: typeof fetch = fetch,
): Promise<ResultatDepot> {
  const reponse = await fetchFn(POINT_ENTREE_DEPOT_CLIENT, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(cahier),
  })
  let corps: Record<string, unknown> = {}
  try {
    corps = await reponse.json() as Record<string, unknown>
  } catch { /* un corps illisible ne change pas le verdict du statut */ }
  if (!reponse.ok) {
    const detail = typeof corps.erreur === 'string' && corps.erreur ? corps.erreur : `statut ${reponse.status}`
    throw new Error(detail)
  }
  return {
    identite: String(corps.identite ?? ''),
    chemin: String(corps.chemin ?? ''),
    modele: corps.modele === true,
  }
}
