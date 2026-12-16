/**
 * Identité producteur d'une Cellule (CONTEXT.md « Cellule ») : la ressource
 * et toutes ses coordonnées déclarées, jamais un libellé. Partagée par
 * l'Atelier, la carte et l'acquisition des Cellules.
 */

export interface CellRef {
  resource: string
  coordinates: Record<string, string>
}

/**
 * Stable identity of a Cellule's publication. A Cellule bound twice — in two
 * figures, or as an x and a Formule operand — has one key, so it is acquired
 * once and reused. Coordinates are sorted so key order in the link is irrelevant.
 */
export function cellKey(ref: CellRef): string {
  const axes = Object.keys(ref.coordinates).sort()
  return JSON.stringify([ref.resource, axes.map((axis) => [axis, ref.coordinates[axis]])])
}
