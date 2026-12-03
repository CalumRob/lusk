/**
 * Le fragment d'URL du Cahier : l'unique lecture de `#p=`, `#a=`, `#figure-*`
 * et `#section-*` (#1286).
 *
 * La sélection de Page (`resoudreSelectionPage`) et la demande de chapitre
 * (`chapitreDemandeDepuisAncre`) sont deux projections fines de ce même
 * résultat : le parseur ne fait que nommer les candidats que l'URL offre, les
 * appelants appliquent leurs Pages/chapitres connus. Une URL inconnue ne périme
 * rien : chaque projection retombe sur la première Page.
 */

import {
  CAHIER_ANCHOR_URL_KEY,
  CAHIER_FIGURE_PREFIX,
  CAHIER_PAGE_ACCES_AUX_SERVICES,
  CAHIER_PAGE_URL_KEY,
  CAHIER_SECTION_PREFIX,
  CAHIER_SOURCES_ENTRY_ID,
} from './keys'

/** L'ancre `figure-sources` de la partie Sources. */
export const CAHIER_ANCRE_SOURCES = `${CAHIER_FIGURE_PREFIX}${CAHIER_SOURCES_ENTRY_ID}`

/**
 * La seule ancre de Page qui diffère de `figure-<clé>` (#1008).
 *
 * La clé référence `GRAMMAIRE_SOUS_GROUPES_FICHE.mobilite[0].key` ; le spine
 * nomme cette Page `figure-lecture`. La correspondance inverse est dérivée de
 * cette même table, jamais réécrite.
 */
export const CAHIER_ANCRES_PAGES_SPECIALES: Readonly<Record<string, string>> = {
  [CAHIER_PAGE_ACCES_AUX_SERVICES]: `${CAHIER_FIGURE_PREFIX}lecture`,
}

/** L'ancre d'une Page (`figure-<clé>`, page 1 `figure-lecture`). */
export function ancreDePage(key: string): string {
  return CAHIER_ANCRES_PAGES_SPECIALES[key] ?? `${CAHIER_FIGURE_PREFIX}${key}`
}

/** La clé de Page que nomme une ancre (inverse de `ancreDePage`). */
export function pageDAncre(ancre: string): string {
  const speciale = Object.keys(CAHIER_ANCRES_PAGES_SPECIALES)
    .find((key) => CAHIER_ANCRES_PAGES_SPECIALES[key] === ancre)
  if (speciale) return speciale
  return ancre.startsWith(CAHIER_FIGURE_PREFIX) ? ancre.slice(CAHIER_FIGURE_PREFIX.length) : ancre
}

/**
 * Un fragment de Cahier lu, lexicalement seulement.
 *
 * `page` porte la forme canonique `#p=…[&a=…]` (valeur inconnue comprise) ;
 * `pageAncre`/`sectionAncre` portent les deux lectures possibles d'une ancre
 * nue, que l'appelant tranche selon ses identités connues (la Page l'emporte
 * sur la section, comme avant).
 */
export interface CahierFragmentLu {
  /** La valeur de `p=` de la forme canonique `#p=…[&a=…]`, ou null. */
  readonly page: string | null
  /** L'id d'élément visé dans la Page (`a=`, ou une ancre `#section-…`), ou null. */
  readonly cible: string | null
  /** La clé de Page que nomme une ancre nue (`#X`, `#figure-X`), ou null. */
  readonly pageAncre: string | null
  /** La clé de section que nomme une ancre nue (`#section-X` ou `#X`), ou null. */
  readonly sectionAncre: string | null
  /** Le fragment nomme explicitement la partie Sources (`#sources`, `#figure-sources`, `p=sources`). */
  readonly sources: boolean
}

const FRAGMENT_VIDE: CahierFragmentLu = {
  page: null, cible: null, pageAncre: null, sectionAncre: null, sources: false,
}

/** Lit un hash de route, total : tout hash invalide ne nomme aucun candidat. */
export function lireFragmentCahier(hash: string | null | undefined): CahierFragmentLu {
  const raw = (hash ?? '').replace(/^#/, '')
  if (!raw) return FRAGMENT_VIDE

  if (raw.includes('=')) {
    const params = new URLSearchParams(raw)
    const page = params.get(CAHIER_PAGE_URL_KEY)
    if (page !== null) {
      return {
        page,
        cible: params.get(CAHIER_ANCHOR_URL_KEY) ?? null,
        pageAncre: null,
        sectionAncre: null,
        sources: page === CAHIER_SOURCES_ENTRY_ID,
      }
    }
  }

  const ancre = raw
  if (ancre === CAHIER_SOURCES_ENTRY_ID || ancre === CAHIER_ANCRE_SOURCES) {
    return {
      page: null,
      cible: CAHIER_ANCRE_SOURCES,
      pageAncre: CAHIER_SOURCES_ENTRY_ID,
      sectionAncre: null,
      sources: true,
    }
  }

  const sectionAncre = ancre.startsWith(CAHIER_SECTION_PREFIX)
    ? ancre.slice(CAHIER_SECTION_PREFIX.length)
    : ancre
  return {
    page: null,
    cible: ancre.startsWith(CAHIER_SECTION_PREFIX) ? ancre : null,
    pageAncre: pageDAncre(ancre),
    sectionAncre,
    sources: false,
  }
}
