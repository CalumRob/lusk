/**
 * La traduction unique des `CohortSource` vers la provenance du Cahier (#1505) :
 * mêmes champs lecteur, même identité `uniqueSources`, jamais l'identifiant
 * technique comme nom.
 */
import { describe, expect, it } from 'vitest'

import type { CohortSource } from '@/cellules/types'
import { provenanceDepuisCohorte, provenancesDepuisCohorte } from '@/fiche/content/sourcesV2'

const SOURCE: CohortSource = {
  sourceId: 'aedar_bretagne',
  name: 'AEDAR',
  vintageId: '2026-v1',
  version: '2026-v1',
  referenceDate: '2026-01-01',
  publicationDate: '2026-09-30',
  licence: 'ODbL',
  url: 'https://example.test/aedar',
}

describe('sourcesV2 — provenance des Cohortes', () => {
  it('traduit une source servie sans jamais exposer son identifiant comme nom', () => {
    expect(provenanceDepuisCohorte(SOURCE)).toEqual({
      sourceId: 'aedar_bretagne',
      source: 'AEDAR',
      version: '2026-v1',
      referenceDate: '2026-01-01',
      publicationDate: '2026-09-30',
      licence: 'ODbL',
      url: 'https://example.test/aedar',
    })
  })

  it('dédoublonne par l’identité partagée `uniqueSources`, dans l’ordre de déclaration', () => {
    const autre: CohortSource = { ...SOURCE, sourceId: 'osm_reseaux', name: 'OpenStreetMap' }
    const resultat = provenancesDepuisCohorte([SOURCE, { ...SOURCE, name: 'Doublon' }, autre])
    expect(resultat.map((provenance) => [provenance.sourceId, provenance.source])).toEqual([
      ['aedar_bretagne', 'AEDAR'],
      ['osm_reseaux', 'OpenStreetMap'],
    ])
  })
})
