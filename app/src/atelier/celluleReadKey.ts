/**
 * L'identité UNIQUE d'une lecture de Cellule (#1368), partagée par le stockage
 * (acquisition), la planification (figureReadPlan) et la lecture (grammaire).
 *
 * Une cohorte de niveau est identifiée par sa Cellule et son niveau. Une lecture
 * par étapes lit UN territoire, une Cellule exacte à la fois : sa clé porte en
 * plus le territoire, sinon elle se confondrait avec la cohorte de la même
 * Cellule au même niveau.
 */

import { cellKey, type CellRef } from './state'

/** Une lecture : une Cellule, un niveau, et pour un territoire sa cible exacte. */
export interface CelluleReadIdentity {
  cell: Pick<CellRef, 'resource' | 'coordinates'>
  level: string
  /** Une lecture d'UN territoire (identité producteur), jamais une cohorte entière. */
  territory?: string
}

/** La clé d'une lecture : la même pour le stockage et pour la recherche. */
export function readKey(read: CelluleReadIdentity): string {
  const base = `${cellKey(read.cell)}|${read.level}`
  return read.territory ? `${base}|territory:${read.territory}` : base
}

/** La clé d'une cohorte de niveau (aucune cible de territoire). */
export function cohortKey(
  cell: Pick<CellRef, 'resource' | 'coordinates'>,
  level: string,
): string {
  return readKey({ cell, level })
}

/** La clé d'une lecture d'un territoire exact (une étape d'un axe). */
export function territoryKey(
  cell: Pick<CellRef, 'resource' | 'coordinates'>,
  level: string,
  territory: string,
): string {
  return readKey({ cell, level, territory })
}
