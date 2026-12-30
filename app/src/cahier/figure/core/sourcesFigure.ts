/**
 * La collecte unique des sources servies par des segments de Figure (#1575) :
 * Barres et Anneau lisent leurs segments par l'unique évaluation de segment et
 * déclarent leurs sources par ce même helper. Une source est ajoutée une seule
 * fois, quel que soit le nombre de segments ou de filtres qui la lisent.
 */
import type { AdmittedCohort, CohortSource } from '@/atelier/types'

import type { CahierFigureSpecResolu, FigureCell } from '../types'
import { sourcesOfCells, sourcesOfReads } from './cohortes'
import { lecturesFiltre, niveauxMembresFiltre, type FiltreSpecData } from './filtre'
import { niveauLecteurBinding } from './generateur'
import type { FigureTerritoryBinding } from './segment'

export interface UniteSourceFigure {
  cell: FigureCell
  territory: FigureTerritoryBinding
  filtre?: FiltreSpecData
}

function cleSource(source: CohortSource): string {
  return `${source.sourceId}|${source.vintageId ?? ''}|${source.version ?? ''}`
}

/** Ajoute les sources d'une cohorte lue, une seule fois par clé. */
export function ajouterSourcesCohorte(
  cohort: AdmittedCohort | undefined,
  sources: CohortSource[],
  sourcesVues: Set<string>,
): void {
  if (!cohort || cohort.availability.status !== 'available') return
  for (const ligne of cohort.values) {
    for (const source of ligne.sources) {
      const key = cleSource(source)
      if (sourcesVues.has(key)) continue
      sourcesVues.add(key)
      sources.push(source)
    }
  }
}

/** Les sources servies des unités (parts/segments) d'une Figure, une fois chacune. */
export function collecterSourcesSegments(
  spec: CahierFigureSpecResolu,
  unites: readonly UniteSourceFigure[],
  cohorts: readonly AdmittedCohort[],
): CohortSource[] {
  const byKey = new Map(cohorts.map((cohort) => [cohort.key, cohort]))
  const seen = new Set<string>()
  const sources: CohortSource[] = []
  const ajoute = (liste: CohortSource[]): void => {
    for (const source of liste) {
      const key = cleSource(source)
      if (seen.has(key)) continue
      seen.add(key)
      sources.push(source)
    }
  }
  const couleur = spec.encodings.colour
  const couleurCellule = couleur && !('kind' in couleur) ? couleur : null
  for (const unite of unites) {
    const niveau = niveauLecteurBinding(unite.territory, spec.rows.level)
    ajoute(sourcesOfCells([unite.cell], niveau, byKey))
    if (couleurCellule) ajoute(sourcesOfCells([couleurCellule], niveau, byKey))
    // Filtre de population (#1089) : prédicat et lectures de recalcul à leurs
    // niveaux, pour la figure et pour le segment/la part.
    ajoute(sourcesOfReads([
      ...lecturesFiltre(spec.filtre),
      ...lecturesFiltre(unite.filtre),
      ...niveauxMembresFiltre(spec.filtre, niveau).map((niv) => ({ cell: unite.cell, level: niv })),
      ...niveauxMembresFiltre(unite.filtre, niveau).map((niv) => ({ cell: unite.cell, level: niv })),
      ...(couleurCellule ? niveauxMembresFiltre(spec.filtre, niveau).map((niv) => ({ cell: couleurCellule, level: niv })) : []),
      ...(couleurCellule ? niveauxMembresFiltre(unite.filtre, niveau).map((niv) => ({ cell: couleurCellule, level: niv })) : []),
    ], byKey))
  }
  return sources
}
