import { describe, expect, it } from 'vitest'

import { composeFigure, recolourFigure } from '@/cahier/figure/grammar'
import { comparaisonFigure, territoireIdsGroupeComparaison, type MembreGroupeComparaison } from '@/cahier/figure/groupComparison'
import type { AdmittedCohort } from '@/atelier/types'
import type { Territoire } from '@/payload/types'
import type { CahierFigureSpec } from '@/cahier/figure/types'
import { cellKey } from '@/atelier/state'

const reference: Territoire[] = [
  { territoire: '22001', type: 'commune', nom: 'Commune A', epci: '200000001', departement: '22' },
  { territoire: '22002', type: 'commune', nom: 'Commune B', epci: '200000001', departement: '22' },
  { territoire: '29001', type: 'commune', nom: 'Commune C', epci: '200000002', departement: '29' },
  { territoire: '29002', type: 'commune', nom: 'Commune D', epci: '200000002', departement: '29' },
  { territoire: '200000001', type: 'epci', nom: 'EPCI X', departement: '22' },
  { territoire: '200000002', type: 'epci', nom: 'EPCI Y', departement: '29' },
  { territoire: '22', type: 'departement', nom: 'Département 22' },
  { territoire: '29', type: 'departement', nom: 'Département 29' },
  { territoire: '53', type: 'region', nom: 'Bretagne' },
] as Territoire[]

const cell = { resource: 'densite', coordinates: {} }
const discovery = [{ resource_id: 'densite', label: 'Densité', unit: '', sources: [], shapes: [], target_kinds: [], fields: [], intents: [], direction: 'none', allowed_levels: ['commune'], theme_id: '', indicator_id: 'densite' }] as any
const cohorts: AdmittedCohort[] = [{
  key: cellKey(cell) + '|commune', cell, level: 'commune', availability: { status: 'available' },
  values: reference.filter((t) => t.type === 'commune').map((t, i) => ({ territory: t.territoire, type: 'commune', nom: t.nom, value: i + 1, status: 'measured', sources: [] })),
}]
const spec: CahierFigureSpec = {
  prereglage: 'nuage', mark: 'point', rows: { kind: 'level', level: 'commune' },
  encodings: { x: cell, y: cell }, display: { title: true, axisTitles: true, legend: true, sources: true }, texts: {},
}
const specEpci: CahierFigureSpec = { ...spec, rows: { kind: 'level', level: 'epci' } }
const cohortsEpci: AdmittedCohort[] = [{
  key: cellKey(cell) + '|epci', cell, level: 'epci', availability: { status: 'available' },
  values: reference.filter((t) => t.type === 'epci').map((t, i) => ({ territory: t.territoire, type: 'epci', nom: t.nom, value: i + 1, status: 'measured', sources: [] })),
}]
const keys = (group: Set<string> | null, focal: string | null = null) => composeFigure({ spec, reference, cohorts, discovery, focusTerritoryId: focal, groupTerritoryIds: group })
  .points.map((point) => point.key).sort()

describe('nuage — repères par axe (#1369 r15)', () => {
  it('résout chaque emplacement : les deux axes ensemble, aucun libellé par défaut', () => {
    const model = composeFigure({ spec: { ...spec, reperes: { y: { value: 2 }, x: { value: 5, label: ' Seuil X ' } } }, reference, cohorts, discovery })
    expect(model.reperes).toEqual({
      x: { value: 5, label: 'Seuil X', axis: 'x' },
      y: { value: 2, axis: 'y' },
    })
    expect(model.reperes!.y!.label).toBeUndefined()
    expect(composeFigure({ spec, reference, cohorts, discovery }).reperes).toBeUndefined()
  })

  it('un repère variable se lit sur le territoire du Cahier et le suit (#1369 r16)', () => {
    const specVariable: CahierFigureSpec = { ...spec, reperes: { y: { cellule: cell } } }
    const communeB = reference.find((t) => t.territoire === '22002')!
    const communeA = reference.find((t) => t.territoire === '22001')!
    expect(composeFigure({ spec: specVariable, reference, cohorts, discovery, cahierTerritory: communeB }).reperes)
      .toEqual({ y: { value: 2, axis: 'y' } })
    // Changer le territoire du Cahier déplace la ligne.
    expect(composeFigure({ spec: specVariable, reference, cohorts, discovery, cahierTerritory: communeA }).reperes)
      .toEqual({ y: { value: 1, axis: 'y' } })
    // Sans territoire : aucune lecture, aucune ligne.
    expect(composeFigure({ spec: specVariable, reference, cohorts, discovery, cahierTerritory: null }).reperes).toBeUndefined()
    // Territoire sans cohorte à son niveau : valeur absente, rien dessiné.
    const bretagne = reference.find((t) => t.territoire === '53')!
    expect(composeFigure({ spec: specVariable, reference, cohorts, discovery, cahierTerritory: bretagne }).reperes).toBeUndefined()
  })
})

