/**
 * Le déplacement d'un élément dans une liste ordonnée (#1074, réutilisé par
 * les Pages, les Rangées et les Blocs en #1273).
 *
 * Une seule opération : retirer l'élément de son rang et le réinsérer avant
 * l'index visé, en corrigeant l'index quand la cible se trouve après la
 * source. Les appels de glisser-déposer, de flèches clavier et de
 * Monter/Descendre passent tous par ici ; aucun ne recopie une seconde
 * implémentation de `splice`.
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
