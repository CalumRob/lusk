import { cellKey } from '@/atelier/state'
import type { AdmittedCohort } from '@/atelier/types'
import { celluleTexte, resourceForCell } from '@/atelier/celluleLabels'
import type { CelluleRefRead } from '@/cellules'

import type { DescripteurCompositionMarque } from '../core/descripteurCompositionMarque'
import { ajouteLecturesFiltre } from '../core/cohortes'
import { verbaliserFiltre, type ContexteVerbalisationFiltre } from '../core/filtre'
import type { ComposeFigureInput, FigureModel } from '../core/types'
import { niveauLecteurBinding } from '../core/generateur'
import type { FigureDiscoveryResource } from '../discovery'
import type { FigureLevel } from '../types'
import { composeFigureBarres, sourcesDesBarres, cellulesDesBarres } from './modele'
import { idBarre, sousBarres } from './types'
import {
  FIGURE_FILTRE_ABSENT_SENTENCE, FIGURE_FILTRE_BARRES_SANS_EFFET_TEXT,
  FIGURE_REASON_FILTRE_AUCUN_MEMBRE, FIGURE_REASON_FILTRE_NON_CALCULABLE, FIGURE_REASON_PUBLICATION,
  figureFiltreRetenusLabel,
} from '../../content'

function raisonExclusionFiltre(raison: string | null): raison is string {
  return raison === FIGURE_REASON_FILTRE_AUCUN_MEMBRE || raison === FIGURE_REASON_FILTRE_NON_CALCULABLE
}