describe('nuage de points - territoires du groupe de comparaison', () => {
  it('garde les communes de lEPCI sélectionné, plus le territoire focal', () => {
    const group = territoireIdsGroupeComparaison({ membres: [{ territory_type: 'epci', territory_id: '200000001' }], niveau: 'commune', reference, focalId: '29001' })
    expect([...group!].sort()).toEqual(['22001', '22002', '29001'])
    expect(keys(group, '29001')).toEqual(['22001', '22002', '29001'])
  })

  it('garde les membres dune sélection personnalisée', () => {
    const members: MembreGroupeComparaison[] = [{ territory_type: 'commune', territory_id: '22001' }, { territory_type: 'commune', territory_id: '29002' }]
    const group = territoireIdsGroupeComparaison({ membres: members, niveau: 'commune', reference, focalId: '29002' })
    expect([...group!].sort()).toEqual(['22001', '29002'])
    expect(keys(group, '29002')).toEqual(['22001', '29002'])
  })

  it('ne filtre pas sans territoire (Cahier ouvert)', () => {
    expect(territoireIdsGroupeComparaison({ membres: undefined, niveau: 'commune', reference, focalId: null })).toBeNull()
    expect(keys(null)).toEqual(['22001', '22002', '29001', '29002'])
  })

  it('ne filtre pas à la Région, où il n’y a pas de comparaison', () => {
    expect(territoireIdsGroupeComparaison({ membres: null, niveau: 'commune', reference, focalId: '53' })).toBeNull()
    expect(keys(null, '53')).toEqual(['22001', '22002', '29001', '29002'])
  })

  it('résout un membre région en toutes les communes du niveau', () => {
    const group = territoireIdsGroupeComparaison({ membres: [{ territory_type: 'region', territory_id: '53' }], niveau: 'commune', reference, focalId: '22001' })
    expect([...group!].sort()).toEqual(['22001', '22002', '29001', '29002'])
  })

  it('reflète la cohorte filtrée dans les points et la légende', () => {
    const group = territoireIdsGroupeComparaison({ membres: [{ territory_type: 'epci', territory_id: '200000002' }], niveau: 'commune', reference, focalId: null })
    const model = composeFigure({ spec, reference, cohorts, discovery, groupTerritoryIds: group })
    expect(model.points.map((point) => point.key).sort()).toEqual(['29001', '29002'])
    expect(model.legend.entries).toEqual([{ key: 'series', label: 'Communes', marker: 'dot' }])
    expect(model.nonTracees.count).toBe(0)
  })

  it('calcule les bornes de l’échelle de Couleur sur le groupe affiché seulement (#1336 + #1274)', () => {
    const specColour: CahierFigureSpec = { ...spec, encodings: { x: cell, y: cell, colour: cell },
      colours: { scale: { preset: 'terracotta', mode: 'classes', classes: 5 } } }
    const group = new Set(['29001', '29002'])
    const filtered = composeFigure({ spec: specColour, reference, cohorts, discovery, groupTerritoryIds: group })
    const all = composeFigure({ spec: specColour, reference, cohorts, discovery })
    const ticksOf = (model: ReturnType<typeof composeFigure>) => [...(model.colourLegend?.ticks ?? [])]
    expect(ticksOf(filtered).length).toBeGreaterThan(0)
    expect(Math.min(...ticksOf(all))).toBeLessThan(Math.min(...ticksOf(filtered)))
    // Recolorer garde les points filtrés.
    const recoloured = recolourFigure(filtered, { ...specColour,
      colours: { scale: { preset: 'terracotta', mode: 'classes', classes: 4 } } })
    expect(recoloured?.points.map((point) => point.key).sort()).toEqual(['29001', '29002'])
  })
})

describe('comparaisonFigure — le filtre suit la maille de la Figure (#1274)', () => {
  const territoireEpci = { territoire: '200000001', type: 'epci' as const }
  const membresEpci: MembreGroupeComparaison[] = [{ territory_type: 'epci', territory_id: '200000001' }]

  it('EPCI territory + commune nuage : no filter, no focal point', () => {
    const comparaison = comparaisonFigure({ niveauFigure: 'commune', territoire: territoireEpci, membres: membresEpci, reference })
    expect(comparaison.groupTerritoryIds).toBeNull()
    expect(comparaison.focusTerritoryId).toBeNull()
    const model = composeFigure({ spec, reference, cohorts, discovery,
      groupTerritoryIds: comparaison.groupTerritoryIds, focusTerritoryId: comparaison.focusTerritoryId })
    expect(model.points.map((point) => point.key).sort()).toEqual(['22001', '22002', '29001', '29002'])
    expect(model.points.some((point) => point.isFocal)).toBe(false)
  })

  it('EPCI territory + EPCI nuage : filtered to the EPCI group, focal point set', () => {
    const comparaison = comparaisonFigure({
      niveauFigure: 'epci', territoire: territoireEpci,
      membres: [{ territory_type: 'epci', territory_id: '200000002' }], reference,
    })
    // Le membre du groupe, plus le territoire focal toujours inclus.
    expect([...comparaison.groupTerritoryIds!].sort()).toEqual(['200000001', '200000002'])
    expect(comparaison.focusTerritoryId).toBe('200000001')
    const model = composeFigure({ spec: specEpci, reference, cohorts: cohortsEpci, discovery,
      groupTerritoryIds: comparaison.groupTerritoryIds, focusTerritoryId: comparaison.focusTerritoryId })
    expect(model.points.map((point) => point.key).sort()).toEqual(['200000001', '200000002'])
    expect(model.points.find((point) => point.isFocal)?.key).toBe('200000001')
  })

  it('commune territory + commune nuage : unchanged behaviour', () => {
    const commune = reference.find((territoire) => territoire.territoire === '22001')!
    const comparaison = comparaisonFigure({ niveauFigure: 'commune', territoire: commune, membres: membresEpci, reference })
    expect([...comparaison.groupTerritoryIds!].sort()).toEqual(['22001', '22002'])
    expect(comparaison.focusTerritoryId).toBe('22001')
    const model = composeFigure({ spec, reference, cohorts, discovery,
      groupTerritoryIds: comparaison.groupTerritoryIds, focusTerritoryId: comparaison.focusTerritoryId })
    expect(model.points.map((point) => point.key).sort()).toEqual(['22001', '22002'])
    expect(model.points.find((point) => point.isFocal)?.key).toBe('22001')
  })
})
