/**
 * Primitives de recherche pour le choix des données (Atelier, #1272/#1327).
 *
 * Le classement/résolution complète de Cellules n'est plus utilisé par le
 * produit ; le DataChooser filtre la liste sur les noms et les valeurs de
 * détail via ces primitives partagées.
 */
export const fold = (text: string): string =>
  text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLocaleLowerCase('fr-FR')
    .replace(/['’']/g, ' ')

export const words = (text: string): string[] =>
  fold(text).split(/[^a-z0-9<+]+/).filter((word) => word.length > 0)

/** Un jeton numérique ne s'adresse qu'à un mot numérique exact (2015 ≠ 15). */
function tokenHits(token: string, hay: readonly string[]): boolean {
  return hay.some((word) => (/^\d+$/u.test(token) ? word === token : word.startsWith(token)))
}

/** Tous les jetons de la requête doivent matcher un mot du texte. */
export function matchesText(query: string, text: string): boolean {
  const tokens = words(query)
  if (!tokens.length) return true
  const hay = words(text)
  return tokens.every((token) => tokenHits(token, hay))
}
