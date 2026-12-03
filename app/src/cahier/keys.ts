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

/**
 * L'entrée Sommaire de la partie Sources (#1285).
 *
 * Ce n'est pas une Page du Cahier ; c'est une sélection possible du même
 * sommaire, portée par `p=` et par l'ancre `#sources`.
 */
export const CAHIER_SOURCES_ENTRY_ID = 'sources'
