/**
 * Le tri d'éléments par valeur partagé par les marques (#1575) : « manuel »
 * garde l'ordre écrit ; « descendant » / « ascendant » trient sur la clé,
 * les absents (clé nulle) toujours en dernier, égalités dans l'ordre écrit.
 */

export const FIGURE_SORTS = ['manuel', 'descendant', 'ascendant'] as const
export type FigureSort = (typeof FIGURE_SORTS)[number]

export interface ElementTrie<T> {
  element: T
  /** La clé numérique de tri, ou null quand l'élément est absent (toujours dernier). */
  cle: number | null
  /** La place écrite d'origine (départage stable). */
  sourceIndex: number
}

export function trierParValeur<T>(elements: readonly ElementTrie<T>[], sort: FigureSort): T[] {
  if (sort === 'manuel') return elements.map(({ element }) => element)
  const direction = sort === 'descendant' ? -1 : 1
  return [...elements]
    .sort((a, b) => {
      if ((a.cle === null) !== (b.cle === null)) return a.cle === null ? 1 : -1
      if (a.cle === null || b.cle === null) return a.sourceIndex - b.sourceIndex
      return (a.cle - b.cle) * direction || a.sourceIndex - b.sourceIndex
    })
    .map(({ element }) => element)
}
