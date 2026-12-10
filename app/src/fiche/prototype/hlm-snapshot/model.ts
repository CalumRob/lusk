/** THROWAWAY #1039. Exploration fixture, never a production source contract. */
export type HlmStatus = 'met' | 'deficit' | 'carence' | 'exempt' | 'entrant' | 'near' | 'outside' | 'unknown' | 'discordant'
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
}
export const statusLabels: Record<HlmStatus, string> = {
  met: 'Objectif atteint', deficit: 'Déficitaire', carence: 'Carencée', exempt: 'Exemptée',
  entrant: 'Inventaire non disponible', near: 'Proche du champ SRU', outside: 'Hors champ SRU',
  unknown: 'Proximité à vérifier', discordant: 'Statut et taux discordants',
}
export const statusOrder: HlmStatus[] = ['met', 'deficit', 'carence', 'exempt', 'entrant', 'discordant', 'near', 'outside', 'unknown']
export function statusOf(c: HlmCommune): HlmStatus {
  if (!c.scope) return c.near === true ? 'near' : c.near === false ? 'outside' : 'unknown'
  if (c.exempt) return 'exempt'
  if (c.carence) return 'carence'
  if (c.compliance === 'conforme_flag_below_published_target') return 'discordant'
  if (c.deficit === true) return 'deficit'
  if (c.deficit === false && c.legalRate !== null) return 'met'
  return 'entrant'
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
