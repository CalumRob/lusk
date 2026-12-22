/** Le palier téléphone du dialogue de figure (#1606) : même requête que le CSS du squelette. */
export function estTelephone(): boolean {
  return typeof window !== 'undefined'
    && typeof window.matchMedia === 'function'
    && window.matchMedia('(max-width: 760px)').matches
}
