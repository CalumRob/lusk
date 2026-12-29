/**
 * Le noyau « cohortes » des Figures (#1369, rangé sous `core/` en #1375) :
 * l'index des cohortes, la résolution d'une valeur de Cellule, les sources
 * servies d'un ensemble de Cellules, le domaine d'un axe et le routage des
 * Cellules liées. Nuage et Barres
 * les lisent par ce seul module, jamais par une copie.
 */

import type { AdmittedCohort, CohortSource } from '@/atelier/types'
import type { CelluleRefRead } from '@/cellules'
import { cellKey } from '@/atelier/state'
import { celluleStatusReason } from '@/payload/celluleStatus'
import {
  FIGURE_REASON_ABSENT, FIGURE_REASON_MISSING_ROW, FIGURE_REASON_NOT_ACQUIRED,
  FIGURE_REASON_PUBLICATION, FIGURE_REASON_SHAPE,
} from '../../content'
import type { CahierFigureSpec, FigureCell, FigureLevel } from '../types'
import { cellulesFiltre, lecturesFiltre, niveauxMembresFiltre, type FiltreSpecData } from './filtreNotions'

/**
 * La clé d'index d'une cohorte : le format des clés de l'index
 * (`AdmittedCohort.key`, `indexCohorts`), `cellKey(cellule)|niveau`.
 * DISTINCTE de `cohortKey()` du planificateur (`atelier/figureReadPlan.ts`,
 * délimitée par NUL) : l'une indexe les cohortes acquises, l'autre
 * déduplique les plans de lecture — jamais mélangées ; toute conversion
 * entre les deux mondes passe par cette fonction, en un seul endroit.
 */
export function cleIndexCohorte(
  cell: { resource: string; coordinates: Record<string, string> },
  level: string,
): string {
  return `${cellKey(cell)}|${level}`
}

interface CoucheFiltreLecture {
  filtre: FiltreSpecData | undefined
  cellulesRecalcul: Array<{ cell: FigureCell; niveauCible: FigureLevel }>
}

/** Ajoute les lectures de filtre (prédicats + recalculs membres) sans doublon. */
export function ajouteLecturesFiltre(
  reads: CelluleRefRead[],
  seen: Set<string>,
  couches: CoucheFiltreLecture[],
): void {
  for (const couche of couches) {
    for (const lecture of lecturesFiltre(couche.filtre)) {
      const key = cleIndexCohorte(lecture.cell, lecture.level)
      if (seen.has(key)) continue
      seen.add(key)
      reads.push({ cell: lecture.cell, level: lecture.level })
    }
    for (const { cell, niveauCible } of couche.cellulesRecalcul) {
      for (const niveau of niveauxMembresFiltre(couche.filtre, niveauCible)) {
        const key = cleIndexCohorte(cell, niveau)
        if (seen.has(key)) continue
        seen.add(key)
        reads.push({ cell, level: niveau })
      }
    }
  }
}

/** La résolution d'une Cellule : sa valeur, ou la raison de son absence. */
interface Resolution {
  value: number | null
  reason: string | null
}

/** Une cohorte indexée une fois : la résolution d'un point est O(1), pas O(n). */
export interface CohortIndex {
  availability: AdmittedCohort['availability']
  rows: ReadonlyMap<string, AdmittedCohort['values'][number]>
  echelle?: number
  combinaison?: AdmittedCohort['combinaison']
}

export type CohortIndexMap = ReadonlyMap<string, CohortIndex>

/**
 * Cache par identité de tableau (#1632 item 7) : les cohortes sont remplacées
 * en bloc, jamais mutées (la fusion de `useLectureOrchestration` crée un
 * tableau neuf à chaque acquisition) — le même tableau rend donc toujours le
 * même index, au lieu d’être reconstruit à chaque évaluation de Règle/Choix.
 * `WeakMap` : un tableau abandonné est collecté avec son index.
 */
const indexParTableau = new WeakMap<readonly AdmittedCohort[], CohortIndexMap>()

export function indexCohorts(cohorts: readonly AdmittedCohort[]): CohortIndexMap {
  const cache = indexParTableau.get(cohorts)
  if (cache) return cache
  const index = new Map<string, CohortIndex>()
  for (const cohort of cohorts) {
    index.set(cohort.key, {
      availability: cohort.availability,
      rows: new Map(cohort.values.map((value) => [value.territory, value])),
      ...(cohort.echelle === undefined ? {} : { echelle: cohort.echelle }),
      ...(cohort.combinaison === undefined ? {} : { combinaison: cohort.combinaison }),
    })
  }
  indexParTableau.set(cohorts, index)
  return index
}

