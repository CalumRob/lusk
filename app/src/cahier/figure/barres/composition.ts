import { cellKey } from '@/atelier/state'
import type { AdmittedCohort } from '@/atelier/types'
import { celluleTexte, resourceForCell } from '@/atelier/celluleLabels'
import type { CelluleRefRead } from '@/cellules'

import type { DescripteurCompositionMarque } from '../core/descripteurCompositionMarque'
import { ajouteLecturesFiltre } from '../core/cohortes'
import { estChoixSourceCouleur, estReferenceCouleur } from '../core/source'
import { texteApercuFiltreUnites, verbaliserFiltre, type ContexteVerbalisationFiltre } from '../core/filtreNotions'
import type { ComposeFigureInput, FigureModel } from '../core/types'
import { niveauLecteurBinding } from '../core/generateur'
import type { FigureDiscoveryResource } from '../discovery'
import type { FigureLevel } from '../types'
import { composeFigureBarres, sourcesDesBarres, cellulesDesBarres } from './modele'
import { idBarre, sousBarres } from './types'
import { FIGURE_FILTRE_BARRES_SANS_EFFET_TEXT } from '../../content'

export const compositionBarres: DescripteurCompositionMarque = {
  mark: 'bar',

  cellulesBase(spec) {
    return spec.bars ? cellulesDesBarres(spec.bars) : []
  },

  ciblesCouleur(spec) {
    if (!spec.bars) return []
    return sousBarres(spec.bars).flatMap((sous) =>
      sous.barre.segments.map((segment, index) => ({
        key: `${idBarre(sous.barre, sous.indexPlat)}#${index}`,
        level: niveauLecteurBinding(segment.territory, spec.rows.level),
        territory: segment.territory,
        cell: segment.cell,
      })))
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
    // Recalculs du filtre de chaque SEGMENT (#1488), dans l'ordre écrit : le
    // filtre d'un segment ne concerne que SA Cellule, jamais celles de la barre.
    const couchesBarres: Array<{ filtre: typeof spec.filtre; cellulesRecalcul: typeof cellulesRecalcul }> = []
    const couleur = spec.encodings.colour
    const couleurCellule = couleur && !estChoixSourceCouleur(couleur) && !estReferenceCouleur(couleur) ? couleur : null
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
        // La variable de Couleur (#1539) est lue au territoire du segment.
        if (couleurCellule) {
          const keyCouleur = `${cellKey(couleurCellule)}|${level}`
          if (!seen.has(keyCouleur)) {
            seen.add(keyCouleur)
            reads.push({ cell: couleurCellule, level })
          }
          cellulesRecalcul.push({ cell: couleurCellule, niveauCible: level })
        }
        couchesBarres.push({ filtre: segment.filtre, cellulesRecalcul: [cellule] })
      }
    }
    // Le repère variable se recalcule comme un segment lié au Cahier (#1089 revue B1) :
    // sa lecture aux niveaux membres des prédicats plus fins entre dans le plan AVANT
    // les lectures du filtre, sinon son recalcul filtré n'a jamais sa cohorte.
    const repereVariableBarres = [spec.bars.reperes?.x, spec.bars.reperes?.y]
      .find((repere) => repere && 'cellule' in repere)
    if (repereVariableBarres && 'cellule' in repereVariableBarres) {
      cellulesRecalcul.push({ cell: repereVariableBarres.cellule, niveauCible: niveauDefaut })
    }
    ajouteLecturesFiltre(reads, seen, [
      { filtre: spec.filtre, cellulesRecalcul },
      ...couchesBarres,
    ])
    // Le repère variable se lit comme un segment lié au Cahier (#1369 r16).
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
          ? `${libelle} — ${libelleCellule} : ${verbalisation}`
          : `${libelle} : ${verbalisation}`)
      }
    })
    return parties
  },

  texteAppercuFiltre(modele: FigureModel): string | null {
    if (!modele.bars) return null
    const items = modele.bars.bars.flatMap((barre) => barre.segments.map((segment) => ({
      reason: segment.reason,
      membresRetenus: segment.membresRetenus,
      membresTotal: segment.membresTotal,
      memberLevel: segment.memberLevel,
    })))
    return texteApercuFiltreUnites(items, modele, FIGURE_FILTRE_BARRES_SANS_EFFET_TEXT)
  },

  texteLegendeDefaut() {
    return ''
  },

  cleFiltreSegmentDialogue(cibleKey: string) {
    return cibleKey
  },
}
