/** THROWAWAY #1039. Exploration fixture, never a production source contract. */
export type HlmStatus = 'met' | 'deficit' | 'carence' | 'exempt' | 'entrant' | 'no-inventory' | 'near' | 'outside' | 'unknown' | 'discordant'
export interface HlmCommune {
  code: string
  name: string
  epciCode: string
  epciName: string
  epciPartial: boolean
  dept: string
  principal: number
  secondary: number
  vacant: number
  rpls: number | null
  inventory: number | null
  legalRate: number | null
  target: number | null
  scope: boolean
  deficit: boolean | null
  carence: boolean | null
  exempt: boolean | null
  near: boolean | null
  nearReason: string
  classificationNote: string
  compliance: string
  entry?: string
  x: number
  y: number
  /** 2026 SRU levy in EUR for a subject commune; null for non-subjects. */
  levy?: number | null
  /** Missing dwellings for a subject commune; null when not measured or non-subject. */
  shortfall?: number | null
  /**
   * Potentiel fiscal 4 taxes par habitant (€), OFGL exercice 2025 — the PF year
   * of the 2026 levy (L. 302-7 CCH : PF au 01/01/2025). Null for non-subjects.
   */
  pfHab2025?: number | null
  /**
   * First SRU scope year at 1 January, assembled from the stacked ministry
   * vintages 2023–2026 (see build-habitat-sru-fixture.py). Null when already
   * in scope at 01/01/2022 (left-censored) or out of scope.
   */
  entryYear?: number | null
}

/** This prototype reads the 2026 levy (inventory at 01/01/2025). */
export const SRU_LEVY_YEAR = 2026

/**
 * « Nouvel entrant » at the 2026 reading (CCH art. L. 302-7 al. 1): submitted
 * for the first time at 01/01 of entryYear and exempt from the *prélèvement*
 * for its first three levies (entryYear+1 … +3), hence still inside the
 * window when 2026 − entryYear ∈ [0, 3] (2023 cohort: 2026 is its third,
 * last exempt levy; 2026 cohort: entered 01/01/2026, first levy in 2027).
 * Exemptée (L. 302-5 III) and carencée keep their own situations.
 */
export function isNouvelEntrant(c: HlmCommune, levyYear: number = SRU_LEVY_YEAR): boolean {
  return c.scope === true && c.exempt !== true && c.carence !== true
    && c.entryYear !== null && c.entryYear !== undefined
    && levyYear - c.entryYear >= 0 && levyYear - c.entryYear <= 3
}
export const statusLabels: Record<HlmStatus, string> = {
  met: 'Objectif atteint', deficit: 'Déficitaire', carence: 'Carencée', exempt: 'Exemptée',
  entrant: 'Nouvel entrant', 'no-inventory': 'Inventaire non disponible', near: 'Proche du champ SRU', outside: 'Hors champ SRU',
  unknown: 'Proximité à vérifier', discordant: 'Statut et taux discordants',
}
export const statusOrder: HlmStatus[] = ['met', 'deficit', 'carence', 'exempt', 'entrant', 'discordant', 'near', 'outside', 'unknown']
export function statusOf(c: HlmCommune): HlmStatus {
  if (!c.scope) return c.near === true ? 'near' : c.near === false ? 'outside' : 'unknown'
  if (c.exempt) return 'exempt'
  if (c.carence) return 'carence'
  // Nouvel entrant (L. 302-7 window) wins over deficit/met: no window
  // entrant is carencée in the fixture, and carence above still wins if one
  // ever were.
  if (isNouvelEntrant(c)) return 'entrant'
  if (c.compliance === 'conforme_flag_below_published_target') return 'discordant'
  if (c.deficit === true) return 'deficit'
  if (c.deficit === false && c.legalRate !== null) return 'met'
  // Subject with no inventory and outside the entry window: a hidden
  // situation (no badge, no table category, no legend entry), never
  // « Nouvel entrant ». No current fixture commune lands here.
  return 'no-inventory'
}
export function stockOf(c: HlmCommune): number | null { return c.inventory ?? c.rpls }
export function sourceOf(c: HlmCommune): string { return c.inventory !== null ? 'Inventaire SRU' : 'RPLS (repli)' }
export function ratiosOf(c: HlmCommune): { x: number; y: number } | null {
  const n = stockOf(c)
  // The fixture ratios retain unrounded census cells; displayed counts are rounded.
  return n !== null && c.principal > 0 && c.principal + c.secondary > 0
    ? { x: c.inventory !== null ? c.legalRate ?? c.x : c.x, y: c.y } : null
}
export const number = (n: number | null, digits = 0) => n === null ? 'Non disponible'
  : new Intl.NumberFormat('fr-FR', { maximumFractionDigits: digits, minimumFractionDigits: digits }).format(n)
export const percent = (n: number | null) => n === null ? 'Non disponible' : `${number(n, 1)} %`