/** La valeur d'une Cellule pour un territoire, ou la raison de son absence. */
export function resolveCohortValue(
  cell: NonNullable<CahierFigureSpec['encodings']['x']>,
  level: string,
  territoryId: string,
  cohorts: CohortIndexMap,
): Resolution {
  const cohort = cohorts.get(cleIndexCohorte(cell, level))
  if (!cohort) return { value: null, reason: FIGURE_REASON_NOT_ACQUIRED }
  if (cohort.availability.status === 'publication_unavailable') {
    return { value: null, reason: FIGURE_REASON_PUBLICATION }
  }
  if (cohort.availability.status === 'unsupported_shape') {
    return { value: null, reason: FIGURE_REASON_SHAPE }
  }
  const row = cohort.rows.get(territoryId)
  if (!row) return { value: null, reason: FIGURE_REASON_MISSING_ROW }
  if (row.value === null) {
    return { value: null, reason: celluleStatusReason(row.status) ?? FIGURE_REASON_ABSENT }
  }
  return { value: row.value, reason: null }
}

/**
 * Toutes les Cellules liées d'une Figure, dans un ordre stable, sans doublon.
 * Les Cellules de base et les filtres d'unités viennent de la facette de
 * composition de la marque ; le filtre de figure est ajouté ici. Le dispatch
 * est par marque, avec le repli sur la part absente centralisé dans
 * `compositionMarquePourSpec`.
 */
export function cellulesLieesDepuisComposition(
  spec: CahierFigureSpec,
  base: readonly FigureCell[],
  filtresUnits: readonly (FiltreSpecData | undefined)[],
): FigureCell[] {
  // Les Cellules de prédicat du filtre (#1089) font partie du plan de lecture,
  // récursivement dans l'arbre — changer un seuil ne coûte aucune requête.
  const seen = new Set(base.map((cell) => cellKey(cell)))
  const out = [...base]
  // Filtre de figure, puis filtres d'unités (segments de barres, etc.).
  const filtresSpec = [spec.filtre, ...filtresUnits]
  for (const filtre of filtresSpec) {
    for (const cell of cellulesFiltre(filtre)) {
      const key = cellKey(cell)
      if (seen.has(key)) continue
      seen.add(key)
      out.push(cell)
    }
  }
  return out
}
/** Toutes les sources servies par des lectures (Cellule, niveau), une fois chacune. */
export function sourcesOfReads(
  reads: readonly { cell: FigureCell; level: FigureLevel }[],
  cohorts: ReadonlyMap<string, AdmittedCohort>,
): CohortSource[] {
  const seen = new Set<string>()
  const sources: CohortSource[] = []
  for (const read of reads) {
    const cohort = cohorts.get(cleIndexCohorte(read.cell, read.level))
    if (!cohort || cohort.availability.status !== 'available') continue
    for (const value of cohort.values) {
      for (const source of value.sources) {
        const key = `${source.sourceId}|${source.vintageId ?? ''}|${source.version ?? ''}`
        if (seen.has(key)) continue
        seen.add(key)
        sources.push(source)
      }
    }
  }
  return sources
}

/** Toutes les sources servies par les cohortes de ces Cellules, à ce niveau. */
export function sourcesOfCells(
  cells: readonly FigureCell[],
  level: FigureLevel,
  cohorts: ReadonlyMap<string, AdmittedCohort>,
): CohortSource[] {
  const seen = new Set<string>()
  const sources: CohortSource[] = []
  for (const cell of cells) {
    const cohort = cohorts.get(cleIndexCohorte(cell, level))
    if (!cohort || cohort.availability.status !== 'available') continue
    for (const value of cohort.values) {
      for (const source of value.sources) {
        const key = `${source.sourceId}|${source.vintageId ?? ''}|${source.version ?? ''}`
        if (seen.has(key)) continue
        seen.add(key)
        sources.push(source)
      }
    }
  }
  return sources
}


function pasRond(rough: number): number {
  const exponent = 10 ** Math.floor(Math.log10(rough))
  return [1, 2, 2.5, 5, 10]
    .map((multiple) => multiple * exponent)
    .find((step) => step >= rough) ?? 10 * exponent
}

/**
 * Le domaine d'un axe depuis les valeurs réellement tracées, zéro compris.
 * Une valeur absente n'élargit jamais l'axe : elle n'est pas tracée.
 */
export function domaineIncluantZero(values: readonly number[]): { minimum: number; maximum: number } {
  const finies = values.filter((value) => Number.isFinite(value))
  if (!finies.length) return { minimum: 0, maximum: 1 }
  const low = Math.min(0, ...finies)
  const high = Math.max(0, ...finies)
  if (high === low) return { minimum: low, maximum: low + 1 }
  const step = pasRond((high - low) / 4)
  const minimum = Math.floor(low / step) * step
  let maximum = Math.ceil(high / step) * step
  if (maximum <= minimum) maximum = minimum + step
  return { minimum: Number(minimum.toFixed(10)), maximum: Number(maximum.toFixed(10)) }
}
