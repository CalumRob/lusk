/**
 * La recherche de Cellule de l'Atelier (#1081, #1272).
 *
 * Une recherche rend des Cellules **entièrement adressées** : une ressource
 * plus une valeur pour chacune de ses coordonnées déclarées. Un choix est donc
 * un nombre par territoire, sans désambiguïsation manuelle.
 *
 * Le classement lit la découverte producteur — intitulés de ressource, de
 * coordonnée et de valeur — et n'ajoute que le vocabulaire app-owned de
 * `celluleLabels`. Aucun libellé métier, aucun synonyme de fait ici.
 */

import { LIBELLES_SEXE } from '@/payload/types'
import { celluleLabel } from '@/atelier/celluleLabels'
import { niveauAutorise, type FigureDiscoveryResource } from './discovery'
import type { FigureLevel } from './types'

export interface CelluleCandidate {
  resource: string
  /** L'intitulé producteur de la ressource. */
  label: string
  /** Toutes les coordonnées déclarées, dans l'ordre producteur. */
  coordinates: Record<string, string>
  /** L'intitulé producteur de chaque valeur, dans le même ordre. */
  coordinateLabels: readonly string[]
  unit: string | null
  /** Plus grand est plus pertinent ; jamais montré au lecteur. */
  score: number
}

export interface SearchOptions {
  level?: FigureLevel
  limit?: number
}

/** Poids de classement, nommés : un changement se lit ici, pas dans une formule. */
const SCORE_RESOURCE_HIT = 3
const SCORE_VALUE_WHOLE_WORD = 2
const SCORE_VALUE_PREFIX = 1
const SCORE_AXIS_CHOSEN = 2
const SCORE_TOKEN_CONSUMED = 2
const SCORE_TOKEN_UNMATCHED = -4
const SCORE_DEFAULT_POINT_AXIS = 2

