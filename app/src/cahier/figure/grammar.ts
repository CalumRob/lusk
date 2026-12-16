/**
 * La grammaire d'une Figure (#1272, decoupee en #1375) : le dispatch par type
 * et la facade publique.
 *
 * Le noyau commun (types du modele, index des cohortes, echelle numerique,
 * recoloration, sources servies) vit sous `core/` ; chaque type de Figure
 * compose dans son module (`nuage/`, `barres/`). Ce fichier ne fait qu'aiguiller
 * vers la facette de composition de la marque - aucune regle propre a un type
 * n'y vit - et re-exporte le noyau pour que les imports existants continuent
 * de fonctionner.
 * Fonction pure, testee depuis ses entrees : aucun fait n'est invente ici, une
 * valeur absente ou masquee est comptee "non tracee", jamais tracee comme zero.
 */

import type { AdmittedCohort, CohortSource } from '@/atelier/types'
import { declaredSourceFrom, sourceIdentity, uniqueSources } from '@/fiche/content/sourceRegister'
import type { ThemeMetadata } from '@/payload/types'

import { cellulesLieesDepuisComposition } from './core/cohortes'
import { compositionMarqueOuNuage } from './core/registreCompositions'
import type { ComposeFigureInput, FigureModel } from './core/types'
import type { FigureDiscoveryResource } from './discovery'
import type { CahierFigureSpec } from './types'

export { indexCohorts } from './core/cohortes'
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

/** Toutes les Cellules liees d'une Figure (dispatch par facette de composition). */
export function cellulesLiees(spec: CahierFigureSpec): NonNullable<CahierFigureSpec['encodings']['x']>[] {
  const composition = compositionMarqueOuNuage(spec.mark)
  return cellulesLieesDepuisComposition(spec, composition.cellulesBase(spec), composition.filtresUnits(spec))
}

/**
 * Compose le modele d'une Figure. Le Prereglage n'est pas lu : seuls les
 * `mark` et `encodings` decident du rendu, ce qui garde les Prereglages en
 * donnees au-dessus de la grammaire.
 */
export function composeFigure(input: ComposeFigureInput): FigureModel {
  return compositionMarqueOuNuage(input.spec.mark).composer(input)
}

/** Les sources servies d'une Figure seule, pour la page Sources du Cahier. */
export function figureSources(
  spec: CahierFigureSpec,
  cohorts: readonly AdmittedCohort[],
  discovery: readonly FigureDiscoveryResource[] = [],
): CohortSource[] {
  return compositionMarqueOuNuage(spec.mark).sourcesServies(spec, cohorts, discovery)
}

/**
 * #1305 - les sources DECLAREES d'une Figure : les sources que chacun de ses
 * Blocs de Cellules declare dans la decouverte producteur, resolues par le
 * meme resolveur que la fiche. Elles existent avant toute valeur.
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
 * L'union des sources des Figures d'un Cahier, dans l'ordre des DECLARATIONS :
 * une source declaree garde sa place et son libelle quand ses valeurs arrivent ;
 * une source servie qui n'est declaree nulle part (AEDAR) vient apres.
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
