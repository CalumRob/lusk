import { describe, expect, it, vi } from 'vitest'

import type { Catalogue, Descripteur } from '@/donnees'
import { decouverteDepuisCatalogue, sourceDepuisDescripteur } from '@/atelier/decouverteV2'
import { sourceTexteSuite } from '@/cahier/figure/sources'

function catalogueSansLibelles(): Catalogue {
  const descripteur: Descripteur = {
    resource_id: 'inconnue_v2',
    unit: '%',
    composable: true,
    axes: [{ name: 'axe_inconnu', keys: ['cle_inconnue'] }],
    valid_combinations: null,
    target_set: 'tous_territoires',
    sources: [{
      source_id: 'src_inconnue', vintage_id: '2023', observation_date: null,
      publication_date: null, license: null, attribution: null,
      url: 'https://example.test/src_inconnue',
    }],
    source_sets: [[1]],
    reference_version: 'ref-v2',
  }
  const entree = {
    id: 'inconnue_v2', descripteur, contentHash: 'h', referenceVersion: 'ref-v2',
    targetSet: 'tous_territoires', rowCount: 1, elementCount: 1, publishedAt: '2026-01-01',
  }
  return { referenceVersion: 'ref-v2', ressources: [entree], parId: new Map([['inconnue_v2', entree]]) }
}

describe('découverte v2 - libellés absents (#1504)', () => {
  it('omet les libellés absents avec un avertissement de développement, jamais l’id technique', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const [ressource] = decouverteDepuisCatalogue(catalogueSansLibelles())
      expect(ressource!.label).toBe('')
      expect(ressource!.cellule!.coordinates[0]!.label).toBe('')
      expect(ressource!.cellule!.coordinates[0]!.values[0]!.label).toBe('')
      expect(warn).toHaveBeenCalled()
      const labels = [
        ressource!.label,
        ressource!.cellule!.coordinates[0]!.label,
        ...ressource!.cellule!.coordinates[0]!.values.map((valeur) => valeur.label),
      ]
      for (const label of labels) {
        expect(label).not.toContain('inconnue_v2')
        expect(label).not.toContain('axe_inconnu')
        expect(label).not.toContain('cle_inconnue')
      }
    } finally {
      warn.mockRestore()
    }
  })
})

describe('sources déclarées v2 (#1514)', () => {
  it('copie attribution et url, et jamais l’identifiant dans le nom lecteur', () => {
    const source = sourceDepuisDescripteur({
      source_id: 'insee_rp',
      vintage_id: '2023',
      observation_date: '2023-01-01',
      publication_date: '2026-06-30',
      license: 'lov2',
      attribution: 'INSEE, RP',
      url: 'https://www.insee.fr/fr/statistiques/9002680',
    })
    expect(source).toMatchObject({
      sourceId: 'insee_rp',
      name: 'INSEE, RP',
      attribution: 'INSEE, RP',
      url: 'https://www.insee.fr/fr/statistiques/9002680',
      version: '2023',
    })
    expect(source.name).not.toContain('insee_rp')
  })

  it('sépare le lien de l’attribution du millésime dans le formatage Atelier', () => {
    expect(sourceTexteSuite({
      sourceId: 'insee_rp', name: 'INSEE, RP', vintageId: '2023',
      version: '2023', attribution: 'INSEE, RP', url: 'https://example.test/insee',
    })).toBe(' (2023)')
    expect(sourceTexteSuite({
      sourceId: 'insee_rp', name: '', vintageId: '2023', version: '2023',
    })).toBe('2023')
  })
})
