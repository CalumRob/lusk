import { describe, expect, it } from 'vitest'

import { construireSommaire, numeroPage } from '@/cahier/sommaire'

/**
 * #1286 / H3 — one composition for the Atelier and the production Cahier:
 * entries, selected index, previous/next neighbours and the two-digit number.
 */
describe('construireSommaire', () => {
  const entrees = [
    { id: 'page-a', label: 'Introduction', numero: 1, page: true },
    { id: 'page-b', label: 'Méthode', numero: 2, page: true },
    { id: 'sources', label: 'Sources', numero: null, page: false },
  ]

  it('numbers Pages on two digits and marks the Sources part with a dash', () => {
    expect(numeroPage(1)).toBe('01')
    expect(numeroPage(12)).toBe('12')
    const sommaire = construireSommaire(entrees, 'page-a')
    expect(sommaire.entrees.map((entree) => entree.numero)).toEqual(['01', '02', '—'])
  })

  it('selects the requested entry and exposes its neighbours, including Sources', () => {
    const sommaire = construireSommaire(entrees, 'page-b')
    expect(sommaire.selection?.id).toBe('page-b')
    expect(sommaire.index).toBe(1)
    expect(sommaire.precedente?.id).toBe('page-a')
    expect(sommaire.suivante?.id).toBe('sources')
  })

  it('offers Sources as the last Page’s next neighbour, and nothing after it', () => {
    const sommaire = construireSommaire(entrees, 'sources')
    expect(sommaire.suivante).toBeNull()
    expect(sommaire.precedente?.id).toBe('page-b')
  })

  it('keeps the first/last flags Page-only, so Sources can never be reordered', () => {
    const sommaire = construireSommaire(entrees, 'page-a')
    expect(sommaire.entrees.map((entree) => [entree.id, entree.premiere, entree.derniere])).toEqual([
      ['page-a', true, false],
      ['page-b', false, true],
      ['sources', false, false],
    ])
  })

  it('falls back to the first entry when the selection no longer exists', () => {
    const sommaire = construireSommaire(entrees, 'gone')
    expect(sommaire.selection?.id).toBe('page-a')
    expect(sommaire.index).toBe(0)
    expect(sommaire.precedente).toBeNull()
  })
})
