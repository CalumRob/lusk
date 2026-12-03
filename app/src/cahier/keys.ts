/**
 * La clé unique de l'état non enregistré d'un Cahier dans l'URL.
 *
 * Aujourd'hui le fragment (`#c=…`, #1271) ; l'ancien lien Atelier la portait
 * dans la requête (`?c=…`). Le fragment et l'ancien codec partagent donc cette
 * constante au lieu de répéter `'c'`.
 */
export const CAHIER_URL_KEY = 'c'

/**
 * La Page affichée, à côté du Cahier dans le même fragment (#1285).
 *
 * Elle suit l'identité stable de la Page, jamais son rang : réordonner ne
 * change donc pas le lien partagé. `sources` désigne la partie Sources.
 */
export const CAHIER_PAGE_URL_KEY = 'p'

/** La cible à atteindre dans la Page affichée (ancre interne, #1286). */
export const CAHIER_ANCHOR_URL_KEY = 'a'

/**
 * L'entrée Sommaire de la partie Sources (#1285).
 *
 * Ce n'est pas une Page du Cahier ; c'est une sélection possible du même
 * sommaire, portée par `p=` et par l'ancre `#sources`.
 */
export const CAHIER_SOURCES_ENTRY_ID = 'sources'

/**
 * Les préfixes d'ancre du Cahier, définis une seule fois (#1286).
 *
 * Une Page s'ancre `figure-<page-key>` (la page 1 fait exception, voir
 * `CAHIER_ANCRES_PAGES_SPECIALES`), une section `section-<section-key>`.
 */
export const CAHIER_FIGURE_PREFIX = 'figure-'
export const CAHIER_SECTION_PREFIX = 'section-'

/**
 * La clé de la page 1 de Mobilité dans `GRAMMAIRE_SOUS_GROUPES_FICHE.mobilite`.
 *
 * L'ancre de cette Page est le `figure-lecture` historique, pas
 * `figure-<clé>` : le spine la nomme ainsi (#1008). La correspondance unique
 * vit dans `pageFragment.ts`, qui référence cette clé du `ficheGrammar`.
 */
export const CAHIER_PAGE_ACCES_AUX_SERVICES = 'acces-aux-services'
