import { describe, expect, it } from 'vitest'

import type { CahierPagination, CahierPageUnit } from '@/fiche/prototype/cahierPagination'
import { fragmentPageCanonique, resoudreSelectionPage } from '@/fiche/prototype/cahierPagination'

const pagination: CahierPagination = {
  currentPage: 1,
  totalPages: 13,
  entries: [
    { key: 'acces-aux-services', label: 'Accès aux services', page: 1, anchor: 'figure-lecture' },
    { key: 'partage-de-lespace-public', label: 'Partage de l’espace public', page: 2, anchor: 'figure-partage-de-lespace-public' },
    { key: 'offre-transports-commun', label: 'Offre de transports en commun', page: 3, anchor: 'figure-offre-transports-commun' },
    { key: 'sources', label: 'Carnet des sources', page: null, anchor: 'figure-sources' },
  ],
}

const units: CahierPageUnit[] = [
  { key: 'acces-aux-services', sections: [{ key: 'aedar-access' }, { key: 'aedar-car-overview' }] },
  { key: 'partage-de-lespace-public', sections: [{ key: 'reseaux' }, { key: 'stationnement-ravitaillement' }] },
  { key: 'offre-transports-commun', sections: [{ key: 'couverture-du-territoire' }, { key: 'visiter-la-bretagne' }] },
]

describe('resoudreSelectionPage — one Page at a time (#1286)', () => {
  it('defaults to the first Page when the hash carries nothing', () => {
    expect(resoudreSelectionPage('', pagination, units)).toEqual({ key: 'acces-aux-services' })
    expect(resoudreSelectionPage(undefined, pagination, units)).toEqual({ key: 'acces-aux-services' })
    expect(resoudreSelectionPage('#', pagination, units)).toEqual({ key: 'acces-aux-services' })
  })

  it('reads the canonical explicit `#p=<page-key>` selection', () => {
    expect(resoudreSelectionPage('#p=partage-de-lespace-public', pagination, units)).toEqual({ key: 'partage-de-lespace-public' })
    expect(resoudreSelectionPage('#p=offre-transports-commun&a=section-couverture-du-territoire', pagination, units))
      .toEqual({ key: 'offre-transports-commun', cible: 'section-couverture-du-territoire' })
    expect(resoudreSelectionPage('#p=sources', pagination, units)).toEqual({ key: 'sources' })
  })

  it('falls back to the first Page for an unknown `#p=` value', () => {
    expect(resoudreSelectionPage('#p=nope', pagination, units)).toEqual({ key: 'acces-aux-services' })
    expect(resoudreSelectionPage('#p=', pagination, units)).toEqual({ key: 'acces-aux-services', cible: undefined })
  })

  it('resolves a bare Page anchor to its Page', () => {
    expect(resoudreSelectionPage('#partage-de-lespace-public', pagination, units))
      .toEqual({ key: 'partage-de-lespace-public', cible: 'figure-partage-de-lespace-public' })
    expect(resoudreSelectionPage('#figure-partage-de-lespace-public', pagination, units))
      .toEqual({ key: 'partage-de-lespace-public', cible: 'figure-partage-de-lespace-public' })
    expect(resoudreSelectionPage('#figure-offre-transports-commun', pagination, units))
      .toEqual({ key: 'offre-transports-commun', cible: 'figure-offre-transports-commun' })
    expect(resoudreSelectionPage('#figure-lecture', pagination, units))
      .toEqual({ key: 'acces-aux-services', cible: 'figure-lecture' })
  })

  it('opens in-page anchors on the right Page and keeps the scroll target', () => {
    expect(resoudreSelectionPage('#section-aedar-access', pagination, units))
      .toEqual({ key: 'acces-aux-services', cible: 'section-aedar-access' })
    expect(resoudreSelectionPage('#section-reseaux', pagination, units))
      .toEqual({ key: 'partage-de-lespace-public', cible: 'section-reseaux' })
    expect(resoudreSelectionPage('#section-couverture-du-territoire', pagination, units))
      .toEqual({ key: 'offre-transports-commun', cible: 'section-couverture-du-territoire' })
  })

  it('opens `#figure-sources` on the Sources part', () => {
    expect(resoudreSelectionPage('#figure-sources', pagination, units))
      .toEqual({ key: 'sources', cible: 'figure-sources' })
    expect(resoudreSelectionPage('#sources', pagination, units).key).toBe('sources')
  })
})

describe('fragmentPageCanonique', () => {
  it('round-trips a selection', () => {
    expect(fragmentPageCanonique({ key: 'partage-de-lespace-public' })).toBe('#p=partage-de-lespace-public')
    expect(fragmentPageCanonique({ key: 'sources' })).toBe('#p=sources')
    expect(fragmentPageCanonique({ key: 'acces-aux-services', cible: 'section-aedar-access' }))
      .toBe('#p=acces-aux-services&a=section-aedar-access')
  })
})
