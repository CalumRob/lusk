/**
 * La ligne de provenance d'une Figure et la page Sources du Cahier lisent la
 * même forme : le nom producteur, sa version, ses dates. Aucun libellé de
 * source n'est écrit dans l'app.
 */

import type { CohortSource } from '@/atelier/types'

export function sourceTexte(source: CohortSource): string {
  const version = source.version ?? source.vintageId
  return version ? `${source.name} (${version})` : source.name
}

export function sourcesTexte(sources: readonly CohortSource[]): string {
  return sources.map(sourceTexte).join(' · ')
}
