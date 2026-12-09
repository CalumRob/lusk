/**
 * Le brouillon de la toile de Barres (#1369) : les mutations que l'auteur
 * fait (ajouter, empiler, retirer, déplacer, rattacher) et le verrou d'unité.
 *
 * Fonctions pures sur la part Barres de la spec : la toile les lit, les tests
 * les couvrent, et rien n'est réécrit ailleurs.
 */

import { celluleUnit, resourceForCell } from '@/atelier/celluleLabels'
import type { DiscoveryResource } from '@/atelier/types'

import { figureUniteDifferenteLabel, figureUniteInconnueLabel } from '../../content'
import type { FigureBarSegment, FigureBarsSpec, FigureTerritoryBinding } from './types'
import type { FigureCell } from '../types'

/** Un changement de la part Barres depuis la boîte à outils ; `repere: null` le retire. */
export type ChangementBarres = Partial<Omit<FigureBarsSpec, 'repere'>> & {
  repere?: FigureBarsSpec['repere'] | null
}

/** Applique un changement de la boîte à outils à la part Barres. */
export function changerBarres(spec: FigureBarsSpec, change: ChangementBarres): FigureBarsSpec {
  const { repere, ...reste } = change
  const next: FigureBarsSpec = { ...spec, ...reste }
  if ('repere' in change) {
    if (repere) next.repere = repere
    else delete next.repere
  }
  return next
}

/**
 * La valeur d'une ligne de repère qui vient d'être allumée : le milieu de
 * l'axe, à deux chiffres significatifs. Un point de départ que l'auteur
 * remplace, jamais une statistique des données (ADR-0053).
 */
export function repereParDefaut(axe: { minimum: number; maximum: number } | null): number {
  if (!axe) return 1
  const milieu = (axe.minimum + axe.maximum) / 2
  return Number.isFinite(milieu) && milieu !== 0 ? Number(milieu.toPrecision(2)) : 1
}

/** La part Barres d'une nouvelle Figure : vide, en colonnes, dans l'ordre de l'auteur. */
export function barresVides(): FigureBarsSpec {
  return { bars: [], orientation: 'colonnes', sort: 'manuel', percentScale: false, nameSource: 'cellule', colourSource: 'cellule' }
}

/** Le segment par défaut d'une Cellule : le territoire du Cahier. */
export function segmentDe(cell: FigureCell): FigureBarSegment {
  return { cell, territory: { kind: 'cahier' } }
}

/** Ajoute une barre à la fin de l'axe. */
export function ajouterBarre(spec: FigureBarsSpec, segment: FigureBarSegment): FigureBarsSpec {
  return { ...spec, bars: [...spec.bars, { segments: [segment] }] }
}

/** Empile un segment sur une barre existante. */
export function empilerSegment(spec: FigureBarsSpec, barIndex: number, segment: FigureBarSegment): FigureBarsSpec {
  if (!spec.bars[barIndex]) return spec
  return {
    ...spec,
    bars: spec.bars.map((barre, index) => (index === barIndex ? { segments: [...barre.segments, segment] } : barre)),
  }
}

/** Retire un segment ; retirer le dernier retire la barre. */
export function retirerSegment(spec: FigureBarsSpec, barIndex: number, segmentIndex: number): FigureBarsSpec {
  if (!spec.bars[barIndex]) return spec
  const bars = spec.bars
    .map((barre, index) => (index === barIndex ? { segments: barre.segments.filter((_, j) => j !== segmentIndex) } : barre))
    .filter((barre) => barre.segments.length > 0)
  return { ...spec, bars }
}

/** Déplace une barre (la poignée de glisser-déposer). */
export function deplacerBarre(spec: FigureBarsSpec, from: number, to: number): FigureBarsSpec {
  if (from === to || !spec.bars[from] || !spec.bars[to]) return spec
  const bars = [...spec.bars]
  const [barre] = bars.splice(from, 1)
  bars.splice(to, 0, barre!)
  return { ...spec, bars }
}

/** Fixe le territoire d'un segment (Cahier ou territoire choisi). */
export function definirTerritoire(
  spec: FigureBarsSpec,
  barIndex: number,
  segmentIndex: number,
  territory: FigureTerritoryBinding,
): FigureBarsSpec {
  return {
    ...spec,
    bars: spec.bars.map((barre, index) => (index === barIndex
      ? { segments: barre.segments.map((segment, j) => (j === segmentIndex ? { ...segment, territory } : segment)) }
      : barre)),
  }
}

/** L'unité verrouillée : celle du premier segment de la première barre. */
export function uniteVerrouillee(
  spec: FigureBarsSpec | null | undefined,
  discovery: readonly DiscoveryResource[],
): string | null {
  const premier = spec?.bars[0]?.segments[0]
  if (!premier) return null
  return celluleUnit(resourceForCell(discovery, premier.cell.resource), premier.cell)
}

/**
 * La raison d'un indicateur grisé : une autre unité que celle de la première
 * barre, ou aucune unité déclarée. Le verrou lit la découverte, jamais la
 * valeur lue : une unité inconnue ne le contourne pas.
 */
export function raisonUniteDifferente(verrouillee: string | null, unite: string | null): string | null {
  if (!unite) return figureUniteInconnueLabel(verrouillee)
  if (!verrouillee || unite === verrouillee) return null
  return figureUniteDifferenteLabel(verrouillee)
}

/** L'unité d'un indicateur à son point par défaut (ce que la liste montre). */
export function uniteIndicateur(
  resource: DiscoveryResource | undefined,
  resourceId: string,
  defaultPoint: Record<string, string> | null | undefined,
): string | null {
  if (!resource) return null
  return celluleUnit(resource, { resource: resourceId, coordinates: defaultPoint ?? {} })
}
