/**
 * Recolorer un modèle déjà composé (#1375) : noyau commun, type-agnostic.
 * Une échelle (ou une palette catégorielle) change, pas les données.
 */

import { paletteCategorielleParDefaut } from '../echellesCouleur'
import type { CahierFigureSpecResolu } from '../types'
import { computeNumericColourScale } from './echelleNumerique'
import type { FigureModel } from './types'

/**
 * Recolore un modèle déjà composé (#1336) : une échelle change, pas les
 * données. Les valeurs de Couleur et la géométrie sont déjà sur les points ;
 * seule la couleur est recalculée. Null quand le chemin complet est requis
 * (plus d'échelle numérique, ou aucune valeur de Couleur).
 */
export function recolourFigure(model: FigureModel, spec: CahierFigureSpecResolu): FigureModel | null {
  // Catégoriel/référence (#1369 r18) : les points portent leur clé de catégorie ;
  // seules les teintes changent — personnalisées par clé, sinon palette par rang
  // de légende, exactement comme à la composition. Le chemin numérique reste
  // celui d'origine, inchangé.
  const sourceCouleur = spec.encodings.colour
  if (sourceCouleur && 'kind' in sourceCouleur && model.points.some((p) => p.colourKey !== undefined)) {
    const palette = paletteCategorielleParDefaut().colors
    const personnalisees = spec.colours?.categories ?? {}
    const rangDe = new Map(model.legend.entries.filter((e) => e.key !== 'series').map((e, i) => [e.key, i]))
    const couleurDe = (key: string) => personnalisees[key] ?? palette[(rangDe.get(key) ?? 0) % Math.max(1, palette.length)]
    const points = model.points.map((point) => (point.colourKey ? { ...point, fill: couleurDe(point.colourKey) } : point))
    const entries = model.legend.entries.map((entree) => (entree.key === 'series' ? entree : { ...entree, color: couleurDe(entree.key) }))
    return { ...model, points, legend: { ...model.legend, entries } }
  }
  const scale = spec.colours?.scale
  const legend = model.colourLegend
  if (!scale || !legend) return null
  const values = new Map<string, number>()
  for (const point of model.points) {
    if (point.colourValue !== undefined && Number.isFinite(point.colourValue)) values.set(point.key, point.colourValue)
  }
  if (!values.size) return null
  const computed = computeNumericColourScale(values, scale, legend.title, legend.unit ?? null)
  if (!computed) return null
  const points = model.points.map((point) => {
    const fill = computed.pointColors.get(point.key)
    return fill ? { ...point, fill } : point
  })
  const entries = computed.legend.bands.map((band) => ({
    key: band.key, label: band.label, marker: 'dot' as const, color: band.color,
  }))
  return {
    ...model,
    points,
    legend: { ...model.legend, entries: entries.length ? entries : model.legend.entries },
    colourLegend: computed.legend,
  }
}
