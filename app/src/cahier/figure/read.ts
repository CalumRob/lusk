/**
 * Les lectures d'une Figure passent par le client sémantique partagé et son
 * ordonnanceur (#1270 « Binding resolver », #1272). Ce module ne possède que
 * la demande : une Cellule liée une fois par niveau, quelle que soit la
 * Figure ou l'encodage qui la nomme. L'acquisition, le regroupement en lots,
 * les délais et le cache de publication restent au client partagé.
 *
 * Une Figure de Barres (#1369) lit chaque Cellule au niveau du territoire
 * qu'elle déclare : celui du Cahier (sa région à défaut) ou un territoire fixé.
 */

import {
  acquireCelluleRefs, planCelluleRefs, type AcquisitionOptions, type CelluleRefRead,
} from '@/atelier/acquisition'
import { cellKey } from '@/atelier/state'
import type { AdmittedCohort, CelluleDemand } from '@/atelier/types'

import { sousBarres } from './barres/types'
import { niveauLecteurBinding } from './core/generateur'
import { lecturesFiltre, niveauxMembresFiltre, type FiltreSpecData } from './core/filtre'
import { lecturesDesCourbes } from './courbe/modele'
import type { FigureDiscoveryResource } from './discovery'
import { cellulesDuNuage } from './nuage/modele'
import type { CahierFigureSpec, FigureCell, FigureLevel } from './types'

export type { AcquisitionOptions }
export type { CelluleRefRead }

/** Niveau de lecture effectif d'une Figure (le territoire du Cahier porte son propre type). */
export function figureReadLevel(spec: CahierFigureSpec): FigureLevel {
  return spec.rows.level
}

/** Les lectures exactes d'une Figure, sans doublon interne. */
export function figureReads(
  spec: CahierFigureSpec,
  niveauCahier?: FigureLevel | null,
  discovery?: readonly FigureDiscoveryResource[],
): CelluleRefRead[] {
  // Filtre de population (#1089) : les prédicats se lisent à leur niveau propre,
  // et les Cellules recalculées au niveau membre des prédicats plus fins. Un
  // seuil changé sur une Cellule déjà lue ne modifie pas ce plan.
  // Un filtre et les Cellules qu'il peut recalculer : la figure seule au
  // Nuage ; figure + chaque créneau aux Barres (#1453, même déduplication).
  interface CoucheFiltre {
    filtre: FiltreSpecData | undefined
    cellulesRecalcul: Array<{ cell: FigureCell; niveauCible: FigureLevel }>
  }
  const ajouteLecturesFiltre = (reads: CelluleRefRead[], seen: Set<string>, couches: CoucheFiltre[]) => {
    for (const couche of couches) {
      for (const lecture of lecturesFiltre(couche.filtre)) {
        const key = `${cellKey(lecture.cell)}|${lecture.level}`
        if (seen.has(key)) continue
        seen.add(key)
        reads.push({ cell: lecture.cell, level: lecture.level })
      }
      for (const { cell, niveauCible } of couche.cellulesRecalcul) {
        for (const niveau of niveauxMembresFiltre(couche.filtre, niveauCible)) {
          const key = `${cellKey(cell)}|${niveau}`
          if (seen.has(key)) continue
          seen.add(key)
          reads.push({ cell, level: niveau })
        }
      }
    }
  }
  if (spec.bars) {
    const niveauDefaut = niveauCahier ?? 'region'
    const seen = new Set<string>()
    const reads: CelluleRefRead[] = []
    const cellulesRecalcul: Array<{ cell: FigureCell; niveauCible: FigureLevel }> = []
    // Recalculs du filtre de chaque sous-barre (#1453), dans l'ordre écrit.
    const couchesBarres: CoucheFiltre[] = []
    for (const sous of sousBarres(spec.bars)) {
      const barre = sous.barre
      const couche: CoucheFiltre = { filtre: barre.filtre, cellulesRecalcul: [] }
      couchesBarres.push(couche)
      for (const segment of barre.segments) {
        const level = niveauLecteurBinding(segment.territory, niveauDefaut)
        const key = `${cellKey(segment.cell)}|${level}`
        if (!seen.has(key)) {
          seen.add(key)
          reads.push({ cell: segment.cell, level })
        }
        cellulesRecalcul.push({ cell: segment.cell, niveauCible: level })
        couche.cellulesRecalcul.push({ cell: segment.cell, niveauCible: level })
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
  }
  if (spec.courbe) {
    // La Courbe lit chaque série × chaque valeur déclarée de son axe, au niveau
    // de son territoire ; sans découverte, l'axe et ses valeurs sont inconnus
    // et rien n'est inventé. Le repère variable se lit comme une série liée au
    // Cahier et se recalcule sur les niveaux membres du filtre.
    const niveauDefaut = niveauCahier ?? 'region'
    const seen = new Set<string>()
    const reads: CelluleRefRead[] = []
    const cellulesRecalcul: Array<{ cell: FigureCell; niveauCible: FigureLevel }> = []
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
  }
  const reads: CelluleRefRead[] = cellulesDuNuage(spec).map((cell) => ({ cell, level: figureReadLevel(spec) }))
  const cellulesRecalculNuage = cellulesDuNuage(spec).map((cell) => ({ cell, niveauCible: figureReadLevel(spec) }))
  // Le repère variable du Nuage se recalcule sur le focal comme les lignes (#1089 revue B1/B2).
  if (niveauCahier) {
    for (const repere of [spec.reperes?.x, spec.reperes?.y]) {
      if (repere && 'cellule' in repere) {
        cellulesRecalculNuage.push({ cell: repere.cellule, niveauCible: niveauCahier })
      }
    }
  }
  ajouteLecturesFiltre(
    reads,
    new Set(reads.map((r) => `${cellKey(r.cell)}|${r.level}`)),
    [{ filtre: spec.filtre, cellulesRecalcul: cellulesRecalculNuage }],
  )
  // Repères variables (#1369 r16) : lus au niveau du territoire focal, jamais
  // sans territoire — pas de lecture, pas de ligne.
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
}

/** Toutes les lectures d'un ensemble de Figures, une Cellule par niveau. */
export function planFigureReads(
  specs: readonly CahierFigureSpec[],
  niveauCahier?: FigureLevel | null,
  discovery?: readonly FigureDiscoveryResource[],
): CelluleDemand[] {
  return planCelluleRefs(specs.flatMap((spec) => figureReads(spec, niveauCahier, discovery)))
}

/** Acquiert les cohortes de toutes les Figures en une demande dédupliquée. */
export async function acquireFigureCohorts(
  specs: readonly CahierFigureSpec[],
  options: AcquisitionOptions = {},
  niveauCahier?: FigureLevel | null,
  discovery?: readonly FigureDiscoveryResource[],
): Promise<AdmittedCohort[]> {
  return acquireCelluleRefs(specs.flatMap((spec) => figureReads(spec, niveauCahier, discovery)), options)
}
