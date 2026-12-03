import { describe, expect, it } from 'vitest'

import type { CahierPagination, CahierPageUnit } from '@/fiche/prototype/cahierPagination'
import { fragmentPageCanonique, resoudreSelectionPage } from '@/fiche/prototype/cahierPagination'
import { chapitreDemandeDepuisAncre } from '@/fiche/content/demandInventory'
import { sousGroupesFiche } from '@/fiche/content/ficheGrammar'
import { CAHIER_ANCRE_SOURCES, lireFragmentCahier } from '@/cahier/pageFragment'
import { CAHIER_PAGE_ACCES_AUX_SERVICES } from '@/cahier/keys'
import { SOURCES_LABEL } from '@/cahier/content'

const pagination: CahierPagination = {
  currentPage: 1,
  totalPages: 13,
  entries: [
    { key: 'acces-aux-services', label: 'Accès aux services', page: 1, anchor: 'figure-lecture' },
    { key: 'partage-de-lespace-public', label: 'Partage de l’espace public', page: 2, anchor: 'figure-partage-de-lespace-public' },
    { key: 'offre-transports-commun', label: 'Offre de transports en commun', page: 3, anchor: 'figure-offre-transports-commun' },
    { key: 'sources', label: SOURCES_LABEL, page: null, anchor: 'figure-sources' },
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

describe('lireFragmentCahier — the one parser (#1286 / H1)', () => {
  it('binds the page-1 anchor key to the ficheGrammar key', () => {
    // The one `figure-lecture` map must name the grammar's page-1 subgroup.
    expect(CAHIER_PAGE_ACCES_AUX_SERVICES).toBe(sousGroupesFiche('mobilite')[0]!.key)
  })
  it('reads the canonical `#p=…[&a=…]` form', () => {
    expect(lireFragmentCahier('#p=partage-de-lespace-public&a=section-reseaux')).toEqual({
      page: 'partage-de-lespace-public', cible: 'section-reseaux',
      pageAncre: null, sectionAncre: null, sources: false,
    })
    expect(lireFragmentCahier('#p=sources')).toMatchObject({ page: 'sources', sources: true })
  })

  it('reads a bare Page anchor, including the page-1 `figure-lecture` and Sources', () => {
    expect(lireFragmentCahier('#figure-partage-de-lespace-public')).toMatchObject({
      page: null, pageAncre: 'partage-de-lespace-public', sources: false,
    })
    expect(lireFragmentCahier('#figure-lecture')).toMatchObject({ pageAncre: 'acces-aux-services' })
    expect(lireFragmentCahier('#figure-sources')).toMatchObject({
      sources: true, cible: CAHIER_ANCRE_SOURCES, pageAncre: 'sources',
    })
  })

  it('reads a bare section anchor, keeping its scroll target', () => {
    expect(lireFragmentCahier('#section-couverture-du-territoire')).toEqual({
      page: null, cible: 'section-couverture-du-territoire',
      pageAncre: 'section-couverture-du-territoire', sectionAncre: 'couverture-du-territoire', sources: false,
    })
  })

  it('is total on an empty or absent hash', () => {
    for (const hash of ['', '#', undefined]) {
      expect(lireFragmentCahier(hash)).toEqual({
        page: null, cible: null, pageAncre: null, sectionAncre: null, sources: false,
      })
    }
  })
})

describe('page selection and chapter demand agree on the shared parser (#1286 / H1, S3)', () => {
  it('both fall back to the first Page on an unknown `#p=`', () => {
    expect(resoudreSelectionPage('#p=nope', pagination, units)).toEqual({ key: 'acces-aux-services' })
    expect(chapitreDemandeDepuisAncre('mobilite', '#p=nope')).toBe('acces-aux-services')
    expect(chapitreDemandeDepuisAncre('mobilite', '#p=nope', units)).toBe('acces-aux-services')
  })

  it('both drop the target with an unknown `#p=` and an `a=` (S3)', () => {
    // It scrolls to the first Page's heading, never to an element that is absent.
    expect(resoudreSelectionPage('#p=nope&a=section-x', pagination, units)).toEqual({ key: 'acces-aux-services' })
    expect(chapitreDemandeDepuisAncre('mobilite', '#p=nope&a=section-x', units)).toBe('acces-aux-services')
  })

  it('both agree that `p=sources` selects Sources and demands no chapter', () => {
    const selection = resoudreSelectionPage('#p=sources', pagination, units)
    expect(selection.key).toBe('sources')
    expect(chapitreDemandeDepuisAncre('mobilite', '#p=sources', units)).toBeUndefined()
  })

  it('both resolve an in-page section anchor to its owning Page/chapter', () => {
    expect(resoudreSelectionPage('#section-reseaux', pagination, units))
      .toEqual({ key: 'partage-de-lespace-public', cible: 'section-reseaux' })
    expect(chapitreDemandeDepuisAncre('mobilite', '#section-reseaux', units)).toBe('partage-de-lespace-public')
  })
})

