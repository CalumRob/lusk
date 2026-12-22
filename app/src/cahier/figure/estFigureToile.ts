/**
 * La loi unique de la « toile » d'une Figure (#1610 revue) : une Figure
 * Barres, Courbe ou Anneau n'est une toile que si sa part correspondante est
 * réellement présente — même règle pour la boîte à outils et la dimension
 * Couleurs du dialogue Présentation.
 */
import type { CahierFigureSpec } from './types'

export type FigureToileSpec = Pick<CahierFigureSpec, 'mark' | 'bars' | 'courbe' | 'anneau'>

/** La Figure porte-t-elle une toile (Barres, Courbe ou Anneau) ? */
export function estFigureToile(spec: FigureToileSpec | null | undefined): boolean {
  if (!spec) return false
  if (spec.mark === 'bar') return (spec.bars ?? null) !== null
  if (spec.mark === 'line') return (spec.courbe ?? null) !== null
  if (spec.mark === 'arc') return (spec.anneau ?? null) !== null
  return false
}
