import { cellKey } from '@/atelier/state'
import type { AdmittedCohort } from '@/atelier/types'
import type { CelluleRefRead } from '@/cellules'

import type { DescripteurCompositionMarque } from '../core/descripteurCompositionMarque'
import { ajouteLecturesFiltre, cellulesLieesDepuisComposition, sourcesOfReads } from '../core/cohortes'
import { lecturesFiltre, niveauxMembresFiltre } from '../core/filtreNotions'
import type { ComposeFigureInput, FigureModel } from '../core/types'
import type { FigureDiscoveryResource } from '../discovery'
import type { CahierFigureSpec, FigureLevel } from '../types'
import { composeFigureNuage, cellulesDuNuage } from './modele'
import { FIGURE_FILTRE_ABSENT_SENTENCE, FIGURE_REASON_FILTRE_NON_CALCULABLE, FIGURE_REASON_PUBLICATION, figureFiltreRetenusLabel } from '../../content'

function niveauLecture(spec: CahierFigureSpec): FigureLevel {
  return spec.rows.level
}

export const compositionNuage: DescripteurCompositionMarque = {
  mark: 'point',

  cellulesBase(spec) {
    return cellulesDuNuage(spec)
  },

  ciblesCouleur(spec) {
    // Les cibles réelles sont les territoires des lignes (connus à la composition). La spec déclare le niveau.
    return [{ key: '__rows__', level: spec.rows.level, territory: undefined }]
  },

  filtresUnits() {
    return []
  },

  lectures(spec, niveauCahier) {
    const reads: CelluleRefRead[] = cellulesDuNuage(spec).map((cell) => ({ cell, level: niveauLecture(spec) }))
    const cellulesRecalcul = cellulesDuNuage(spec).map((cell) => ({ cell, niveauCible: niveauLecture(spec) }))
    // Le repère variable du Nuage se recalcule sur le focal comme les lignes (#1089 revue B1/B2).
    if (niveauCahier) {
      for (const repere of [spec.reperes?.x, spec.reperes?.y]) {
        if (repere && 'cellule' in repere) {
          cellulesRecalcul.push({ cell: repere.cellule, niveauCible: niveauCahier })
        }
      }
    }
    ajouteLecturesFiltre(
      reads,
      new Set(reads.map((r) => `${cellKey(r.cell)}|${r.level}`)),
      [{ filtre: spec.filtre, cellulesRecalcul }],
    )
    // Repères variables (#1369 r16) : lus au niveau du territoire focal.
    if (niveauCahier) {
      const vus = new Set(reads.map((r) => `${cellKey(r.cell)}|${r.level}`))
      for (const repere of [spec.reperes?.x, spec.reperes?.y]) {
        if (!repere || !('cellule' in repere)) continue
        const key = `${cellKey(repere.cellule)}|${niveauCahier}`
        if (vus.has(key)) continue
        vus.add(key)
        reads.push({ cell: repere.cellule, level: niveauCahier })
      }
    }
    return reads
  },

  sourcesServies(spec, cohorts: readonly AdmittedCohort[], _discovery: readonly FigureDiscoveryResource[]) {
    const byKey = new Map(cohorts.map((cohort) => [cohort.key, cohort]))
    const base = cellulesDuNuage(spec)
    // Les Cellules liées incluent les prédicats de filtre (figure) : comme l'ancien figureSources.
    const linked = cellulesLieesDepuisComposition(spec, base, [])
    const reads = [
      ...linked.map((cell) => ({ cell, level: spec.rows.level })),
      ...lecturesFiltre(spec.filtre),
      ...niveauxMembresFiltre(spec.filtre, spec.rows.level)
        .flatMap((niveau) => linked.map((cell) => ({ cell, level: niveau }))),
    ]
    return sourcesOfReads(reads, byKey)
  },

  composer(input: ComposeFigureInput): FigureModel {
    return composeFigureNuage(input)
  },

  effetPredicatHaut: 'inclusion',
  exclutHorsFiltre: true,

  verbaliserFiltresUnits() {
    return []
  },

  texteAppercuFiltre(modele: FigureModel): string | null {
    const base = figureFiltreRetenusLabel(
      modele.filterInfo!.retenues,
      modele.filterInfo!.total,
      modele.level,
    )
    const absent = modele.nonTracees.rows.some((ligne) =>
      ligne.reasons.some((raison) => raison.includes(FIGURE_REASON_FILTRE_NON_CALCULABLE)
        || raison === FIGURE_REASON_PUBLICATION))
    return absent ? `${base}.\n${FIGURE_FILTRE_ABSENT_SENTENCE}` : base
  },

  texteLegendeDefaut(modele: FigureModel): string | null {
    if (modele.colourLegend) return modele.colourLegend.title
    return modele.legend?.entries?.[0]?.label ?? ''
  },

  cleFiltreSegmentDialogue() {
    return null
  },
}
