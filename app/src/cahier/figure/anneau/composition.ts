import type { AdmittedCohort } from '@/atelier/types'
import { celluleTexte, resourceForCell } from '@/atelier/celluleLabels'
import type { CelluleRefRead } from '@/cellules'

import type { DescripteurCompositionMarque } from '../core/descripteurCompositionMarque'
import { ajouteLecturesFiltre, cleIndexCohorte } from '../core/cohortes'
import { estChoixSourceCouleur, estReferenceCouleur } from '../core/source'
import { texteApercuFiltreUnites, verbaliserFiltre, type ContexteVerbalisationFiltre } from '../core/filtreNotions'
import { niveauLecteurBinding } from '../core/generateur'
import type { ComposeFigureInput, FigureModel } from '../core/types'
import type { FigureDiscoveryResource } from '../discovery'
import type { FigureLevel } from '../types'
import { FIGURE_FILTRE_ANNEAU_SANS_EFFET_TEXT } from '../../content'
import { anneauxPlats, clePartAnneau } from './brouillon'
import { cellulesDesAnneaux, composeFigureAnneau, sourcesDesAnneaux } from './modele'
import type { FigureAnneauSpecLike } from './types'
import type { FiltreSpecData } from '../core/filtreNotions'
import type { FigureTerritoryBinding } from '../core/segment'

/** Les lectures (Cellule + niveau) d'une part Anneau, une seule fois chacune. */
function lecturesAnneaux<Part extends { cell: { resource: string; coordinates: Record<string, string> }; territory: FigureTerritoryBinding }>(
  spec: FigureAnneauSpecLike<Part>,
  niveauDefaut: FigureLevel,
): CelluleRefRead[] {
  const seen = new Set<string>()
  const reads: CelluleRefRead[] = []
  const ajouter = (cell: { resource: string; coordinates: Record<string, string> }, level: FigureLevel): void => {
    const key = cleIndexCohorte(cell, level)
    if (seen.has(key)) return
    seen.add(key)
    reads.push({ cell, level })
  }
  for (const groupe of spec.groupes) {
    for (const anneau of groupe.rings) {
      for (const part of anneau.parts) {
        // Un générateur déploie ses membres à son niveau explicite : la lecture
        // est au niveau membre, la résolution des membres reste la sienne.
        ajouter(part.cell, niveauLecteurBinding(part.territory, niveauDefaut))
      }
      if (anneau.tourComplet.kind === 'cellule') {
        ajouter(anneau.tourComplet.cell, niveauLecteurBinding(anneau.tourComplet.territory, niveauDefaut))
      }
    }
  }
  return reads
}

export const compositionAnneau: DescripteurCompositionMarque = {
  mark: 'arc',
  part: 'anneau',

  cellulesBase(spec) {
    return spec.anneau ? cellulesDesAnneaux(spec.anneau) : []
  },

  filtresUnits(spec) {
    if (!spec.anneau) return []
    return spec.anneau.groupes.flatMap((groupe) => groupe.rings.flatMap((anneau) =>
      anneau.parts.map((part) => part.filtre)))
  },

  lectures(spec, niveauCahier, _discovery) {
    if (!spec.anneau) return []
    const niveauDefaut = niveauCahier ?? 'region'
    const lectures = lecturesAnneaux(spec.anneau, niveauDefaut)
    const seen = new Set(lectures.map((lecture) => cleIndexCohorte(lecture.cell, lecture.level)))
    const reads: CelluleRefRead[] = [...lectures]
    const cellulesRecalcul: Array<{ cell: { resource: string; coordinates: Record<string, string> }; niveauCible: FigureLevel }> = []
    const couchesParts: Array<{
      filtre: FiltreSpecData | undefined
      cellulesRecalcul: typeof cellulesRecalcul
    }> = []
    const couleur = spec.encodings.colour
    const couleurCellule = couleur && !estChoixSourceCouleur(couleur) && !estReferenceCouleur(couleur) ? couleur : null
    for (const groupe of spec.anneau.groupes) {
      for (const anneau of groupe.rings) {
        for (const part of anneau.parts) {
          const level = niveauLecteurBinding(part.territory, niveauDefaut)
          const cellule = { cell: part.cell, niveauCible: level }
          cellulesRecalcul.push(cellule)
          if (couleurCellule) {
            const keyCouleur = cleIndexCohorte(couleurCellule, level)
            if (!seen.has(keyCouleur)) {
              seen.add(keyCouleur)
              reads.push({ cell: couleurCellule, level })
            }
            cellulesRecalcul.push({ cell: couleurCellule, niveauCible: level })
          }
          couchesParts.push({
            filtre: part.filtre,
            cellulesRecalcul: [{ ...cellule }, ...(couleurCellule ? [{ cell: couleurCellule, niveauCible: level }] : [])],
          })
        }
        if (anneau.tourComplet.kind === 'cellule') {
          const level = niveauLecteurBinding(anneau.tourComplet.territory, niveauDefaut)
          const key = cleIndexCohorte(anneau.tourComplet.cell, level)
          if (!seen.has(key)) {
            seen.add(key)
            reads.push({ cell: anneau.tourComplet.cell, level })
          }
          cellulesRecalcul.push({ cell: anneau.tourComplet.cell, niveauCible: level })
        }
      }
    }
    ajouteLecturesFiltre(reads, seen, [
      { filtre: spec.filtre, cellulesRecalcul },
      ...couchesParts,
    ])
    return reads
  },

  sourcesServies(spec, cohorts: readonly AdmittedCohort[], _discovery: readonly FigureDiscoveryResource[]) {
    return sourcesDesAnneaux(spec, cohorts)
  },

  composer(input: ComposeFigureInput): FigureModel {
    return composeFigureAnneau(input)
  },

  effetPredicatHaut: 'aucun',
  exclutHorsFiltre: false,

  verbaliserFiltresUnits(spec, ctx: ContexteVerbalisationFiltre, libellesUnites?: ReadonlyMap<string, string>) {
    if (!spec.anneau) return []
    const parties: string[] = []
    anneauxPlats(spec.anneau).forEach(({ anneau, anneauId }) => {
      anneau.parts.forEach((part, partIndex) => {
        const verbalisation = verbaliserFiltre(part.filtre, ctx)
        if (!verbalisation) return
        const sourceKey = clePartAnneau(anneauId, partIndex)
        const libelleEcrit = libellesUnites?.get(sourceKey)?.trim()
        const libelleAuto = celluleTexte(resourceForCell(ctx.discovery, part.cell.resource), part.cell)
          || resourceForCell(ctx.discovery, part.cell.resource)?.label?.trim()
          || ''
        const libelle = libelleEcrit || libelleAuto || `part ${partIndex + 1}`
        parties.push(`${libelle} : ${verbalisation}`)
      })
    })
    return parties
  },

  texteAppercuFiltre(modele: FigureModel): string | null {
    if (!modele.anneau) return null
    const items = modele.anneau.rings.flatMap((ring) => ring.parts.map((part) => ({
      reason: part.reason,
      membresRetenus: part.membresRetenus,
      membresTotal: part.membresTotal,
      memberLevel: part.memberLevel,
    })))
    return texteApercuFiltreUnites(items, modele, FIGURE_FILTRE_ANNEAU_SANS_EFFET_TEXT)
  },

  texteLegendeDefaut() {
    return ''
  },

  cleFiltreSegmentDialogue(cibleKey: string) {
    return cibleKey
  },
}
