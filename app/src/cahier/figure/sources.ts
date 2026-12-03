/**
 * La provenance d'une Figure et la page Sources du Cahier lisent la même
 * forme : le nom producteur, sa version, ses dates. Aucun libellé de source
 * n'est écrit dans l'app.
 */

import type { CohortSource } from '@/atelier/types'
import type { AedarEvidenceSource } from '@/fiche/content/themeContent'

export function sourceTexte(source: CohortSource): string {
  const version = source.version ?? source.vintageId
  return version ? `${source.name} (${version})` : source.name
}

export function sourcesTexte(sources: readonly CohortSource[]): string {
  return sources.map(sourceTexte).join(' · ')
}

/** La forme attendue par l'unique tampon de source du Cahier (#1272). */
export function sourceEvidence(source: CohortSource): AedarEvidenceSource {
  return {
    label: source.name,
    version: source.version ?? source.vintageId ?? '',
    url: source.url ?? '',
    credit: source.attribution ?? source.licence ?? null,
    ...(source.sourceId ? { sourceId: source.sourceId } : {}),
    ...(source.licence ? { licence: source.licence } : {}),
    ...(source.referenceDate ? { referenceDate: source.referenceDate } : {}),
    ...(source.publicationDate ? { publicationDate: source.publicationDate } : {}),
  }
}