export const fold = (text: string): string =>
  text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLocaleLowerCase('fr-FR')
    .replace(/[’']/g, ' ')

export const words = (text: string): string[] =>
  fold(text).split(/[^a-z0-9<+]+/).filter((word) => word.length > 0)

/** Un jeton numérique ne s'adresse qu'à un mot numérique exact (2015 ≠ 15). */
function tokenHits(token: string, hay: readonly string[]): boolean {
  return hay.some((word) => (/^\d+$/u.test(token) ? word === token : word.startsWith(token)))
}

function valueWords(resource: FigureDiscoveryResource, coordinateName: string, value: string): string[] {
  const coordinateValue = resource.cellule?.coordinates
    .find((coordinate) => coordinate.name === coordinateName)?.values
    .find((candidate) => candidate.value === value)
  // The sex labels are the one INSEE convention owner's; scoped to `sex` only.
  const sexe = coordinateName === 'sex' && (value === 'F' || value === 'M') ? LIBELLES_SEXE[value] : ''
  return words(`${coordinateValue?.label ?? ''} ${value} ${sexe}`)
}

interface AxisChoice {
  value: string
  score: number
}

/**
 * Le meilleur représentant de chaque coordonnée pour les jetons de la requête.
 * Une coordonnée sans jeton n'est pas choisie : toutes ses valeurs restent
 * possibles et sont départagées par le point par défaut producteur.
 */
function axisChoices(
  resource: FigureDiscoveryResource,
  tokens: readonly string[],
  consumed: Set<string>,
): Map<string, AxisChoice> {
  const choices = new Map<string, AxisChoice>()
  for (const coordinate of resource.cellule?.coordinates ?? []) {
    let best: AxisChoice | null = null
    for (const value of coordinate.values) {
      const hay = valueWords(resource, coordinate.name, value.value)
      let score = 0
      for (const token of tokens) {
        if (hay.includes(token)) score += SCORE_VALUE_WHOLE_WORD
        else if (tokenHits(token, hay)) score += SCORE_VALUE_PREFIX
      }
      if (score > 0 && (!best || score > best.score)) best = { value: value.value, score }
    }
    if (!best) continue
    choices.set(coordinate.name, best)
    for (const token of tokens) {
      if (tokenHits(token, valueWords(resource, coordinate.name, best.value))) consumed.add(token)
    }
  }
  return choices
}

/** Les combinaisons déclarées, jamais inventées. */
function declaredCombinations(resource: FigureDiscoveryResource): readonly Record<string, string>[] {
  const cellule = resource.cellule
  if (!cellule) return []
  if (cellule.valid_combinations?.length) return cellule.valid_combinations
  if (cellule.default_point) return [cellule.default_point]
  return cellule.coordinates.length === 0 ? [{}] : []
}

/**
 * Une coordonnée déclarée mais absente de toutes les combinaisons est
 * orthogonale aux autres (l'univers TYPEQU de l'AEDAR) : sa valeur est choisie
 * séparément, puis mergeée pour que l'adresse reste complète. Une coordonnée
 * contrainte par les combinaisons doit, elle, correspondre exactement.
 */
function completeAddress(
  resource: FigureDiscoveryResource,
  combination: Record<string, string>,
  choices: ReadonlyMap<string, AxisChoice>,
): Record<string, string> | null {
  const coordinates = resource.cellule?.coordinates ?? []
  const constrained = new Set(declaredCombinations(resource).flatMap((entry) => Object.keys(entry)))
  const address: Record<string, string> = { ...combination }
  for (const coordinate of coordinates) {
    if (coordinate.name in address) continue
    const chosen = choices.get(coordinate.name)?.value
      ?? resource.cellule?.default_point?.[coordinate.name]
      ?? coordinate.values[0]?.value
    if (!chosen) return null
    if (constrained.has(coordinate.name)) return null
    address[coordinate.name] = chosen
  }
  return address
}

function defaultScore(
  resource: FigureDiscoveryResource,
  combination: Record<string, string>,
): number {
  const point = resource.cellule?.default_point
  if (!point) return 0
  let score = 0
  for (const [axis, value] of Object.entries(point)) {
    if (combination[axis] === value) score += SCORE_DEFAULT_POINT_AXIS
  }
  return score
}

/**
 * Classement : intitulés de ressource, puis valeurs de coordonnées ; une
 * combinaison qui reprend les choix de la requête et le point par défaut
 * producteur passe devant. Une requête sans aucun jeton reconnu ne rend rien.
 */
export function searchCellules(
  discovery: readonly FigureDiscoveryResource[],
  query: string,
  options: SearchOptions = {},
): CelluleCandidate[] {
  const tokens = words(query)
  if (!tokens.length) return []
  const limit = options.limit ?? 8
  const candidates: CelluleCandidate[] = []

  for (const resource of discovery) {
    if (!resource.cellule) continue
    if (options.level && !niveauAutorise(resource, options.level)) continue
    const consumed = new Set<string>()
    const labelWords = words(`${resource.label} ${resource.resource_id.replace(/_/gu, ' ')}`)
    let score = 0
    for (const token of tokens) {
      if (!tokenHits(token, labelWords)) continue
      score += SCORE_RESOURCE_HIT
      consumed.add(token)
    }
    const choices = axisChoices(resource, tokens, consumed)
    if (!consumed.size) continue
    score += choices.size * SCORE_AXIS_CHOSEN + consumed.size * SCORE_TOKEN_CONSUMED +
      (tokens.length - consumed.size) * SCORE_TOKEN_UNMATCHED
    if (score <= 0) continue

    const constrained = new Set(declaredCombinations(resource).flatMap((entry) => Object.keys(entry)))
    const combinations = declaredCombinations(resource).filter((combination) =>
      [...choices].every(([axis, choice]) => !constrained.has(axis) || combination[axis] === choice.value))
    if (!combinations.length) continue
    const ranked = [...combinations].sort((left, right) =>
      defaultScore(resource, right) - defaultScore(resource, left))
    for (const combination of ranked.slice(0, 2)) {
      const coordinates = completeAddress(resource, combination, choices)
      if (!coordinates) continue
      const label = celluleLabel(resource, { resource: resource.resource_id, coordinates })
      candidates.push({
        resource: resource.resource_id,
        label: label.resourceLabel,
        coordinates,
        coordinateLabels: label.coordinateLabels,
        unit: label.unit,
        score: score + defaultScore(resource, combination),
      })
    }
  }

  return candidates
    .sort((left, right) => right.score - left.score ||
      left.label.localeCompare(right.label, 'fr'))
    .slice(0, limit)
}
