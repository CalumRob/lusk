/**
 * The choropleth fill expression (#1506; the legacy v1 joins of MapExplorer and
 * the indicator pages retired with #1507). Pure: thresholds + colours in, a
 * MapLibre step expression over the feature's `valeur` out, with a null guard
 * falling back to the neutral no-data colour.
 */
import type { ExpressionSpecification } from 'maplibre-gl'

import { COULEUR_NEUTRE } from './couleurs'

/** The MapLibre paint expression for a choropleth fill (step + null guard). */
export type ExpressionCouleurs = ExpressionSpecification

/**
 * The choropleth fill expression: `step` over the feature's `valeur`, with a
 * null/missing guard falling back to the neutral no-data color. Empty breaks
 * (no data at all) collapse to the neutral fill — the honest empty map.
 */
export function expressionCouleurs(seuils: readonly number[], couleurs: readonly string[]): ExpressionCouleurs {
  if (couleurs.length < 2) throw new RangeError('Il faut au moins 2 couleurs pour une choroplèthe')
  const [couleurBase, ...autres] = couleurs
  const step: unknown[] = ['step', ['get', 'valeur'], couleurBase]
  for (let i = 0; i < seuils.length; i++) {
    step.push(seuils[i], autres[i] ?? couleurBase)
  }
  return [
    'case',
    ['all', ['has', 'valeur'], ['!=', ['get', 'valeur'], null]],
    step,
    COULEUR_NEUTRE,
  ] as unknown as ExpressionCouleurs
}
