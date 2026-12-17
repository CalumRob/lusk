import { cellKey } from '@/atelier/state'
import type { AdmittedCohort } from '@/atelier/types'
import type { CelluleRefRead } from '@/cellules'

import type { DescripteurCompositionMarque } from '../core/descripteurCompositionMarque'
import { ajouteLecturesFiltre } from '../core/cohortes'
import type { ComposeFigureInput, FigureModel } from '../core/types'
import type { FigureDiscoveryResource } from '../discovery'
import { niveauLecteurBinding } from '../core/generateur'
import { estChoixSourceCouleur, estReferenceCouleur } from '../core/source'
import type { FigureLevel } from '../types'
import { composeFigureCourbe, cellulesDesCourbes, lecturesDesCourbes, sourcesDesCourbes } from './modele'
import { FIGURE_FILTRE_COURBE_SANS_EFFET_TEXT } from '../../content'
import { texteApercuFiltreUnites } from '../core/filtreNotions'

export const compositionCourbe: DescripteurCompositionMarque = {
  mark: 'line',

  cellulesBase(spec) {
    return spec.courbe ? cellulesDesCourbes(spec.courbe) : []
  },

  ciblesCouleur(spec) {
    if (!spec.courbe) return []
    return spec.courbe.series.map((serie, index) => ({
      key: `${serie.cell.resource}-${index}`,
      level: niveauLecteurBinding(serie.territory, spec.rows.level),
      territory: serie.territory,
      cell: serie.cell,
    }))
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
    // Variable de Couleur (#1539) : lue au territoire de chaque série.
    const couleur = spec.encodings.colour
    const couleurCellule = couleur && !estChoixSourceCouleur(couleur) && !estReferenceCouleur(couleur) ? couleur : null
    if (couleurCellule) {
      for (const serie of spec.courbe.series) {
        const level = niveauLecteurBinding(serie.territory, niveauDefaut)
        const keyCouleur = `${cellKey(couleurCellule)}|${level}`
        if (!seen.has(keyCouleur)) {
          seen.add(keyCouleur)
          reads.push({ cell: couleurCellule, level })
        }
        cellulesRecalcul.push({ cell: couleurCellule, niveauCible: level })
      }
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

  texteAppercuFiltre(modele) {
    if (modele.mark !== 'line' || !modele.courbe) return null
    const items = modele.courbe.series.flatMap((serie) => serie.points.map((point) => ({
      reason: point.reason,
      membresRetenus: point.membresRetenus,
      membresTotal: point.membresTotal,
      memberLevel: point.memberLevel,
    })))
    return texteApercuFiltreUnites(items, modele, FIGURE_FILTRE_COURBE_SANS_EFFET_TEXT)
  },

  texteLegendeDefaut() {
    return ''
  },

  cleFiltreSegmentDialogue() {
    return null
  },
}
