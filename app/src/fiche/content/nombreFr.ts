/**
 * Shared `fr-FR` number formatter (#1561): constructing an `Intl.NumberFormat`
 * per displayed value cost several milliseconds per re-render; one cached
 * instance per fraction-digit setting formats identically.
 */
const formateurs = new Map<number, Intl.NumberFormat>()

export function formatNombreFr(value: number, maximumFractionDigits = 1): string {
  let formateur = formateurs.get(maximumFractionDigits)
  if (formateur === undefined) {
    formateur = new Intl.NumberFormat('fr-FR', { maximumFractionDigits })
    formateurs.set(maximumFractionDigits, formateur)
  }
  return formateur.format(value)
}
