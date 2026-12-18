import { describe, expect, it } from 'vitest'

import { composerCouleur } from '@/cahier/figure/core/couleurComposition'
import { indexCohorts } from '@/cahier/figure/core/cohortes'
import { composeFigureNuage } from '@/cahier/figure/nuage/modele'
import { composeFigureBarres } from '@/cahier/figure/barres/modele'
import { composeFigureCourbe } from '@/cahier/figure/courbe/modele'
import { cellKey } from '@/atelier/state'
import type { AdmittedCohort } from '@/atelier/types'
import type { Territoire } from '@/payload/types'
import type { FigureDiscoveryResource } from '@/cahier/figure/discovery'
import type { CahierFigureSpec } from '@/cahier/figure/types'

function territoire(code: string, nom: string, extra: Partial<Territoire> = {}): Territoire {
  return { territoire: code, type: 'commune', nom, ...extra } as Territoire
}

function cohort(cell: { resource: string; coordinates: Record<string, string> }, level: string, rows: Array<{ territoire: string; value: number | null; status?: string }>): AdmittedCohort {
  const values = rows.map((r) => ({ territory: r.territoire, value: r.value, status: (r.status ?? (r.value === null ? 'missing' : 'ok')) as any, sources: [] }))
  return {
    key: `${cellKey(cell as any)}|${level}`,
    cell,
    level: level as any,
    availability: { status: 'available' } as any,
    values,
  } as unknown as AdmittedCohort
}

const discovery: FigureDiscoveryResource[] = [{
  resource_id: 'densite',
  label: 'Densité',
  payload_ref: 'densite',
  cellule_ref: { action: 'indicator', indicateur: 'densite' } as any,
  measures: [{ id: 'densite', label: 'Densité', unit: 'hab/km2' }],
  dimensions: [],
  schema: [],
} as any]

function specBase(overrides: Partial<CahierFigureSpec> = {}): CahierFigureSpec {
  return {
    version: 1, mark: 'point', rows: { level: 'commune' },
    encodings: {},
    display: { title: true, axisTitles: true, legend: true, sources: true },
    texts: {},
    ...overrides,
  } as CahierFigureSpec
}

