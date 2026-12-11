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
    /** Fixed labels of the three scalars, in display order, at every territory level. */
    scalarLabels: {
      shortfall: 'Logements manquants',
      levy: 'Prélèvement net 2026',
      gross: 'Brut 2026 reconstitué',
    },
    /** An unknown levy, gross or shortfall reads as a dash, never an invented zero. */
    unknown: '—',
    /** The modelled gross carries this prefix everywhere it is shown. */
    grossPrefix: '≈',
    /** Accessible note on the net scalar of a nouvel entrant ({entryYear} filled by the projection). */
    entrantAriaNote: 'Nouvellement soumise au dispositif SRU le 1er janvier {entryYear} : exonération du prélèvement pendant les trois premiers exercices (art. L. 302-7 CCH) ; elle reste soumise au rattrapage triennal, à taux réduit les premières périodes (art. L. 302-8 CCH).',
    /** A window entrant published with a charge anyway: never assert exemption over a positive amount. */
    entrantChargedAriaNote: 'Nouvellement soumise au dispositif SRU le 1er janvier {entryYear} : un prélèvement de {value} est publié pour 2026 malgré la fenêtre d’exonération des trois premiers exercices (art. L. 302-7 CCH).',
    /** Accessible suffix on an aggregate net scalar containing nouvel entrant members. */
    entrantMembersAriaNote: 'Au moins une commune membre est nouvellement soumise au dispositif SRU et exonérée du prélèvement pendant les trois premiers exercices (art. L. 302-7 CCH).',
    entrantMembersChargedAriaNote: 'Au moins une commune membre nouvellement soumise au dispositif SRU est publiée avec un prélèvement malgré la fenêtre d’exonération des trois premiers exercices (art. L. 302-7 CCH).',
    /** Partial-sum disclosures: counts filled by the projection ({known}/{excluded}). */
    partialGrossAriaNote: 'Brut calculé sur {known} commune(s) soumise(s), {excluded} sans inventaire exclue(s).',
    partialShortfallAriaNote: 'Logements manquants calculés sur {known} commune(s) soumise(s), {excluded} sans inventaire exclue(s).',
    /**
     * Accessible-only explanation of the modelled gross (the scalar has no
     * tooltip): formula, PF year and — for a carencée reading, whose net
     * includes the prefectoral majoration — the legal range bounds.
     */
    brut: {
      singleAriaNote: 'Montant reconstitué : 25 % du potentiel fiscal 2025 × logements manquants, hors majoration ; aucun rang.',
      rangeAriaNote: 'Brut 2026 reconstitué (25 % du potentiel fiscal 2025 × logements manquants), majoration de carence comprise : entre le brut hors majoration — au moins le prélèvement net, les déductions étant positives — et le plafond légal de cinq fois le brut de base (art. L. 302-9-1 CCH) ; le plafond de 5 % ou 7,5 % des dépenses réelles de fonctionnement n’est pas appliqué faute de données communales fiables dans ce prototype ; aucun rang.',
    },
    /** The entrant table category (label + accessible definition). */
    entrantCategory: {
      label: 'Nouveaux entrants',
      definition: 'Commune soumise au dispositif SRU depuis moins de quatre ans, exonérée du prélèvement pendant ses trois premiers exercices (art. L. 302-7 CCH) ; elle reste soumise au rattrapage triennal.',
    },
  },
} as const

/** Entry-kind labels of the stacked entries figure, in stack order (bottom→top). */
const ENTRY_KIND_LABELS = {
  neuve: 'Construction neuve',
  acquisition: 'Acquisition',
  reentree: 'Réentrée après restructuration',
  autre: 'Autre / ambigu',
} as const

export const HABITAT_PRODUITS_COPY = {
  sectionTitle: 'Plus ou moins social',
  figures: {
    composition: 'Le parc par type de logement social',
    stock: 'Le parc depuis 2012',
    firstLettings: 'Entrées dans le parc locatif social, 2015–2024',
  },
  /** Value axis of the entries figure; the period is in the figure title. No x title. */
  firstLettingsYAxisTitle: 'Part des entrées (%)',
  /** Entry-kind labels of the stacked entries figure, in stack order (bottom→top). */
  entryKinds: ENTRY_KIND_LABELS,
  /** Row labels of the section-2 tooltips (the facts come from the projection, the words from here). */
  rows: {
    logements: 'Logements',
    partDuParc: 'Part du parc',
    loyerMoyen: 'Loyer moyen',
    entrees: 'Entrées 2015–2024',
  },
  /** Stock index axes and the legends of the section-2 figures. */
  axes: { stockX: 'Année', stockY: 'Indice (2012 = 100)' },
  legends: { stock: 'Séries de l’indice', products: 'Produits', rings: 'Anneaux', entryKinds: 'Modes d’entrée' },
  descriptions: {
    // Enumerates every entry kind from ENTRY_KIND_LABELS (one source for the
    // names); réentrée is qualified as the strict proxy it is.
    firstLettings: `Part des entrées dans le parc locatif social en 2015–2024, par produit et par mode d’entrée (${ENTRY_KIND_LABELS.neuve.toLowerCase()}, ${ENTRY_KIND_LABELS.acquisition.toLowerCase()}, ${ENTRY_KIND_LABELS.reentree.toLowerCase()} (proxy : bâtiment d’avant 2015 réinscrit au moins 10 ans après achèvement), ${ENTRY_KIND_LABELS.autre.toLowerCase()}), parmi les entrées de chaque territoire sur la période. Le produit lu est le financement initial du logement.`,
  },
  /** The section's argument, then the survivor caveat folded into the second paragraph. */
  prose: [
    'Un logement social n’est pas l’autre. Selon son financement (HLM d’avant 1977, PLAI, PLUS ou PLS), il se loue plus ou moins cher et vise des ménages plus ou moins modestes.',
    'Voici de quoi le parc est fait, comment il a évolué depuis 2012, et ce qui y est entré depuis 2015. Seuls comptent les logements encore au parc en 2025 : ce n’est pas la production de chaque année.',
  ],
} as const
