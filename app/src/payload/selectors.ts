/**
 * The payload selectors — pure functions, the ONLY logic worth locking in
 * the payload layer. Raw payload in, French product strings out. No DOM, no
 * network, no fetch layer here.
 *
 * Vocabulary from CONTEXT.md: territoire, thème, indicateur, rang, vintage.
 * Outputs are French — the product language.
 */

import type { Payload, Territoire } from './types'

/** The reference lookup: id → territoire (the names live here, joined by everything else). */
export function trouverTerritoire(payload: Payload, id: string): Territoire | null {
  return payload.territoires.find((t) => t.territoire === id) ?? null
}

const formateursNombreFR = new Map<string, Intl.NumberFormat>()

/** The one French number formatter of the app; its Intl instance is cached per precision. */
export function formaterNombreFR(
  x: number,
  decimalesMax = 1,
  options: { readonly minimumFractionDigits?: number } = {},
): string {
  const minimum = options.minimumFractionDigits ?? 0
  const maximum = Math.max(minimum, decimalesMax)
  const cle = `${minimum}|${maximum}`
  let formateur = formateursNombreFR.get(cle)
  if (formateur === undefined) {
    formateur = new Intl.NumberFormat('fr-FR', {
      minimumFractionDigits: minimum,
      maximumFractionDigits: maximum,
    })
    formateursNombreFR.set(cle, formateur)
  }
  return formateur.format(x)
}
