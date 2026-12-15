import { describe, expect, it } from 'vitest'

import { composeFigure, recolourFigure } from '@/cahier/figure/grammar'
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
const keys = (focal: string | null = null) => composeFigure({ spec, reference, cohorts, discovery, focusTerritoryId: focal })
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

describe('nuage — Couleur par attribut de référence (#1369 r17)', () => {
  const ref2: Territoire[] = [
    { territoire: '22001', type: 'commune', nom: 'Commune A', epci: '200000001', departement: '22', classe_densite_code: '7', classe_densite_libelle_public: 'Rural dispersé', littoral_code: 'NC' } as Territoire,
    { territoire: '22002', type: 'commune', nom: 'Commune B', epci: '200000001', departement: '22', classe_densite_code: '1', classe_densite_libelle_public: 'Grande ville', littoral_code: 'C' } as Territoire,
    { territoire: '29001', type: 'commune', nom: 'Commune C', epci: null, departement: '29', classe_densite_code: '5', classe_densite_libelle_public: 'Bourgs ruraux', littoral_code: 'NC' } as Territoire,
    { territoire: '200000001', type: 'epci', nom: 'EPCI X', epci: null, departement: '22' } as Territoire,
    { territoire: '22', type: 'departement', nom: 'Département 22', epci: null, departement: null } as Territoire,
    { territoire: '29', type: 'departement', nom: 'Département 29', epci: null, departement: null } as Territoire,
  ]
  const avecCouleur = (attribute: string, colours?: CahierFigureSpec['colours']): CahierFigureSpec => ({
    ...spec,
    encodings: { x: cell, y: cell, colour: { kind: 'reference', attribute } },
    ...(colours ? { colours } : {}),
  })
  const composer = (s: CahierFigureSpec) => composeFigure({ spec: s, reference: ref2, cohorts, discovery })

  it('Littoral : remplissages par catégorie, légende C puis NC en libellés résolus', () => {
    const model = composer(avecCouleur('littoral'))
    expect(model.colourLegend).toBeUndefined()
    expect(model.legend.entries.map((e) => [e.key, e.label])).toEqual([['C', 'Littorale'], ['NC', 'Non littorale']])
    const parCle = new Map(model.points.map((p) => [p.key, p]))
    expect(parCle.get('22001')!.fill).toBe(model.legend.entries[1]!.color)
    expect(parCle.get('22002')!.fill).toBe(model.legend.entries[0]!.color)
    expect(parCle.get('22001')!.fill).not.toBe(parCle.get('22002')!.fill)
  })

  it('Classe de densité : légende triée par code producteur, libellés publics', () => {
    const model = composer(avecCouleur('classe-densite'))
    expect(model.legend.entries.map((e) => [e.key, e.label])).toEqual([
      ['1', 'Grande ville'],
      ['5', 'Bourgs ruraux'],
      ['7', 'Rural dispersé'],
    ])
  })

  it('EPCI : le nom de l’EPCI, jamais son code ; sans EPCI, aucun remplissage', () => {
    const model = composer(avecCouleur('epci'))
    expect(model.legend.entries).toEqual([expect.objectContaining({ key: '200000001', label: 'EPCI X' })])
    const parCle = new Map(model.points.map((p) => [p.key, p]))
    expect(parCle.get('22001')!.fill).toBe(model.legend.entries[0]!.color)
    expect(parCle.get('29001')!.fill).toBeUndefined()
    expect(model.legend.entries.map((e) => e.label)).not.toContain('200000001')
  })

  it('Département : noms résolus depuis la référence', () => {
    const model = composer(avecCouleur('departement'))
    expect(model.legend.entries.map((e) => e.label)).toEqual(['Département 22', 'Département 29'])
  })

  it('une couleur personnalisée par catégorie s’applique à la référence', () => {
    const model = composer(avecCouleur('littoral', { categories: { C: '#123456' } }))
    const parCle = new Map(model.points.map((p) => [p.key, p]))
    expect(parCle.get('22002')!.fill).toBe('#123456')
    expect(model.legend.entries.find((e) => e.key === 'C')!.color).toBe('#123456')
  })

  it('recolourFigure recolore référence et légende sans recomposer (#1369 r18)', () => {
    const model = composer(avecCouleur('littoral'))
    const recolore = recolourFigure(model, avecCouleur('littoral', { categories: { C: '#123123', NC: '#321321' } }))!
    expect(recolore).not.toBeNull()
    const parCle = new Map(recolore.points.map((p) => [p.key, p]))
    expect(parCle.get('22002')!.fill).toBe('#123123')
    expect(parCle.get('22001')!.fill).toBe('#321321')
    expect(recolore.legend.entries.find((e) => e.key === 'C')!.color).toBe('#123123')
    expect(recolore.legend.entries.find((e) => e.key === 'NC')!.color).toBe('#321321')
    // Le modèle d'origine n'est pas muté.
    expect(new Map(model.points.map((p) => [p.key, p])).get('22002')!.fill).not.toBe('#123123')
  })
})

