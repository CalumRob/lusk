import type { FigureCell, FigureColourReference, FigureColourSource, FigureColourSourceChoice } from '../types'

/** La source de Couleur est le choix par territoire / par indicateur (#1539). */
export function estChoixSourceCouleur(
  source: FigureColourSource | FigureCell | undefined | null,
): source is FigureColourSourceChoice {
  return Boolean(source && 'kind' in source && (source as { kind: string }).kind === 'source')
}

/** La source de Couleur est un attribut de référence. */
export function estReferenceCouleur(
  source: FigureColourSource | FigureCell | undefined | null,
): source is FigureColourReference {
  return Boolean(source && 'kind' in source && (source as { kind: string }).kind === 'reference')
}

/**
 * Égalité canonique d'une source de figure (Cellule, attribut de référence,
 * ou choix par territoire/indicateur) : resource + coordonnées comparées nom
 * par nom (ordre des clés insensible), ou kind+attribute pour une référence,
 * ou kind+par pour un choix de source (#1539). Utilisée pour les règles de
 * cohérence (même source => garder repère/couleurs).
 */
export function memeSourceFigure(
  a: FigureColourSource | FigureCell | undefined | null,
  b: FigureColourSource | FigureCell | undefined | null,
): boolean {
  if (a === b) return true
  if (!a || !b) return false
  const aRef = estReferenceCouleur(a)
  const bRef = estReferenceCouleur(b)
  if (aRef || bRef) {
    return aRef && bRef && a.attribute === b.attribute
  }
  const aSrc = estChoixSourceCouleur(a)
  const bSrc = estChoixSourceCouleur(b)
  if (aSrc || bSrc) {
    return aSrc && bSrc && a.par === b.par
  }
  const ca = a as FigureCell
  const cb = b as FigureCell
  if (ca.resource !== cb.resource) return false
  const ka = Object.keys(ca.coordinates ?? {}).sort()
  const kb = Object.keys(cb.coordinates ?? {}).sort()
  if (ka.length !== kb.length) return false
  return ka.every((k, i) => k === kb[i] && (ca.coordinates ?? {})[k] === (cb.coordinates ?? {})[k])
}
