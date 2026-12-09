/**
 * The one Statut de Cellule set and its reason copy (ADR-0050 decision 7, #1229 T2).
 *
 * Every fact the API reads answers with one of these five words, whichever store
 * serves the resource; a value exists if and only if the status is `measured`.
 * This module is the only place the app lists them, validates a wire status,
 * words the reason a value is absent, or reads a resource's declared Règle
 * d'absence. Feature adapters and the Atelier ask it; none keeps its own set.
 */

export const CELLULE_STATUSES = ['measured', 'suppressed', 'not_available', 'unsupported', 'not_published'] as const

export type CelluleStatus = (typeof CELLULE_STATUSES)[number]

export function isCelluleStatus(value: unknown): value is CelluleStatus {
  return typeof value === 'string' && (CELLULE_STATUSES as readonly string[]).includes(value)
}

/**
 * The one decision that a Statut de Cellule carries a value: exactly `measured`
 * (CONTEXT.md « Statut de Cellule »: "A value exists if and only if the Cellule
 * is mesurée"). Every adapter and the comparison law ask this, never a status
 * comparison of their own.
 */
export function porteValeur(statut: CelluleStatus): boolean {
  return statut === 'measured'
}

/** The wire status of a fact, or a refusal naming where it was read. */
export function readCelluleStatus(value: unknown, label: string): CelluleStatus {
  if (!isCelluleStatus(value)) throw new Error(`Statut de Cellule invalide : ${label}`)
  return value
}

/** Why a value is absent, in the one wording the fiche and the Atelier share. */
export function celluleStatusReason(status: CelluleStatus): string | null {
  switch (status) {
    case 'suppressed': return 'Valeur masquée selon les règles de diffusion.'
    case 'unsupported': return 'Valeur non prise en charge pour ce territoire.'
    case 'not_available': return 'Valeur non disponible.'
    case 'not_published': return 'Valeur non publiée à ce niveau.'
    case 'measured': return null
  }
}

/**
 * The Règle d'absence a resource declares: what an absent Cellule means.
 * `missing` (the default) says the value is missing, never zero; `no` says a
 * closed membership list, where an absent member is a declared « non ».
 */
export type AbsenceRule = 'missing' | 'no'

export function isAbsenceRule(value: unknown): value is AbsenceRule {
  return value === 'missing' || value === 'no'
}

export function readAbsenceRule(descriptor: unknown, label: string): AbsenceRule | undefined {
  const declared = typeof descriptor === 'object' && descriptor !== null && !Array.isArray(descriptor)
    ? (descriptor as Record<string, unknown>).absence_rule : undefined
  if (declared === undefined) return undefined
  if (!isAbsenceRule(declared)) throw new Error(`Règle d'absence invalide : ${label}`)
  return declared
}

/**
 * What a member with no Cellule reads as. Only a declared `no` says « non »; a
 * resource that declares `missing`, or declares nothing, makes no claim (null).
 */
export function absentMemberReading(rule: AbsenceRule | undefined): false | null {
  return rule === 'no' ? false : null
}