export const compositionBarres: DescripteurCompositionMarque = {
  mark: 'bar',

  cellulesBase(spec) {
    return spec.bars ? cellulesDesBarres(spec.bars) : []
  },

  filtresUnits(spec) {
    if (!spec.bars) return []
    return sousBarres(spec.bars).flatMap((sous) => sous.barre.segments.map((segment) => segment.filtre))
  },

  lectures(spec, niveauCahier) {
    if (!spec.bars) return []
    const niveauDefaut = niveauCahier ?? 'region'
    const seen = new Set<string>()
    const reads: CelluleRefRead[] = []
    const cellulesRecalcul: Array<{ cell: { resource: string; coordinates: Record<string, string> }; niveauCible: FigureLevel }> = []
    // Recalculs du filtre de chaque SEGMENT (#1488), dans l'ordre ecrit : le
    // filtre d'un segment ne concerne que SA Cellule, jamais celles de la barre.
    const couchesBarres: Array<{ filtre: typeof spec.filtre; cellulesRecalcul: typeof cellulesRecalcul }> = []
    for (const sous of sousBarres(spec.bars)) {
      for (const segment of sous.barre.segments) {
        const level = niveauLecteurBinding(segment.territory, niveauDefaut)
        const key = `${cellKey(segment.cell)}|${level}`
        if (!seen.has(key)) {
          seen.add(key)
          reads.push({ cell: segment.cell, level })
        }
        const cellule = { cell: segment.cell, niveauCible: level }
        cellulesRecalcul.push(cellule)
        couchesBarres.push({ filtre: segment.filtre, cellulesRecalcul: [cellule] })
      }
    }
    // Le repere variable se recalcule comme un segment lie au Cahier (#1089 revue B1) :
    // sa lecture aux niveaux membres des predicats plus fins entre dans le plan AVANT
    // les lectures du filtre, sinon son recalcul filtre n'a jamais sa cohorte.
    const repereVariableBarres = [spec.bars.reperes?.x, spec.bars.reperes?.y]
      .find((repere) => repere && 'cellule' in repere)
    if (repereVariableBarres && 'cellule' in repereVariableBarres) {
      cellulesRecalcul.push({ cell: repereVariableBarres.cellule, niveauCible: niveauDefaut })
    }
    ajouteLecturesFiltre(reads, seen, [
      { filtre: spec.filtre, cellulesRecalcul },
      ...couchesBarres,
    ])
    // Le repere variable se lit comme un segment lie au Cahier (#1369 r16).
    const repereVariable = [spec.bars.reperes?.x, spec.bars.reperes?.y]
      .find((repere) => repere && 'cellule' in repere)
    if (repereVariable && 'cellule' in repereVariable) {
      const key = `${cellKey(repereVariable.cellule)}|${niveauDefaut}`
      if (!seen.has(key)) reads.push({ cell: repereVariable.cellule, level: niveauDefaut })
    }
    return reads
  },

  sourcesServies(spec, cohorts: readonly AdmittedCohort[], _discovery: readonly FigureDiscoveryResource[]) {
    return sourcesDesBarres(spec, cohorts)
  },

  composer(input: ComposeFigureInput): FigureModel {
    return composeFigureBarres(input)
  },

  effetPredicatHaut: 'aucun',
  exclutHorsFiltre: false,

  verbaliserFiltresUnits(spec, ctx: ContexteVerbalisationFiltre, libellesUnites?: ReadonlyMap<string, string>) {
    if (!spec.bars) return []
    const parties: string[] = []
    sousBarres(spec.bars).forEach((sous) => {
      const barre = sous.barre
      const verbalisations = barre.segments
        .map((segment) => ({ segment, verbalisation: verbaliserFiltre(segment.filtre, ctx) }))
        .filter((entree): entree is { segment: typeof barre.segments[number]; verbalisation: string } => entree.verbalisation !== null)
      if (!verbalisations.length) return
      const premiereCellule = barre.segments[0]?.cell
      const libelleAuto = premiereCellule
        ? celluleTexte(resourceForCell(ctx.discovery, premiereCellule.resource), premiereCellule)
            || resourceForCell(ctx.discovery, premiereCellule.resource)?.label?.trim()
        : ''
      const barId = idBarre(barre, sous.indexPlat)
      const libelle = libellesUnites?.get(barId)?.trim()
        || spec.bars?.labels?.[barId]?.trim()
        || libelleAuto?.trim()
        || `Barre ${sous.indexPlat + 1}`
      if (barre.segments.length === 1) {
        parties.push(`${libelle} : ${verbalisations[0]!.verbalisation}`)
        return
      }
      for (const { segment, verbalisation } of verbalisations) {
        const cellule = segment.cell
        const libelleCellule = celluleTexte(resourceForCell(ctx.discovery, cellule.resource), cellule)
          || resourceForCell(ctx.discovery, cellule.resource)?.label?.trim()
          || ''
        parties.push(libelleCellule
          ? `${libelle} - ${libelleCellule} : ${verbalisation}`
          : `${libelle} : ${verbalisation}`)
      }
    })
    return parties
  },

  texteAppercuFiltre(modele: FigureModel): string | null {
    if (!modele.bars) return null
    const parties: string[] = []
    const raisonsExclusion = new Set<string>()
    let absent = false
    for (const barre of modele.bars.bars) {
      for (const segment of barre.segments) {
        if (raisonExclusionFiltre(segment.reason)) raisonsExclusion.add(segment.reason)
        if (segment.membresRetenus === undefined) continue
        // Compte 0/0 = placeholder d'une erreur locale de creneau (#1453 revue) :
        // jamais "0 retenue sur 0" dans l'apercu - sa raison reste au segment.
        if ((segment.membresTotal ?? 0) === 0) continue
        parties.push(figureFiltreRetenusLabel(
          segment.membresRetenus, segment.membresTotal ?? 0, segment.memberLevel ?? 'commune',
        ))
        if (segment.reason === FIGURE_REASON_FILTRE_NON_CALCULABLE
          || segment.reason === FIGURE_REASON_PUBLICATION) absent = true
      }
    }
    // Aucun segment en effet membres (#1089 revue S6) : le filtre ne change
    // aucune valeur de barre - dit en toutes lettres, jamais un blanc.
    if (!parties.length) {
      const info = modele.filterInfo!
      if (info.total > 0) {
        return figureFiltreRetenusLabel(info.retenues, info.total, info.memberLevel ?? modele.level)
      }
      if (raisonsExclusion.size) return [...raisonsExclusion].join(' ; ')
      return FIGURE_FILTRE_BARRES_SANS_EFFET_TEXT
    }
    const texte = [...new Set(parties)].join(' · ')
    return absent ? `${texte}.\n${FIGURE_FILTRE_ABSENT_SENTENCE}` : texte
  },

  texteLegendeDefaut() {
    return ''
  },

  cleFiltreSegmentDialogue(cibleKey: string) {
    return cibleKey
  },
}
