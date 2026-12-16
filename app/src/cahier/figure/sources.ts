/**
 * La provenance d'une Figure et la page Sources du Cahier lisent la même
 * forme : le nom producteur, sa version, ses dates. Aucun libellé de source
 * n'est écrit dans l'app.
 */

import type { CohortSource } from '@/atelier/types'
import type { AedarEvidenceSource } from '@/fiche/content/themeContent'

function morceauxSource(source: CohortSource): string[] {
  const nom = source.name.trim()
  const version = (source.version ?? source.vintageId ?? '').trim()
  const date = (source.referenceDate ?? '').trim()
  const morceaux: string[] = []
  if (nom) morceaux.push(nom)
  if (version) morceaux.push(version)
  else if (date) morceaux.push(date)
  return morceaux
}

/** Une source sur une ligne : attribution humaine puis millésime (ou date), jamais un id. */
export function sourceLigne(source: CohortSource): string {
  return morceauxSource(source).join(' ')
}

/** Les sources d'une figure en une ligne « A 2023 · B 2024 », sans attribution vide. */
export function sourcesLigne(sources: readonly CohortSource[]): string {
  return sources.map(sourceLigne).join(' · ')
}

/** La provenance d'une source sur la page Sources : « Attribution (millésime) ». */
export function sourceTexte(source: CohortSource): string {
  const nom = source.name.trim()
  const version = (source.version ?? source.vintageId ?? '').trim()
  if (nom && version) return `${nom} (${version})`
  return sourceLigne(source)
}

/** Le suffixe de `sourceTexte` après l'attribution déjà rendue comme lien. */
export function sourceTexteSuite(source: CohortSource): string {
  const nom = source.name.trim()
  const texte = sourceTexte(source)
  return nom && texte.startsWith(nom) ? texte.slice(nom.length) : texte
}

export function sourcesTexte(sources: readonly CohortSource[]): string {
  return sources.map(sourceTexte).join(' · ')
}

/** La forme attendue par l'unique tampon de source du Cahier (#1272). */
export function sourceEvidence(source: CohortSource): AedarEvidenceSource {
  const attribution = source.attribution?.trim()
  const nom = source.name.trim()
  let credit: string | null
  if (attribution) credit = attribution !== nom ? attribution : null
  else credit = source.licence ?? null
  return {
    label: source.name,
    version: source.version ?? source.vintageId ?? '',
    url: source.url ?? '',
    credit,
    ...(source.sourceId ? { sourceId: source.sourceId } : {}),
    ...(source.licence ? { licence: source.licence } : {}),
    ...(source.referenceDate ? { referenceDate: source.referenceDate } : {}),
    ...(source.publicationDate ? { publicationDate: source.publicationDate } : {}),
  }
}
