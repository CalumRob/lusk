/**
 * La grammaire d'une Figure (#1272, découpée en #1375) : le dispatch par type
 * et la façade publique.
 *
 * Le noyau commun (types du modèle, index des cohortes, échelle numérique,
 * recoloration, sources servies) vit sous `core/` ; chaque type de Figure
 * compose dans son module (`nuage/`, `barres/`). Ce fichier ne fait qu'aiguiller
 * vers le bon compositeur — aucune règle propre à un type n'y vit — et
 * ré-exporte le noyau pour que les imports existants continuent de fonctionner.
 * Fonction pure, testée depuis ses entrées : aucun fait n'est inventé ici, une
 * valeur absente ou masquée est comptée « non tracée », jamais tracée comme zéro.
 */

import type { AdmittedCohort, CohortSource } from '@/atelier/types'
import { declaredSourceFrom, sourceIdentity, uniqueSources } from '@/fiche/content/sourceRegister'
import type { ThemeMetadata } from '@/payload/types'

import { composeFigureBarres, sourcesDesBarres } from './barres/modele'
import { cellulesLiees, sourcesOfReads } from './core/cohortes'
import { lecturesFiltre, niveauxMembresFiltre } from './core/filtre'
import type { ComposeFigureInput, FigureModel } from './core/types'
import { composeFigureCourbe, sourcesDesCourbes } from './courbe/modele'
import type { FigureDiscoveryResource } from './discovery'
import { composeFigureNuage } from './nuage/modele'
import type { CahierFigureSpec } from './types'

export { cellulesLiees, indexCohorts } from './core/cohortes'
export type { CohortIndexMap } from './core/cohortes'
export type {
  ComposeFigureInput, FigureAxis, FigureColourBand, FigureColourLegend, FigureLegendEntry,
  FigureModel, FigureNonTracee, FigurePoint, FigureTerritory,
} from './core/types'
export {
  classBounds, couleurAuRang, computeNumericColourScale, echelleNumerique,
} from './core/echelleNumerique'
export type { EchelleNumerique, FigureColourScaleComputation } from './core/echelleNumerique'
export { recolourFigure } from './core/recolour'
export { lignesInfobulleNuage } from './nuage/infobulle'
export type { LigneInfobulleNuage } from './nuage/infobulle'

/**
 * Compose le modèle d'une Figure. Le Préréglage n'est pas lu : seuls les
 * `mark` et `encodings` décident du rendu, ce qui garde les Préréglages en
 * données au-dessus de la grammaire.
 */
export function composeFigure(input: ComposeFigureInput): FigureModel {
  // Un seul point de dispatch par type de Figure : la composition Barres vit
  // dans son module (#1369), celle du Nuage dans le sien (#1375), celle de la
  // Courbe dans `courbe/` (#1471).
  if (input.spec.mark === 'bar' && input.spec.bars) return composeFigureBarres(input)
  if (input.spec.mark === 'line' && input.spec.courbe) return composeFigureCourbe(input)
  return composeFigureNuage(input)
}

/** Les sources servies d'une Figure seule, pour la page Sources du Cahier. */
export function figureSources(
  spec: CahierFigureSpec,
  cohorts: readonly AdmittedCohort[],
  discovery: readonly FigureDiscoveryResource[] = [],
): CohortSource[] {
  if (spec.bars) return sourcesDesBarres(spec, cohorts)
  if (spec.courbe) return sourcesDesCourbes(spec, cohorts, discovery)
  const byKey = new Map(cohorts.map((cohort) => [cohort.key, cohort]))
  // Filtre de population (#1089) : prédicats et recalculs se lisent à leurs niveaux.
  const reads = [
    ...cellulesLiees(spec).map((cell) => ({ cell, level: spec.rows.level })),
    ...lecturesFiltre(spec.filtre),
    ...niveauxMembresFiltre(spec.filtre, spec.rows.level)
      .flatMap((niveau) => cellulesLiees(spec).map((cell) => ({ cell, level: niveau }))),
  ]
  return sourcesOfReads(reads, byKey)
}

/**
 * #1305 — les sources DÉCLARÉES d'une Figure : les sources que chacun de ses
 * Blocs de Cellules déclare dans la découverte producteur, résolues par le
 * même résolveur que la fiche. Elles existent avant toute valeur.
 */
export function declaredFigureSources(
  spec: CahierFigureSpec,
  discovery: readonly FigureDiscoveryResource[],
  metadata: Readonly<Record<string, ThemeMetadata | undefined>>,
): CohortSource[] {
  const resources = new Map(discovery.map((resource) => [resource.resource_id, resource]))
  const sources: CohortSource[] = []
  for (const cell of cellulesLiees(spec)) {
    const resource = resources.get(cell.resource)
    if (!resource) continue
    if (resource.sourcesDeclarees?.length) {
      for (const source of resource.sourcesDeclarees) sources.push(source)
      continue
    }
    const themeMetadata = resource.theme_id ? metadata[resource.theme_id] : undefined
    for (const sourceId of resource.sources ?? []) {
      const declared = declaredSourceFrom(sourceId, themeMetadata)
      if (declared) sources.push(declared)
    }
  }
  return uniqueSources(sources)
}

/**
 * L'union des sources des Figures d'un Cahier, dans l'ordre des DÉCLARATIONS :
 * une source déclarée garde sa place et son libellé quand ses valeurs arrivent ;
 * une source servie qui n'est déclarée nulle part (AEDAR) vient après.
 */
export function cahierSources(
  specs: readonly CahierFigureSpec[],
  cohorts: readonly AdmittedCohort[],
  discovery: readonly FigureDiscoveryResource[],
  metadata: Readonly<Record<string, ThemeMetadata | undefined>>,
): CohortSource[] {
  const seen = new Set<string>()
  const sources: CohortSource[] = []
  const add = (source: CohortSource): void => {
    const key = sourceIdentity(source)
    if (seen.has(key)) return
    seen.add(key)
    sources.push(source)
  }
  for (const spec of specs) {
    const declared = declaredFigureSources(spec, discovery, metadata)
    const declaredIds = new Set(declared.map((source) => source.sourceId))
    for (const source of declared) add(source)
    for (const source of figureSources(spec, cohorts, discovery)) {
      if (!declaredIds.has(source.sourceId)) add(source)
    }
  }
  return sources
}
