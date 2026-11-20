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
  /** The single commune-level legal line under the status badge and its tooltip words. */
  levy: {
    amountPrefix: 'Prélèvement 2026',
    none: 'Aucun prélèvement',
    communeSingular: 'commune',
    communePlural: 'communes',
    tooltipTitle: 'Prélèvement SRU 2026',
    rows: {
      levy: 'Prélèvement 2026',
      levyMedian: 'Prélèvement médian des communes qui paient',
      levyMedianPeers: 'Prélèvement médian du groupe comparé',
      payerShare: 'Part de communes qui paient',
      payers: 'Communes qui paient',
      shortfall: 'Logements manquants',
      shortfallSum: 'Logements manquants (somme des communes)',
      perShortfall: 'Prélèvement par logement manquant',
    },
    note: 'Rapporté aux logements manquants, le prélèvement est fixé d’après la base fiscale et non d’après ce déficit.',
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
  /** Row labels of the section-2 tooltips (the facts come from the projection, the words from here). */
  rows: {
    logements: 'Logements',
    partDuParc: 'Part du parc',
    loyerMoyen: 'Loyer moyen',
    misesEnLocation: 'Mises en location 2015–2024',
  },
  /** Stock index axes and the legends of the section-2 figures. */
  axes: { stockX: 'Année', stockY: 'Indice (2012 = 100)' },
  legends: { stock: 'Séries de l’indice', products: 'Produits', rings: 'Anneaux' },
  descriptions: {
    firstLettings: 'Part des logements mis en location en 2015–2024, par produit, parmi les logements de chaque territoire mis en location sur la période.',
  },
  /** The section's argument, then the survivor caveat folded into the second paragraph. */
  prose: [
    'Un logement social n’est pas l’autre. Selon son financement (HLM d’avant 1977, PLAI, PLUS ou PLS), il se loue plus ou moins cher et vise des ménages plus ou moins modestes.',
    'Voici de quoi le parc est fait, comment il a évolué depuis 2012, et ce qui y est entré depuis 2015. Seuls comptent les logements encore au parc en 2025 : ce n’est pas la production de chaque année.',
  ],
} as const