describe('loi couleur unique (#1539 revue)', () => {

  it('numérique: valeur manquante/non numérique jamais colorée, jamais zéro', () => {
    const ref = [territoire('35001', 'Rennes'), territoire('35002', 'Bruz')]
    const cell = { resource: 'densite', coordinates: { indicateur: 'densite' } }
    const c = cohort(cell, 'commune', [{ territoire: '35001', value: 10 }, { territoire: '35002', value: null, status: 'missing' }])
    const spec = specBase({ encodings: { colour: cell as any } })
    const result = composerCouleur({
      spec,
      reference: ref,
      index: indexCohorts([c]),
      discovery,
      contexteFiltre: { reference: ref, cohorts: indexCohorts([c]), discovery, territoireFocal: null } as any,
      cibles: [
        { key: '35001', territory: ref[0]!, level: 'commune' },
        { key: '35002', territory: ref[1]!, level: 'commune' },
      ],
    })
    expect(result.fillByKey.has('35001')).toBe(true)
    expect(result.fillByKey.has('35002')).toBe(false)
    expect(result.colourValueByKey.has('35002')).toBe(false)
    expect(result.colourValueByKey.get('35001')).toBe(10)
  })

  it('numérique: cible sans valeur ne reçoit ni fill ni valeur (jamais zéro)', () => {
    const ref = [territoire('35001', 'Rennes')]
    const cell = { resource: 'densite', coordinates: { indicateur: 'densite' } }
    const c = cohort(cell, 'commune', [{ territoire: '35001', value: null, status: 'missing' }])
    const spec = specBase({ encodings: { colour: cell as any } })
    const result = composerCouleur({
      spec,
      reference: ref,
      index: indexCohorts([c]),
      discovery,
      contexteFiltre: { reference: ref, cohorts: indexCohorts([c]), discovery, territoireFocal: null } as any,
      cibles: [{ key: '35001', territory: ref[0]!, level: 'commune' }],
    })
    expect(result.fillByKey.has('35001')).toBe(false)
    expect(result.colourValueByKey.has('35001')).toBe(false)
  })

  it('référence : ordre du registre (trierCles), catégorie non résolue non colorée et sans entrée de légende', () => {
    // ordre de rencontre : 2 puis 1 puis non résolu ; trierCles(classe-densite) => ordre numérique 1,2
    const ref = [
      { territoire: '22002', type: 'commune', nom: 'Commune B', classe_densite_code: '2', classe_densite_libelle_public: 'Bourgs' } as unknown as Territoire,
      { territoire: '22001', type: 'commune', nom: 'Commune A', classe_densite_code: '1', classe_densite_libelle_public: 'Grand' } as unknown as Territoire,
      { territoire: '29001', type: 'commune', nom: 'Commune C' } as unknown as Territoire,
    ]
    const spec = specBase({ encodings: { colour: { kind: 'reference', attribute: 'classe-densite' } as any } })
    const result = composerCouleur({
      spec,
      reference: ref,
      index: indexCohorts([]),
      discovery,
      contexteFiltre: { reference: ref, cohorts: indexCohorts([]), discovery, territoireFocal: null } as any,
      cibles: [
        { key: 'k-22002', territory: ref[0]!, level: 'commune' },
        { key: 'k-22001', territory: ref[1]!, level: 'commune' },
        { key: 'k-29001', territory: ref[2]!, level: 'commune' },
      ],
    })
    // ordre du registre (1 puis 2), pas ordre de rencontre (2 puis 1)
    expect(result.legendEntries.map((e) => e.key)).toEqual(['1', '2'])
    expect(result.legendEntries.map((e) => e.label)).toEqual(['Grand', 'Bourgs'])
    expect(result.fillByKey.has('k-22001')).toBe(true)
    expect(result.fillByKey.has('k-22002')).toBe(true)
    // non résolue : pas de fill, pas de clé couleur, pas d'entrée fabriquée
    expect(result.fillByKey.has('k-29001')).toBe(false)
    expect(result.colourKeyByKey.has('k-29001')).toBe(false)
    expect(result.legendEntries.some((e) => e.key === '29001' || e.label === 'Commune C')).toBe(false)
  })

  it('numérique: valeur recalculée sur les passants du filtre (membres), pas la valeur directe', () => {
    const ref = [
      { territoire: '200000001', type: 'epci', nom: 'EPCI X', epci: null, departement: '22' } as unknown as Territoire,
      { territoire: '200000002', type: 'epci', nom: 'EPCI Y', epci: null, departement: '29' } as unknown as Territoire,
      { territoire: '22001', type: 'commune', nom: 'A', epci: '200000001', departement: '22' } as unknown as Territoire,
      { territoire: '22002', type: 'commune', nom: 'B', epci: '200000001', departement: '22' } as unknown as Territoire,
      { territoire: '29001', type: 'commune', nom: 'C', epci: '200000002', departement: '29' } as unknown as Territoire,
      { territoire: '22', type: 'departement', nom: 'D22', epci: null, departement: null } as unknown as Territoire,
      { territoire: '29', type: 'departement', nom: 'D29', epci: null, departement: null } as unknown as Territoire,
    ]
    const colourCell = { resource: 'densite', coordinates: { indicateur: 'densite' } }
    // valeur directe EPCI (serait lue sans recalcul) — volontairement différente
    const colourEpci = cohort(colourCell, 'epci', [{ territoire: '200000001', value: 999 }, { territoire: '200000002', value: 999 }])
    // valeurs membres (communes) : la moyenne des passants vaut 10
    const colourCommune = {
      key: `${cellKey(colourCell as any)}|commune`,
      cell: colourCell,
      level: 'commune' as any,
      availability: { status: 'available' } as any,
      combinaison: 'moyenne_des_valeurs',
      values: [
        { territory: '22001', value: 10, status: 'measured', sources: [] },
        { territory: '22002', value: 10, status: 'measured', sources: [] },
        { territory: '29001', value: 100, status: 'measured', sources: [] },
      ],
    } as unknown as AdmittedCohort
    const index = indexCohorts([colourEpci, colourCommune])
    const contexteFiltre = { reference: ref, cohorts: index, discovery, territoireFocal: null } as any
    // filtre membre: seules les communes du dep 22 passent => EPCI 1 garde 22001/22002, EPCI 2 aucun passant
    const analyse1 = { effet: 'membres' as const, exprElaguee: {} as any, niveauCandidats: 'commune' as any, candidats: [ref[2]!, ref[3]!], passants: [ref[2]!, ref[3]!], exclus: false }
    const analyse2 = { effet: 'membres' as const, exprElaguee: {} as any, niveauCandidats: 'commune' as any, candidats: [ref[4]!], passants: [], exclus: true }
    const spec = specBase({ rows: { level: 'epci' } as any, encodings: { colour: colourCell as any } })
    const result = composerCouleur({
      spec,
      reference: ref,
      index,
      discovery,
      contexteFiltre,
      cibles: [
        { key: '200000001', territory: ref[0]!, level: 'epci', analyseFiltre: analyse1 },
        { key: '200000002', territory: ref[1]!, level: 'epci', analyseFiltre: analyse2 },
      ],
    })
    expect(result.colourValueByKey.get('200000001')).toBe(10)
    expect(result.colourValueByKey.get('200000001')).not.toBe(999)
    expect(result.fillByKey.has('200000002')).toBe(false)
  })
})


