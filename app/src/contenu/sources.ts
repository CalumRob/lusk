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
  intro: 'Les sources publiées par le catalogue de Lusk : attribution, licence, millésime, dates et ressources qui les déclarent.',
  chargement: 'Chargement des sources',
  erreur: 'Impossible de charger les sources.',
  reessayer: 'Réessayer',
  eyebrow: 'Source publiée',
  licence: 'Licence',
  millesime: 'Millésime',
  dateObservation: 'Date d’observation',
  datePublication: 'Date de publication',
  lienJeu: 'Voir le jeu de données',
  ressources: 'Ressources publiées qui l’utilisent',
  aucuneRessource: 'Aucune ressource publiée n’utilise cette source.',
  nonRenseigne: '—',
} as const

/**
 * Noms lecteur des codes de licence publiés par le catalogue. Tout code inconnu
 * reste rendu tel quel : la page n'invente jamais un nom de licence.
 */
const LICENCES: Readonly<Record<string, string>> = {
  lov2: 'Licence Ouverte 2.0',
  odbl: 'ODbL',
}

export function formaterLicenceSource(code: string | null): string {
  if (!code) return SOURCES_PAGE.nonRenseigne
  return LICENCES[code] ?? code
}
