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
    composition: 'Le parc par financement',
    stock: 'Le parc depuis 2012',
    gainLoss: 'Les nouveaux logements, plus ou moins sociaux',
  },
} as const
