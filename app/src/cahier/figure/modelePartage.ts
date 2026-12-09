/**
 * Les helpers purs partagés par les types de Figure (#1369).
 *
 * Extraits de `grammar.ts` sans changement de règle : l'index des cohortes,
 * la résolution d'une valeur de Cellule et le domaine d'un axe. Le Nuage les
 * importe comme avant ; une Figure de Barres les lit par le même module,
 * jamais par une copie.
 */

import type { AdmittedCohort, CohortSource } from '@/atelier/types'
import { cellKey } from '@/atelier/state'
import { celluleStatusReason } from '@/payload/celluleStatus'
import {
  FIGURE_REASON_ABSENT, FIGURE_REASON_MISSING_ROW, FIGURE_REASON_NOT_ACQUIRED,
  FIGURE_REASON_PUBLICATION, FIGURE_REASON_SHAPE,
} from '../content'
import type { CahierFigureSpec, FigureEncoding, FigureLevel } from './types'

/** La résolution d'une Cellule : sa valeur, ou la raison de son absence. */
export interface Resolution {
  value: number | null
  reason: string | null
}

/** Une cohorte indexée une fois : la résolution d'un point est O(1), pas O(n). */
export interface CohortIndex {
  availability: AdmittedCohort['availability']
  rows: ReadonlyMap<string, AdmittedCohort['values'][number]>
}
export type CohortIndexMap = ReadonlyMap<string, CohortIndex>

export function indexCohorts(cohorts: readonly AdmittedCohort[]): CohortIndexMap {
  const index = new Map<string, CohortIndex>()
  for (const cohort of cohorts) {
    index.set(cohort.key, {
      availability: cohort.availability,
      rows: new Map(cohort.values.map((value) => [value.territory, value])),
    })
  }
  return index
}

/** La valeur d'une Cellule pour un territoire, ou la raison de son absence. */
export function resolveCohortValue(
  cell: NonNullable<CahierFigureSpec['encodings']['x']>,
  level: string,
  territoryId: string,
  cohorts: CohortIndexMap,
): Resolution {
  const cohort = cohorts.get(`${cellKey(cell)}|${level}`)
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

/** Toutes les sources servies par les cohortes de ces Cellules, à ce niveau. */
export function sourcesOfCells(
  cells: readonly NonNullable<CahierFigureSpec['encodings'][FigureEncoding]>[],
  level: FigureLevel,
  cohorts: ReadonlyMap<string, AdmittedCohort>,
): CohortSource[] {
  const seen = new Set<string>()
  const sources: CohortSource[] = []
  for (const cell of cells) {
    const cohort = cohorts.get(`${cellKey(cell)}|${level}`)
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
