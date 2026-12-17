/**
 * Contenu lecteur de la page Sources (#1555, #1366, ADR-0053).
 *
 * La page ne porte aucun fait de source : attribution, URL publique, licence,
 * millésime, dates et ressources consommatrices viennent tous du catalogue v2
 * par la couche de données. Ce fichier ne possède que la présentation stable —
 * titre, introduction, titres de section et libellés d'interface.
 */

export const SOURCES_PAGE = {
  titre: 'Sources',
  intro: 'Les sources utilisées par Lusk : attribution, licence, millésime, dates et ressources déclarées.',
  chargement: 'Chargement des sources',
  erreur: 'Impossible de charger les sources.',
  reessayer: 'Réessayer',
  eyebrow: 'Source publiée',
  attributionManquante: 'Attribution non renseignée',
  licence: 'Licence',
  millesime: 'Millésime',
  dateObservation: 'Date d’observation',
  datePublication: 'Date de publication',
  lienJeu: 'Voir le jeu de données',
  ressources: 'Ressources publiées qui l’utilisent',
  nonRenseigne: '—',
} as const

/**
 * Noms lecteur des codes de licence publiés. Tout code inconnu reste rendu tel
 * quel : la page n'invente jamais un nom de licence.
 */
const LICENCES: Readonly<Record<string, string>> = {
  lov2: 'Licence Ouverte 2.0',
  odbl: 'ODbL',
}

/** La mention de copyright portée par l'attribution, quand elle en porte une. */
function mentionCopyright(attribution: string | null): string | null {
  if (!attribution) return null
  return attribution
    .split(',')
    .map((part) => part.trim())
    .find((part) => part.startsWith('©')) ?? null
}

export function formaterLicenceSource(code: string | null, attribution: string | null = null): string {
  if (!code) return SOURCES_PAGE.nonRenseigne
  const base = LICENCES[code] ?? code
  const mention = mentionCopyright(attribution)
  return mention ? `${base} — ${mention}` : base
}
