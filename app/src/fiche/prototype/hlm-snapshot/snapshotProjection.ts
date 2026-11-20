/** THROWAWAY #1039: local fixture projection, not published comparison evidence.
 * This is deliberately outside renderers. Production will need registered
 * producer comparisons and ranks, not browser reconstruction of policy.
 */
import { ratiosOf, statusOf } from './model'
import type { HlmCommune, HlmStatus } from './model'
export type SnapshotMetric = 'actual' | 'virtual'
/** #1039: comparison-only metrics; the levy reading reuses the same served-rank shape. */
export type LevySnapshotMetric = 'levy' | 'levyPayers' | 'shortfall' | 'levyPerShortfall'
export interface SnapshotRank { position: number; size: number; ties: number; direction: 'plus-est-mieux'; key: string }
export interface SnapshotComparison { mean: number | null; eligible: number; omitted: number; rank: SnapshotRank | null }
export const valueFor = (c: HlmCommune, metric: SnapshotMetric): number | null => {
  const r = ratiosOf(c)
  return r ? metric === 'actual' ? r.x : r.y : null
}
export function snapshotComparison(focal: HlmCommune, group: readonly HlmCommune[], metric: SnapshotMetric): SnapshotComparison {
  return compareSnapshotValues(focal.code, metric, group.map(c => ({ code: c.code, value: valueFor(c, metric) })))
}

export function compareSnapshotValues(code: string, metric: SnapshotMetric | LevySnapshotMetric, group: readonly { code: string; value: number | null }[]): SnapshotComparison {
  const values = group.filter((c): c is { code: string; value: number } => c.value !== null)
  const candidate = values.find(c => c.code === code)
  const rank = candidate && values.length >= 2 ? {
    position: 1 + values.filter(c => c.value > candidate.value).length,
    size: values.length, ties: values.filter(c => c.value === candidate.value).length,
    direction: 'plus-est-mieux' as const, key: `hlm-${metric}-${code}`,
  } : null
  return { mean: values.length ? values.reduce((sum, c) => sum + c.value, 0) / values.length : null,
    eligible: values.length, omitted: group.length - values.length, rank }
}
export function snapshotCategories(group: readonly HlmCommune[]): Record<HlmStatus, number> {
  const result: Record<HlmStatus, number> = { met: 0, deficit: 0, carence: 0, exempt: 0,
    entrant: 0, near: 0, outside: 0, unknown: 0, discordant: 0 }
  for (const c of group) result[statusOf(c)]++
  return result
}
