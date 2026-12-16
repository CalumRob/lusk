import type { FigureCell, FigureColourReference, FigureColourSource } from '../types'

/**
 * Égalité canonique d'une source de figure (Cellule ou attribut de référence) :
 * resource + coordonnées comparées nom par nom (ordre des clés insensible),
 * ou kind+attribute pour une référence. Utilisée pour les règles de cohérence
 * (même Cellule => garder repère/couleurs).
 */
export function memeSourceFigure(
  a: FigureColourSource | FigureCell | undefined | null,
  b: FigureColourSource | FigureCell | undefined | null,
): boolean {
  if (a === b) return true
  if (!a || !b) return false
  const aRef = 'kind' in a && (a as FigureColourReference).kind === 'reference'
  const bRef = 'kind' in b && (b as FigureColourReference).kind === 'reference'
  if (aRef || bRef) {
    return aRef && bRef && (a as FigureColourReference).attribute === (b as FigureColourReference).attribute
  }
  const ca = a as FigureCell
  const cb = b as FigureCell
  if (ca.resource !== cb.resource) return false
  const ka = Object.keys(ca.coordinates ?? {}).sort()
  const kb = Object.keys(cb.coordinates ?? {}).sort()
  if (ka.length !== kb.length) return false
  return ka.every((k, i) => k === kb[i] && (ca.coordinates ?? {})[k] === (cb.coordinates ?? {})[k])
}
