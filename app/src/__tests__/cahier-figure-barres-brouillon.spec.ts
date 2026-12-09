/**
 * Le brouillon de la toile de Barres (#1369) : mutations pures et verrou
 * d'unité, testés sans Vue.
 */
import { describe, expect, it } from 'vitest'

import {
  ajouterBarre, barresVides, definirTerritoire, deplacerBarre, empilerSegment,
  raisonUniteDifferente, retirerSegment, segmentDe, uniteVerrouillee,
} from '@/cahier/figure/barres/brouillon'
import type { FigureDiscoveryResource } from '@/cahier/figure/discovery'

const cellA = { resource: 'a', coordinates: { x: '1' } }
const cellB = { resource: 'b', coordinates: { y: '2' } }

const discovery: FigureDiscoveryResource[] = [
  { resource_id: 'a', label: 'A', unit: '%', cellule: { coordinates: [{ name: 'x', values: [{ value: '1', label: 'Un', unit: '%' }] }] } },
  { resource_id: 'b', label: 'B', unit: 'ans', cellule: { coordinates: [{ name: 'y', values: [{ value: '2', label: 'Deux', unit: 'ans' }] }] } },
]

describe('brouillon de la toile de Barres', () => {
  it('ajoute une barre, empile un segment, retire le dernier segment avec la barre', () => {
    let spec = barresVides()
    spec = ajouterBarre(spec, segmentDe(cellA))
    spec = empilerSegment(spec, 0, segmentDe(cellB))
    expect(spec.bars).toHaveLength(1)
    expect(spec.bars[0]!.segments.map((s) => s.cell)).toEqual([cellA, cellB])
    spec = retirerSegment(spec, 0, 1)
    expect(spec.bars[0]!.segments).toHaveLength(1)
    spec = retirerSegment(spec, 0, 0)
    expect(spec.bars).toHaveLength(0)
  })

  it('déplace une barre et garde les autres', () => {
    let spec = ajouterBarre(ajouterBarre(barresVides(), segmentDe(cellA)), segmentDe(cellB))
    spec = deplacerBarre(spec, 0, 1)
    expect(spec.bars.map((b) => b.segments[0]!.cell)).toEqual([cellB, cellA])
    expect(deplacerBarre(spec, 0, 5)).toBe(spec)
  })

  it('change le rattachement territorial d’un seul segment', () => {
    const spec = ajouterBarre(ajouterBarre(barresVides(), segmentDe(cellA)), segmentDe(cellB))
    const next = definirTerritoire(spec, 1, 0, { kind: 'fixed', type: 'region', id: '53' })
    expect(next.bars[0]!.segments[0]!.territory).toEqual({ kind: 'cahier' })
    expect(next.bars[1]!.segments[0]!.territory).toEqual({ kind: 'fixed', type: 'region', id: '53' })
  })

  it('verrouille l’unité du premier segment et grise les autres unités avec la raison', () => {
    const spec = ajouterBarre(barresVides(), segmentDe(cellA))
    expect(uniteVerrouillee(spec, discovery)).toBe('%')
    expect(uniteVerrouillee(barresVides(), discovery)).toBeNull()
    expect(raisonUniteDifferente('%', 'ans')).toContain('Unité différente')
    expect(raisonUniteDifferente('%', '%')).toBeNull()
    expect(raisonUniteDifferente(null, 'ans')).toBeNull()
  })

  it('une unité inconnue ne contourne jamais le verrou : refusée avec la raison', () => {
    expect(raisonUniteDifferente('km', null)).toContain('Unité inconnue')
    expect(raisonUniteDifferente('km', null)).toContain('km')
    expect(raisonUniteDifferente(null, null)).toContain('Unité inconnue')
    expect(raisonUniteDifferente('km', 'km')).toBeNull()
  })
})