describe('nuage de points — cohorte entière, aucun groupe de comparaison (#1465)', () => {
  const toutesLesCommunes = ['22001', '22002', '29001', '29002']

  it('sans filtre ni focal : les quatre communes au niveau de la Figure', () => {
    expect(keys()).toEqual(toutesLesCommunes)
  })

  it('le focal est mis en évidence quand il est une ligne, sans restreindre la cohorte', () => {
    const model = composeFigure({ spec, reference, cohorts, discovery, focusTerritoryId: '29001' })
    expect(model.points.map((point) => point.key).sort()).toEqual(toutesLesCommunes)
    expect(model.points.filter((point) => point.isFocal).map((point) => point.key)).toEqual(['29001'])
  })

  it('reflète la cohorte entière dans les points, la légende et les non-tracées', () => {
    const model = composeFigure({ spec, reference, cohorts, discovery })
    expect(model.points.map((point) => point.key).sort()).toEqual(toutesLesCommunes)
    expect(model.legend.entries).toEqual([{ key: 'series', label: 'Communes', marker: 'dot' }])
    expect(model.nonTracees.count).toBe(0)
    expect(model.filterInfo).toMatchObject({ retenues: 4, total: 4 })
  })

  it('les bornes de l’échelle de Couleur se calculent sur les points affichés (#1336)', () => {
    const specColour: CahierFigureSpec = { ...spec, encodings: { x: cell, y: cell, colour: cell },
      colours: { scale: { preset: 'terracotta', mode: 'classes', classes: 5 } } }
    const model = composeFigure({ spec: specColour, reference, cohorts, discovery })
    expect(model.points.map((point) => point.key).sort()).toEqual(toutesLesCommunes)
    expect([...(model.colourLegend?.ticks ?? [])].length).toBeGreaterThan(0)
    // Recolorer garde tous les points affichés.
    const recoloured = recolourFigure(model, { ...specColour,
      colours: { scale: { preset: 'terracotta', mode: 'classes', classes: 4 } } })
    expect(recoloured?.points.map((point) => point.key).sort()).toEqual(toutesLesCommunes)
  })
})

describe('point focal — la maille de la Figure décide (#1274, #1465)', () => {
  const toutesLesCommunes = ['22001', '22002', '29001', '29002']

  it('EPCI territory + commune nuage : cohorte entière, aucun point focal', () => {
    const model = composeFigure({ spec, reference, cohorts, discovery, focusTerritoryId: '200000001' })
    expect(model.points.map((point) => point.key).sort()).toEqual(toutesLesCommunes)
    expect(model.points.some((point) => point.isFocal)).toBe(false)
  })

  it('EPCI territory + EPCI nuage : cohorte EPCI entière, point focal EPCI mis en évidence', () => {
    const model = composeFigure({ spec: specEpci, reference, cohorts: cohortsEpci, discovery,
      focusTerritoryId: '200000001' })
    expect(model.points.map((point) => point.key).sort()).toEqual(['200000001', '200000002'])
    expect(model.points.find((point) => point.isFocal)?.key).toBe('200000001')
  })

  it('commune territory + commune nuage : les quatre communes, pas seulement celles de son EPCI', () => {
    const model = composeFigure({ spec, reference, cohorts, discovery, focusTerritoryId: '22001' })
    expect(model.points.map((point) => point.key).sort()).toEqual(toutesLesCommunes)
    expect(model.points.find((point) => point.isFocal)?.key).toBe('22001')
  })

  it('Région territory + commune nuage : aucun point focal, cohorte entière', () => {
    expect(keys('53')).toEqual(toutesLesCommunes)
    const model = composeFigure({ spec, reference, cohorts, discovery, focusTerritoryId: '53' })
    expect(model.points.some((point) => point.isFocal)).toBe(false)
  })
})