describe('loi couleur unique — Barres/Courbe alignés sur Nuage (#1539 revue)', () => {
  const ref = [
    { territoire: '22002', type: 'commune', nom: 'Commune B', classe_densite_code: '2', classe_densite_libelle_public: 'Bourgs' } as unknown as Territoire,
    { territoire: '22001', type: 'commune', nom: 'Commune A', classe_densite_code: '1', classe_densite_libelle_public: 'Grand' } as unknown as Territoire,
    { territoire: '29001', type: 'commune', nom: 'Commune C' } as unknown as Territoire,
  ]
  const xCell = { resource: 'densite', coordinates: { indicateur: 'x' } }
  const yCell = { resource: 'densite', coordinates: { indicateur: 'y' } }
  const colourCell = { resource: 'densite', coordinates: { indicateur: 'densite' } }
  const disc: FigureDiscoveryResource[] = [{
    resource_id: 'densite', label: 'Densité', payload_ref: 'densite',
    cellule_ref: { action: 'indicator', indicateur: 'densite' } as any,
    measures: [
      { id: 'x', label: 'X', unit: 'u' },
      { id: 'y', label: 'Y', unit: 'u' },
      { id: 'densite', label: 'Densité', unit: 'hab/km2' },
    ],
    dimensions: [], schema: [],
  } as any]
  const xC = cohort(xCell, 'commune', [{ territoire: '22001', value: 1 }, { territoire: '22002', value: 2 }, { territoire: '29001', value: 3 }])
  const yC = cohort(yCell, 'commune', [{ territoire: '22001', value: 1 }, { territoire: '22002', value: 2 }, { territoire: '29001', value: 3 }])
  const colourC = cohort(colourCell, 'commune', [{ territoire: '22001', value: 10 }, { territoire: '22002', value: 20 }, { territoire: '29001', value: 30 }])
  const cohorts = [xC, yC, colourC]

  it('référence : même ordre de catégories (trierCles) que Nuage, aucune entrée fabriquée', () => {
    const colour = { kind: 'reference', attribute: 'classe-densite' } as any
    const nuage = composeFigureNuage({ spec: specBase({ encodings: { x: xCell as any, y: yCell as any, colour } }), reference: ref, cohorts, discovery: disc, cahierTerritory: null } as any)
    const barres = composeFigureBarres({
      spec: specBase({ mark: 'bar' as any, encodings: { colour }, bars: { orientation: 'colonnes', groupBy: 'territory', bars: [
        { segments: [{ cell: xCell as any, territory: { kind: 'fixed', type: 'commune', id: '22002' } as any }] },
        { segments: [{ cell: xCell as any, territory: { kind: 'fixed', type: 'commune', id: '22001' } as any }] },
        { segments: [{ cell: xCell as any, territory: { kind: 'fixed', type: 'commune', id: '29001' } as any }] },
      ] } as any }),
      reference: ref, cohorts, discovery: disc, cahierTerritory: null,
    } as any)
    const courbe = composeFigureCourbe({
      spec: specBase({ mark: 'line' as any, encodings: { colour }, courbe: { series: [
        { cell: xCell as any, territory: { kind: 'fixed', type: 'commune', id: '22002' } as any },
        { cell: xCell as any, territory: { kind: 'fixed', type: 'commune', id: '22001' } as any },
        { cell: xCell as any, territory: { kind: 'fixed', type: 'commune', id: '29001' } as any },
      ] } as any }),
      reference: ref, cohorts, discovery: disc, cahierTerritory: null,
    } as any)

    const nuageKeys = (nuage.legend?.entries ?? []).map((e) => e.key)
    const nuageLabels = (nuage.legend?.entries ?? []).map((e) => e.label)
    expect(nuageKeys).toEqual(['1', '2'])
    expect(nuageLabels).toEqual(['Grand', 'Bourgs'])

    const barresKeys = (barres.legend?.entries ?? []).map((e) => e.key)
    const barresLabels = (barres.legend?.entries ?? []).map((e) => e.label)
    expect(barresKeys).toEqual(nuageKeys)
    expect(barresLabels).toEqual(nuageLabels)
    expect(barresKeys).not.toContain('29001')
    expect(barresLabels).not.toContain('Commune C')

    const courbeKeys = (courbe.legend?.entries ?? []).map((e) => e.key)
    const courbeLabels = (courbe.legend?.entries ?? []).map((e) => e.label)
    expect(courbeKeys).toEqual(nuageKeys)
    // même catégories (ordre registre) ; libellé peut porter le suffixe de disponibilité propre à Courbe
    expect(courbeLabels.map((l) => l.replace(/ \(non disponible\)$/, ''))).toEqual(nuageLabels)
    expect(courbeKeys).not.toContain('29001')

    const barre29001 = (barres.bars?.bars ?? []).find((b) => b.territory?.id === '29001')
    expect(barre29001?.segments[0]?.fill === undefined || barre29001?.segments[0]?.fill === 'currentColor').toBe(true)

    const serie29001 = (courbe.courbe?.series ?? []).find((s) => s.territory?.id === '29001')
    expect(serie29001?.color === undefined || serie29001?.color === 'currentColor').toBe(true)
  })

  it('référence niveaux mixtes (région fixe sur figure commune) : catégories = union des niveaux, région non colorée, légende présente (Barres/Courbe)', () => {
    const refMixte: Territoire[] = [
      { territoire: '53', type: 'region', nom: 'Bretagne' } as unknown as Territoire,
      { territoire: '35', type: 'departement', nom: 'Ille-et-Vilaine' } as unknown as Territoire,
      { territoire: '35001', type: 'commune', nom: 'Rennes', departement: '35', region: '53' } as unknown as Territoire,
    ]
    const discMixte: FigureDiscoveryResource[] = [{
      resource_id: 'ind',
      label: 'Indicateur',
      payload_ref: 'ind',
      cellule_ref: { action: 'indicator', indicateur: 'ind' } as any,
      measures: [{ id: 'ind', label: 'Indicateur', unit: 'u' }],
      dimensions: [],
      schema: [],
    } as any]
    const cell = { resource: 'ind', coordinates: { indicateur: 'ind' } }
    const cohortsMixte = [
      cohort(cell as any, 'region', [{ territoire: '53', value: 10 }]),
      cohort(cell as any, 'commune', [{ territoire: '35001', value: 20 }]),
    ]
    const colour = { kind: 'reference', attribute: 'departement' } as any

    const barres = composeFigureBarres({
      spec: specBase({ mark: 'bar' as any, rows: { level: 'commune' } as any, encodings: { colour }, bars: { orientation: 'colonnes', groupBy: 'territory', bars: [
        { segments: [{ cell: cell as any, territory: { kind: 'fixed', type: 'region', id: '53' } as any }] },
        { segments: [{ cell: cell as any, territory: { kind: 'fixed', type: 'commune', id: '35001' } as any }] },
      ] } as any }),
      reference: refMixte, cohorts: cohortsMixte, discovery: discMixte, cahierTerritory: null,
    } as any)
    const barreRegion = (barres.bars?.bars ?? []).find((b) => b.territory?.id === '53')
    const barreCommune = (barres.bars?.bars ?? []).find((b) => b.territory?.id === '35001')
    expect(barreCommune?.segments[0]?.fill).toBeTruthy()
    expect(barreCommune?.segments[0]?.fill).not.toBe('currentColor')
    expect(barreRegion?.segments[0]?.fill === undefined || barreRegion?.segments[0]?.fill === 'currentColor').toBe(true)
    expect((barres.legend?.entries ?? []).length).toBeGreaterThan(0)
    expect((barres.legend?.entries ?? []).some((e) => e.key === '35')).toBe(true)
    expect(barres.colourLegend).toBeUndefined()

    const courbe = composeFigureCourbe({
      spec: specBase({ mark: 'line' as any, rows: { level: 'commune' } as any, encodings: { colour }, courbe: { series: [
        { cell: cell as any, territory: { kind: 'fixed', type: 'region', id: '53' } as any },
        { cell: cell as any, territory: { kind: 'fixed', type: 'commune', id: '35001' } as any },
      ] } as any }),
      reference: refMixte, cohorts: cohortsMixte, discovery: discMixte, cahierTerritory: null,
    } as any)
    const serieRegion = (courbe.courbe?.series ?? []).find((s) => s.territory?.id === '53')
    const serieCommune = (courbe.courbe?.series ?? []).find((s) => s.territory?.id === '35001')
    expect(serieCommune?.color).toBeTruthy()
    expect(serieCommune?.color).not.toBe('currentColor')
    expect(serieRegion?.color === undefined || serieRegion?.color === 'currentColor').toBe(true)
    expect((courbe.legend?.entries ?? []).length).toBeGreaterThan(0)
    expect((courbe.legend?.entries ?? []).some((e) => e.key === '35')).toBe(true)
    expect(courbe.colourLegend).toBeUndefined()
  })

  it('numérique : même échelle/couleurs que Nuage pour les mêmes territoires', () => {
    const colour = colourCell as any
    const nuage = composeFigureNuage({ spec: specBase({ encodings: { x: xCell as any, y: yCell as any, colour } }), reference: ref, cohorts, discovery: disc, cahierTerritory: null } as any)
    const barres = composeFigureBarres({
      spec: specBase({ mark: 'bar' as any, encodings: { colour }, bars: { orientation: 'colonnes', groupBy: 'territory', bars: [
        { segments: [{ cell: xCell as any, territory: { kind: 'fixed', type: 'commune', id: '22001' } as any }] },
        { segments: [{ cell: xCell as any, territory: { kind: 'fixed', type: 'commune', id: '22002' } as any }] },
        { segments: [{ cell: xCell as any, territory: { kind: 'fixed', type: 'commune', id: '29001' } as any }] },
      ] } as any }),
      reference: ref, cohorts, discovery: disc, cahierTerritory: null,
    } as any)
    const courbe = composeFigureCourbe({
      spec: specBase({ mark: 'line' as any, encodings: { colour }, courbe: { series: [
        { cell: xCell as any, territory: { kind: 'fixed', type: 'commune', id: '22001' } as any },
        { cell: xCell as any, territory: { kind: 'fixed', type: 'commune', id: '22002' } as any },
        { cell: xCell as any, territory: { kind: 'fixed', type: 'commune', id: '29001' } as any },
      ] } as any }),
      reference: ref, cohorts, discovery: disc, cahierTerritory: null,
    } as any)

    expect(nuage.colourLegend).toBeTruthy()
    expect(barres.colourLegend?.title).toBe(nuage.colourLegend?.title)
    expect(barres.colourLegend?.bands.map((b) => b.label)).toEqual(nuage.colourLegend?.bands.map((b) => b.label))
    expect(courbe.colourLegend?.title).toBe(nuage.colourLegend?.title)
    expect(courbe.colourLegend?.bands.map((b) => b.label)).toEqual(nuage.colourLegend?.bands.map((b) => b.label))

    expect((barres.bars?.bars ?? []).every((b) => b.segments[0]?.fill && b.segments[0]!.fill !== 'currentColor')).toBe(true)
    expect((courbe.courbe?.series ?? []).every((s) => s.color && s.color !== 'currentColor')).toBe(true)
  })

  it('référence + alpha 45 (Barres/Courbe) : la légende porte alpha et clé comme le choix source (#1489, #1539 revue 2)', () => {
    const refAlpha: Territoire[] = [
      { territoire: '35', type: 'departement', nom: 'Ille-et-Vilaine' } as unknown as Territoire,
      { territoire: '35001', type: 'commune', nom: 'Rennes', departement: '35', region: '53' } as unknown as Territoire,
    ]
    const discAlpha: FigureDiscoveryResource[] = [{
      resource_id: 'ind', label: 'Indicateur', payload_ref: 'ind',
      cellule_ref: { action: 'indicator', indicateur: 'ind' } as any,
      measures: [{ id: 'ind', label: 'Indicateur', unit: 'u' }], dimensions: [], schema: [],
    } as any]
    const cell = { resource: 'ind', coordinates: { indicateur: 'ind' } }
    const cohortsAlpha = [cohort(cell as any, 'commune', [{ territoire: '35001', value: 20 }])]
    const colour = { kind: 'reference', attribute: 'departement' } as any

    const barres = composeFigureBarres({
      spec: specBase({ mark: 'bar' as any, rows: { level: 'commune' } as any, encodings: { colour }, bars: { orientation: 'colonnes', groupBy: 'territory', bars: [
        { segments: [{ cell: cell as any, territory: { kind: 'fixed', type: 'commune', id: '35001' } as any, alpha: 45 }] },
      ] } as any }),
      reference: refAlpha, cohorts: cohortsAlpha, discovery: discAlpha, cahierTerritory: null,
    } as any)
    const barEntry = (barres.legend?.entries ?? [])[0] as any
    expect(barEntry.key).toBe('35#alpha-45')
    expect(barEntry.alpha).toBe(45)
    expect(String(barEntry.color)).toContain('45%')

    const courbe = composeFigureCourbe({
      spec: specBase({ mark: 'line' as any, rows: { level: 'commune' } as any, encodings: { colour }, courbe: { series: [
        { cell: cell as any, territory: { kind: 'fixed', type: 'commune', id: '35001' } as any, alpha: 45 },
      ] } as any }),
      reference: refAlpha, cohorts: cohortsAlpha, discovery: discAlpha, cahierTerritory: null,
    } as any)
    const courbeEntry = (courbe.legend?.entries ?? [])[0] as any
    expect(courbeEntry.key).toBe('35#alpha-45')
    expect(courbeEntry.alpha).toBe(45)
    expect(String(courbeEntry.color)).toContain('45%')
  })

  it('continu : la légende a des ticks (pas de bandes), domaine lisible (#1539 revue 2)', () => {
    const refC = [territoire('35001', 'Rennes'), territoire('35002', 'Bruz')]
    const cell = { resource: 'densite', coordinates: { indicateur: 'densite' } }
    const c = cohort(cell, 'commune', [{ territoire: '35001', value: 10 }, { territoire: '35002', value: 20 }])
    const spec = specBase({ encodings: { colour: cell as any }, colours: { scale: { kind: 'sequentielle', mode: 'continu', colors: ['#ffffff', '#000000'] } as any } })
    const result = composerCouleur({
      spec,
      reference: refC,
      index: indexCohorts([c]),
      discovery,
      contexteFiltre: { reference: refC, cohorts: indexCohorts([c]), discovery, territoireFocal: null } as any,
      cibles: [
        { key: '35001', territory: refC[0]!, level: 'commune' },
        { key: '35002', territory: refC[1]!, level: 'commune' },
      ],
    })
    expect(result.colourLegend?.bands ?? []).toEqual([])
    expect((result.colourLegend?.ticks?.length ?? 0)).toBeGreaterThan(0)
  })

  it('référence : missing si un membre de la catégorie manque (any missing) (#1539 revue 3)', () => {
    const ref = [
      { territoire: '35', type: 'departement', nom: 'Ille-et-Vilaine' } as unknown as Territoire,
      { territoire: '35001', type: 'commune', nom: 'Rennes', departement: '35', region: '53' } as unknown as Territoire,
      { territoire: '35002', type: 'commune', nom: 'Bruz', departement: '35', region: '53' } as unknown as Territoire,
    ]
    const disc: FigureDiscoveryResource[] = [{
      resource_id: 'ind', label: 'Indicateur', payload_ref: 'ind',
      cellule_ref: { action: 'indicator', indicateur: 'ind' } as any,
      measures: [{ id: 'ind', label: 'Indicateur', unit: 'u' }], dimensions: [], schema: [],
    } as any]
    const cell = { resource: 'ind', coordinates: { indicateur: 'ind' } }
    const cohorts = [cohort(cell as any, 'commune', [{ territoire: '35001', value: 20 }])] // 35002 manquant
    const colour = { kind: 'reference', attribute: 'departement' } as any

    const barres = composeFigureBarres({
      spec: specBase({ mark: 'bar' as any, rows: { level: 'commune' } as any, encodings: { colour }, bars: { orientation: 'colonnes', groupBy: 'territory', bars: [
        { segments: [{ cell: cell as any, territory: { kind: 'fixed', type: 'commune', id: '35001' } as any }] },
        { segments: [{ cell: cell as any, territory: { kind: 'fixed', type: 'commune', id: '35002' } as any }] },
      ] } as any }),
      reference: ref, cohorts, discovery: disc, cahierTerritory: null,
    } as any)
    expect(((barres.legend?.entries ?? [])[0] as any)?.label).toContain('(non disponible)')

    const courbe = composeFigureCourbe({
      spec: specBase({ mark: 'line' as any, rows: { level: 'commune' } as any, encodings: { colour }, courbe: { series: [
        { cell: cell as any, territory: { kind: 'fixed', type: 'commune', id: '35001' } as any },
        { cell: cell as any, territory: { kind: 'fixed', type: 'commune', id: '35002' } as any },
      ] } as any }),
      reference: ref, cohorts, discovery: disc, cahierTerritory: null,
    } as any)
    expect(((courbe.legend?.entries ?? [])[0] as any)?.label).toContain('(non disponible)')
  })

  it('référence departement sur barres générées (région -> EPCI, nouveaux créneaux) ne boucle pas (#1539)', { timeout: 5000 }, () => {
    const DEPTS = ['22', '29', '35', '56'] as const
    const epcis = Array.from({ length: 61 }, (_, i) => {
      const dept = DEPTS[i % DEPTS.length]
      const id = `2000000${String(i).padStart(2, '0')}`
      return { territoire: id, type: 'epci', nom: `EPCI ${i}`, epci: null, departement: dept } as unknown as Territoire
    })
    const ref: Territoire[] = [
      ...epcis,
      { territoire: '22', type: 'departement', nom: "Côtes-d'Armor" } as unknown as Territoire,
      { territoire: '29', type: 'departement', nom: 'Finistère' } as unknown as Territoire,
      { territoire: '35', type: 'departement', nom: 'Ille-et-Vilaine' } as unknown as Territoire,
      { territoire: '56', type: 'departement', nom: 'Morbihan' } as unknown as Territoire,
      { territoire: '53', type: 'region', nom: 'Bretagne' } as unknown as Territoire,
    ]
    const cell = { resource: 'population', coordinates: { annee: '2023' } }
    const disc: FigureDiscoveryResource[] = [{
      resource_id: 'population', label: 'Population', payload_ref: 'population',
      cellule_ref: { action: 'indicator', indicateur: 'population' } as any,
      measures: [{ id: 'pop', label: 'Population', unit: 'hab' }], dimensions: [], schema: [],
    } as any]
    const cohorts = [cohort(cell as any, 'epci', epcis.map((e, i) => ({ territoire: e.territoire, value: 1000 + i * 100 })))]
    const model = composeFigureBarres({
      spec: specBase({
        mark: 'bar' as any,
        rows: { level: 'commune' } as any,
        encodings: { colour: { kind: 'reference', attribute: 'departement' } as any },
        bars: {
          bars: [{ id: 'g1', barres: [{ id: 'b1', segments: [{ cell: cell as any, territory: { kind: 'generator', source: { kind: 'fixed', type: 'region', id: '53' }, level: 'epci' }, placement: 'nouveaux-groupes' }] }] }],
          orientation: 'colonnes', sort: 'manuel', percentScale: false, nameSource: 'territoire',
        } as any,
      }),
      reference: ref,
      cohorts,
      discovery: disc,
      cahierTerritory: { territoire: '35238', type: 'commune', nom: 'Rennes', epci: '243500139', departement: '35' } as any,
    } as any)
    expect(model.bars?.bars.length).toBe(61)
    // 4 départements présents, légende de référence (pas de bandes numériques)
    expect(model.bars?.legend.length).toBe(4)
    expect(model.colourLegend).toBeUndefined()
  })
})
