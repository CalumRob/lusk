/**
 * THROWAWAY #1039 — the one place for the fixed, app-owned presentation copy of
 * the two Habitat sections. The titles do not depend on the territory level
 * (commune, EPCI, département), the cloud view, or the comparison state.
 */

export const HABITAT_SRU_COPY = {
  sectionTitle: 'Vingt pour cent de quoi ?',
  figures: {
    status: 'Face à la loi SRU',
    bars: 'Deux bases, un même parc',
    cloud: 'Le parc social, territoire par territoire',
  },
} as const

export const HABITAT_PRODUITS_COPY = {
  sectionTitle: 'Plus ou moins social',
  figures: {
    composition: 'Le parc par type de logement social',
    stock: 'Le parc depuis 2012',
    firstLettings: 'Les nouveaux logements, plus ou moins sociaux',
  },
  /** Value axis of the first-letting figure. It has no x title: the categories are the products. */
  firstLettingsYAxisTitle: 'Mises en location 2015–24 (%)',
  /** The section's argument, then the survivor caveat folded into the second paragraph. */
  prose: [
    'Un logement social n’est pas l’autre. Selon son financement (HLM d’avant 1977, PLAI, PLUS ou PLS), il se loue plus ou moins cher et vise des ménages plus ou moins modestes.',
    'Voici de quoi le parc est fait, comment il a évolué depuis 2012, et ce qui y est entré depuis 2015. Seuls comptent les logements encore au parc en 2025 : ce n’est pas la production de chaque année.',
  ],
} as const
