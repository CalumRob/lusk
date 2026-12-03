/**
 * La clé unique de l'état non enregistré d'un Cahier dans l'URL.
 *
 * Aujourd'hui le fragment (`#c=…`, #1271) ; l'ancien lien Atelier la portait
 * dans la requête (`?c=…`). Le fragment et l'ancien codec partagent donc cette
 * constante au lieu de répéter `'c'`.
 */
export const CAHIER_URL_KEY = 'c'
