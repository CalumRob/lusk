/**
 * Passage des sources servies par l'acquisition des Cellules (`CohortSource`)
 * aux formes de provenance du Cahier (#1505). Une seule traduction, partagée
 * par les faits des pages 2/3 et les lectures AEDAR ; le nom lecteur reste
 * l'attribution du descripteur, jamais l'identifiant technique.
 */
import type { CohortSource } from '@/cellules/types'
import { uniqueSources } from './sourceRegister'
import type { FactProvenance } from './territoryFacts'

export function provenanceDepuisCohorte(source: CohortSource): FactProvenance {
  return {
    sourceId: source.sourceId ?? null,
    source: source.name,
    version: source.version ?? source.vintageId ?? '',
    referenceDate: source.referenceDate ?? null,
    publicationDate: source.publicationDate ?? null,
    licence: source.licence ?? null,
    url: source.url ?? null,
  }
}

export function provenancesDepuisCohorte(sources: readonly CohortSource[]): FactProvenance[] {
  return uniqueSources(sources.map(provenanceDepuisCohorte))
}
