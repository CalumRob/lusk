/**
 * Vocabulaire de recherche app-owned, jamais un fait.
 *
 * Le producteur nomme ses valeurs ; quelques clés restent des codes (le sexe
 * publié « F » / « M »). Ce fichier est la seule liste de mots que l'application
 * ajoute pour que le lecteur trouve ce qu'il veut dire. Il ne remplace ni ne
 * contredit un intitulé producteur, et n'entre jamais dans un fait publié.
 */

export const CELLULE_SEARCH_SYNONYMS: Readonly<Record<string, string>> = {
  F: 'femme femmes féminin feminine',
  M: 'homme hommes masculin masculine',
}
