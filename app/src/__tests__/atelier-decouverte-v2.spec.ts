import { describe, expect, it, vi } from 'vitest'

import type { Catalogue, Descripteur } from '@/donnees'
import { decouverteDepuisCatalogue } from '@/atelier/decouverteV2'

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
