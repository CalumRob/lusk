/**
 * Le brouillon de la toile de Barres (#1369) : mutations pures et verrou
 * d'unité, testés sans Vue.
 */
import { describe, expect, it } from 'vitest'

import {
  ajouterBarre, appliquerGlisserBarre, assurerIdsBarres, barresVides, definirLibelleBarre, definirTerritoire, deplacerBarre, empilerSegment,
  retirerSegment, segmentDe, uniteVerrouillee,
} from '@/cahier/figure/barres/brouillon'
import { raisonUniteDifferente } from '@/cahier/figure/core/unite'
import { idBarre } from '@/cahier/figure/barres/types'
import type { FigureBarsSpec } from '@/cahier/figure/barres/types'
import type { FigureDiscoveryResource } from '@/cahier/figure/discovery'

const cellA = { resource: 'a', coordinates: { x: '1' } }
const cellB = { resource: 'b', coordinates: { y: '2' } }

const discovery: FigureDiscoveryResource[] = [
  { resource_id: 'a', label: 'A', unit: '%', cellule: { coordinates: [{ name: 'x', values: [{ value: '1', label: 'Un', unit: '%' }] }] } },
  { resource_id: 'b', label: 'B', unit: 'ans', cellule: { coordinates: [{ name: 'y', values: [{ value: '2', label: 'Deux', unit: 'ans' }] }] } },
]

