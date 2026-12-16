import { cellKey } from '@/atelier/state'
import type { AdmittedCohort } from '@/atelier/types'
import type { CelluleRefRead } from '@/cellules'

import type { DescripteurCompositionMarque } from '../core/descripteurCompositionMarque'
import { ajouteLecturesFiltre } from '../core/cohortes'
import type { ComposeFigureInput, FigureModel } from '../core/types'
import type { FigureDiscoveryResource } from '../discovery'
import type { FigureLevel } from '../types'
import { composeFigureCourbe, cellulesDesCourbes, lecturesDesCourbes, sourcesDesCourbes } from './modele'
import {
  FIGURE_FILTRE_ABSENT_SENTENCE, FIGURE_FILTRE_COURBE_SANS_EFFET_TEXT,
  FIGURE_REASON_FILTRE_AUCUN_MEMBRE, FIGURE_REASON_FILTRE_NON_CALCULABLE, FIGURE_REASON_PUBLICATION,
  figureFiltreRetenusLabel,
} from '../../content'

function raisonExclusionFiltre(raison: string | null): raison is string {
  return raison === FIGURE_REASON_FILTRE_AUCUN_MEMBRE || raison === FIGURE_REASON_FILTRE_NON_CALCULABLE
}

export const compositionCourbe: DescripteurCompositionMarque = {
  mark: 'line',

  cellulesBase(spec) {
    return spec.courbe ? cellulesDesCourbes(spec.courbe) : []
  },

  filtresUnits() {
    return []
  },

  lectures(spec, niveauCahier, discovery) {
    if (!spec.courbe) return []
    const niveauDefaut = niveauCahier ?? 'region'
    const seen = new Set<string>()
    const reads: CelluleRefRead[] = []
    const cellulesRecalcul: Array<{ cell: { resource: string; coordinates: Record<string, string> }; niveauCible: FigureLevel }> = []
    for (const lecture of lecturesDesCourbes(spec, discovery ?? [], niveauDefaut)) {
      const key = `${cellKey(lecture.cell)}|${lecture.level}`
      if (!seen.has(key)) {
        seen.add(key)
        reads.push(lecture)
      }
      cellulesRecalcul.push({ cell: lecture.cell, niveauCible: lecture.level })
    }
    const repereVariable = spec.courbe.reperes?.y
    if (repereVariable && 'cellule' in repereVariable) {
      cellulesRecalcul.push({ cell: repereVariable.cellule, niveauCible: niveauDefaut })
    }
    ajouteLecturesFiltre(reads, seen, [{ filtre: spec.filtre, cellulesRecalcul }])
    if (repereVariable && 'cellule' in repereVariable) {
      const key = `${cellKey(repereVariable.cellule)}|${niveauDefaut}`
      if (!seen.has(key)) reads.push({ cell: repereVariable.cellule, level: niveauDefaut })
    }
    return reads
  },

  sourcesServies(spec, cohorts: readonly AdmittedCohort[], discovery: readonly FigureDiscoveryResource[]) {
    return sourcesDesCourbes(spec, cohorts, discovery)
  },

  composer(input: ComposeFigureInput): FigureModel {
    return composeFigureCourbe(input)
  },

  effetPredicatHaut: 'aucun',
  exclutHorsFiltre: false,

  verbaliserFiltresUnits() {
    return []
  },

  texteAppercuFiltre(modele: FigureModel): string | null {
    if (!modele.courbe) return null
    const parties: string[] = []
    const raisonsExclusion = new Set<string>()
    let absent = false
    for (const serie of modele.courbe.series) {
      for (const point of serie.points) {
        if (raisonExclusionFiltre(point.reason)) raisonsExclusion.add(point.reason)
        if (point.membresRetenus === undefined) continue
        if ((point.membresTotal ?? 0) === 0) continue
        parties.push(figureFiltreRetenusLabel(
          point.membresRetenus, point.membresTotal ?? 0, point.memberLevel ?? 'commune',
        ))
        if (point.reason === FIGURE_REASON_FILTRE_NON_CALCULABLE
          || point.reason === FIGURE_REASON_PUBLICATION) absent = true
      }
    }
    if (!parties.length) {
      const info = modele.filterInfo!
      if (info.total > 0) {
        return figureFiltreRetenusLabel(info.retenues, info.total, info.memberLevel ?? modele.level)
      }
      if (raisonsExclusion.size) return [...raisonsExclusion].join(' ; ')
      return FIGURE_FILTRE_COURBE_SANS_EFFET_TEXT
    }
    const texte = [...new Set(parties)].join(' · ')
    return absent ? `${texte}.\n${FIGURE_FILTRE_ABSENT_SENTENCE}` : texte
  },

  texteLegendeDefaut() {
    return ''
  },

  cleFiltreSegmentDialogue() {
    return null
  },
}
