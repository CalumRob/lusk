/**
 * Projection de la page Sources sur le catalogue v2 (#1555).
 *
 * Chaque source déclarée par un descripteur est dédoublonnée par
 * (source_id, vintage_id), et les ressources qui la citent sont libellées par
 * la table unique des libellés v2 (`contenu/libellesV2.ts`). Faits seulement :
 * aucune copie app-owned d'attribution, d'URL ou de licence.
 */
import type { Catalogue, SourceDescripteur } from '@/donnees'
import { slugifierAncre } from '@/ancres'

import { libelleRessourceV2 } from './libellesV2'

export interface RessourceSourceCatalogue {
  readonly id: string
  readonly libelle: string
}

export interface SourceCatalogue {
  readonly cle: string
  readonly ancre: string
  readonly sourceId: string
  readonly vintageId: string
  readonly attribution: string | null
  readonly url: string | null
  readonly licence: string | null
  readonly dateObservation: string | null
  readonly datePublication: string | null
  readonly ressources: readonly RessourceSourceCatalogue[]
}

/** Les sources publiées du catalogue, dédoublonnées par (source_id, vintage_id). */
export function sourcesDuCatalogue(catalogue: Catalogue): SourceCatalogue[] {
  const parCle = new Map<
    string,
    { source: SourceDescripteur; ressources: Map<string, RessourceSourceCatalogue> }
  >()
  for (const entree of catalogue.ressources) {
    const id = entree.descripteur.resource_id
    const libelle = libelleRessourceV2(id) ?? id
    for (const source of entree.descripteur.sources) {
      const cle = `${source.source_id}\u0000${source.vintage_id}`
      let groupe = parCle.get(cle)
      if (!groupe) {
        groupe = { source, ressources: new Map() }
        parCle.set(cle, groupe)
      }
      groupe.ressources.set(id, { id, libelle })
    }
  }
  return [...parCle.entries()]
    .map(([cle, { source, ressources }]) => ({
      cle,
      ancre: slugifierAncre('source', `${source.source_id}-${source.vintage_id}`),
      sourceId: source.source_id,
      vintageId: source.vintage_id,
      attribution: source.attribution,
      url: source.url,
      licence: source.license,
      dateObservation: source.observation_date,
      datePublication: source.publication_date,
      ressources: [...ressources.values()],
    }))
    .sort((a, b) =>
      (a.attribution ?? a.sourceId).localeCompare(b.attribution ?? b.sourceId, 'fr')
      || a.vintageId.localeCompare(b.vintageId, 'fr')
      || a.sourceId.localeCompare(b.sourceId, 'fr'))
}
