/**
 * Le déplacement d'un élément dans une liste ordonnée (#1074, réutilisé par
 * les Pages, les Rangées et les Blocs en #1273).
 *
 * Deux opérations seulement : insérer avant un index (le geste de dépôt dans
 * une liste), et « déposer sur un élément », qui place après l'élément visé
 * quand on descend et avant lui quand on monte — la seule convention de dépôt
 * sur un élément, partagée par les Pages, les Rangées et les Blocs. Aucun
 * appelant ne précompense un index lui-même.
 */

/** Le nouvel ordre, ou la même liste quand rien ne bouge. */
export function deplacerElement<T>(
  elements: readonly T[],
  depuis: number,
  avantIndex: number,
): readonly T[] {
  if (depuis < 0 || depuis >= elements.length) return elements
  if (avantIndex < 0 || avantIndex > elements.length) return elements
  const cible = avantIndex > depuis ? avantIndex - 1 : avantIndex
  if (cible === depuis) return elements
  const suivants = [...elements]
  const [deplace] = suivants.splice(depuis, 1)
  suivants.splice(cible, 0, deplace!)
  return suivants
}

/** Le déplacement d'un cran, borné aux extrémités. */
export function deplacerElementParDelta<T>(
  elements: readonly T[],
  depuis: number,
  delta: -1 | 1,
): readonly T[] {
  const cible = depuis + delta
  if (depuis < 0 || depuis >= elements.length || cible < 0 || cible >= elements.length) return elements
  return deplacerElement(elements, depuis, delta < 0 ? cible : cible + 1)
}

/**
 * Dépose l'élément `depuis` sur l'élément `cible` : après lui quand on descend,
 * avant lui quand on monte. C'est la convention unique de « déposer sur ».
 */
export function deplacerSurElement<T>(
  elements: readonly T[],
  depuis: number,
  cible: number,
): readonly T[] {
  if (depuis < 0 || depuis >= elements.length) return elements
  if (cible < 0 || cible >= elements.length) return elements
  if (depuis === cible) return elements
  return deplacerElement(elements, depuis, cible + (depuis < cible ? 1 : 0))
}

/** Le côté du marqueur de dépôt sur un élément : après en descendant, avant en montant. */
export function coteSurElement(depuis: number, cible: number): 'avant' | 'apres' {
  return depuis < cible ? 'apres' : 'avant'
}
