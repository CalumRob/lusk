/** La requête du palier téléphone du dialogue de figure (#1606) : même requête que le CSS du squelette — source unique, lue par `useMediaQuery` et `estTelephone`. */
export const REQUETE_TELEPHONE = '(max-width: 760px)'

export function estTelephone(): boolean {
  return typeof window !== 'undefined'
    && typeof window.matchMedia === 'function'
    && window.matchMedia(REQUETE_TELEPHONE).matches
}