describe('brouillon de la toile de Barres', () => {
  // Les groupes singletons de ce spec : le iᵉ groupe porte la iᵉ barre (place plate = place du groupe).
  const idDe = (spec: ReturnType<typeof barresVides>, index: number) => idBarre(spec.bars[index]!.barres[0]!, index)

  it('une nouvelle Figure de Barres démarre en « Ordre manuel » : « + » ajoute en fin d’axe (#1369)', () => {
    expect(barresVides().sort).toBe('manuel')
    expect(barresVides().orientation).toBe('colonnes')
  })

  it('ajoute une barre, empile un segment, retire le dernier segment avec la barre', () => {
    let spec = barresVides()
    spec = ajouterBarre(spec, segmentDe(cellA))
    spec = empilerSegment(spec, idDe(spec, 0), segmentDe(cellB))
    expect(spec.bars).toHaveLength(1)
    expect(spec.bars[0]!.barres[0]!.segments.map((s) => s.cell)).toEqual([cellA, cellB])
    spec = retirerSegment(spec, idDe(spec, 0), 1)
    expect(spec.bars[0]!.barres[0]!.segments).toHaveLength(1)
    spec = retirerSegment(spec, idDe(spec, 0), 0)
    expect(spec.bars).toHaveLength(0)
  })

  it('chaque barre ajoutée reçoit un id stable, écrit dans la spec', () => {
    const spec = ajouterBarre(ajouterBarre(barresVides(), segmentDe(cellA)), segmentDe(cellB))
    const idsBarres = spec.bars.map((g) => g.barres[0]!.id)
    expect(idsBarres).toEqual([expect.any(String), expect.any(String)])
    expect(new Set(idsBarres).size).toBe(2)
    // Un ancien document sans id reçoit des id dérivés de sa place écrite, puis écrits.
    const ancien = { ...barresVides(), bars: [{ segments: [segmentDe(cellA)] }] } as unknown as FigureBarsSpec
    expect(idBarre({ segments: [segmentDe(cellA)] }, 0)).toBe('barre-0')
    const migre = assurerIdsBarres(ancien)
    expect(migre.bars[0]!.barres[0]!.id).toBe('barre-0')
    expect(migre.bars[0]!.id).toBe('groupe-0')
  })

  it('déplace une barre et garde les autres', () => {
    let spec = ajouterBarre(ajouterBarre(barresVides(), segmentDe(cellA)), segmentDe(cellB))
    spec = deplacerBarre(spec, 0, 1)
    expect(spec.bars.map((g) => g.barres[0]!.segments[0]!.cell)).toEqual([cellB, cellA])
    expect(deplacerBarre(spec, 0, 5)).toBe(spec)
  })

  it('glisser au bord passe le tri des créneaux en « Ordre manuel » en gardant l’ordre dessiné, sans toucher au tri des sous-barres', () => {
    // Spec : A, B, C. Dessin trié décroissant : C, A, B. On glisse B (dernière
    // dessinée) au bord avant de C (première dessinée) : l'ordre écrit devient B, C, A.
    let spec: FigureBarsSpec = { ...barresVides(), sort: 'descendant', sortSousBarres: 'ascendant' }
    spec = ajouterBarre(ajouterBarre(ajouterBarre(spec, segmentDe(cellA)), segmentDe(cellB)), segmentDe(cellA))
    const [a, b, c] = spec.bars.map((groupe, i) => idBarre(groupe.barres[0]!, i))
    const [ga, gb, gc] = spec.bars.map((groupe) => groupe.id!)
    const next = appliquerGlisserBarre(spec, {
      barId: b!, groupeCibleId: gc!, barreCibleId: c!, zone: 'avant', cote: null,
      ordreDessineGroupes: [gc!, ga!, gb!],
    })
    expect(next.sort).toBe('manuel')
    expect(next.sortSousBarres).toBe('ascendant')
    expect(next.bars.map((groupe) => groupe.barres[0]!.id)).toEqual([b, c, a])
  })

  it('écrit le nom d’une barre par son id, le rend à l’auto, et l’oublie quand la barre part', () => {
    let spec = ajouterBarre(ajouterBarre(barresVides(), segmentDe(cellA)), segmentDe(cellB))
    const id = idDe(spec, 1)
    spec = definirLibelleBarre(spec, id, '  Mon nom  ')
    expect(spec.labels).toEqual({ [id]: 'Mon nom' })
    spec = definirLibelleBarre(spec, id, null)
    expect(spec.labels).toBeUndefined()
    spec = definirLibelleBarre(spec, id, 'Encore')
    spec = retirerSegment(spec, id, 0)
    expect(spec.bars).toHaveLength(1)
    expect(spec.labels).toBeUndefined()
  })

  it('change le rattachement territorial d’un seul segment', () => {
    const spec = ajouterBarre(ajouterBarre(barresVides(), segmentDe(cellA)), segmentDe(cellB))
    const next = definirTerritoire(spec, idDe(spec, 1), 0, { kind: 'fixed', type: 'region', id: '53' })
    expect(next.bars[0]!.barres[0]!.segments[0]!.territory).toEqual({ kind: 'cahier' })
    expect(next.bars[1]!.barres[0]!.segments[0]!.territory).toEqual({ kind: 'fixed', type: 'region', id: '53' })
  })

  it('verrouille l’unité du premier segment et grise les autres unités avec la raison', () => {
    const spec = ajouterBarre(barresVides(), segmentDe(cellA))
    expect(uniteVerrouillee(spec, discovery)).toBe('%')
    expect(uniteVerrouillee(barresVides(), discovery)).toBeNull()
    expect(raisonUniteDifferente('%', 'ans')).toContain('Unité différente')
    expect(raisonUniteDifferente('%', '%')).toBeNull()
    // Figure vide : aucune classe n'est encore verrouillée, tout est accepté.
    expect(raisonUniteDifferente(null, 'ans', true)).toBeNull()
    expect(raisonUniteDifferente(null, null, true)).toBeNull()
  })

  it('sans unité est sa propre classe (#1369) : entre sans-unité oui, avec une unité non, et inverse', () => {
    // Première barre sans unité déclarée (verrouillee null, figure non vide).
    expect(raisonUniteDifferente(null, null)).toBeNull()
    expect(raisonUniteDifferente(null, 'km')).toContain("cette figure n'a pas d'unité")
    // Première barre avec une unité : les sans-unité sont refusées.
    expect(raisonUniteDifferente('km', null)).toContain('Sans unité')
    expect(raisonUniteDifferente('km', null)).toContain('km')
    expect(raisonUniteDifferente('km', 'km')).toBeNull()
  })
})
