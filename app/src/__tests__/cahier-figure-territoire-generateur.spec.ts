/**
 * Territoire(s) 1/4 (#1487) : le rattachement générateur partagé Barres/Courbes,
 * le comptage pur des membres retenus, et les ops brouillon développer/replier.
 */
import { describe, expect, it } from 'vitest'

import { cellKey } from '@/atelier/state'
import type { AdmittedCohort } from '@/atelier/types'
import { documentInvalidPath } from '@/cahier/document'
import type { FigureDiscoveryResource } from '@/cahier/figure/discovery'
import { composeFigure } from '@/cahier/figure/grammar'
import { compterMembresGenerateur, libelleTerritoireBinding, resoudreTerritoire, sourceDeBinding } from '@/cahier/figure/core/generateur'
import { nomBarreEcrite, nomSerieEcrite } from '@/cahier/figure/core/noms'
import { figureReads, planFigureReads } from '@/cahier/figure/read'
import { combinerFiltresEt, resoudreFiltre, texteAppercuFiltre, type FiltreSpecData } from '@/cahier/figure/core/filtre'
import { definirTerritoire, definirTerritoireBarres, developperSegment, replierSegment } from '@/cahier/figure/barres/brouillon'
import type {
  FigureBarGroupResolu, FigureBarResolu, FigureBarsSpecResolu, FigureTerritoryBinding, FigureTerritorySource,
} from '@/cahier/figure/barres/types'
import { developperSerie, replierSerie } from '@/cahier/figure/courbe/brouillon'
import type { FigureCourbeSerie, FigureCourbeSpec } from '@/cahier/figure/courbe/types'
import { displayedByDefault } from '@/cahier/figure/types'
import type { CahierFigureSpecResolu } from '@/cahier/figure/types'
import { resoudrePartBarres, specStockeeAvecListeDepuisResolue } from '@/cahier/conditions/listeCahier'
import type { Territoire } from '@/payload/types'

const reference: Territoire[] = [
  { territoire: '22001', type: 'commune', nom: 'Commune A', epci: '200000001', departement: '22', classe_densite_code: '7', classe_densite_libelle_public: 'Rural dispersé', littoral_code: 'NC' } as Territoire,
  { territoire: '22002', type: 'commune', nom: 'Commune B', epci: '200000001', departement: '22', classe_densite_code: '1', classe_densite_libelle_public: 'Grande ville', littoral_code: 'C' } as Territoire,
  { territoire: '29001', type: 'commune', nom: 'Commune C', epci: '200000002', departement: '29', classe_densite_code: '7', classe_densite_libelle_public: 'Rural dispersé', littoral_code: 'NC' } as Territoire,
  { territoire: '29002', type: 'commune', nom: 'Commune D', epci: '200000002', departement: '29', classe_densite_code: null, littoral_code: null } as Territoire,
  { territoire: '200000001', type: 'epci', nom: 'EPCI X', epci: null, departement: '22' },
  { territoire: '200000002', type: 'epci', nom: 'EPCI Y', epci: null, departement: '29' },
  { territoire: '22', type: 'departement', nom: 'Département 22', epci: null, departement: null },
  { territoire: '29', type: 'departement', nom: 'Département 29', epci: null, departement: null },
  { territoire: '53', type: 'region', nom: 'Bretagne', epci: null, departement: null },
]

const CELL = { resource: 'indicateur', coordinates: {} }
const CELL2 = { resource: 'indicateur2', coordinates: {} }

const DISCOVERY: FigureDiscoveryResource[] = [
  { resource_id: 'indicateur', label: 'Indicateur', unit: '%', cellule: { coordinates: [], default_point: {} } },
  { resource_id: 'indicateur2', label: 'Indicateur 2', unit: '%', cellule: { coordinates: [], default_point: {} } },
]

const COHORTES: AdmittedCohort[] = [
  {
    key: `${cellKey(CELL)}|commune`, cell: CELL, level: 'commune', availability: { status: 'available' },
    values: [
      { territory: '22001', type: 'commune', nom: 'Commune A', value: 10, status: 'measured', sources: [{ sourceId: 's', name: 'Source' }] },
      { territory: '22002', type: 'commune', nom: 'Commune B', value: 20, status: 'measured', sources: [{ sourceId: 's', name: 'Source' }] },
      { territory: '29001', type: 'commune', nom: 'Commune C', value: 30, status: 'measured', sources: [{ sourceId: 's', name: 'Source' }] },
      { territory: '29002', type: 'commune', nom: 'Commune D', value: null, status: 'not_available', sources: [] },
    ],
  },
  {
    key: `${cellKey(CELL2)}|commune`, cell: CELL2, level: 'commune', availability: { status: 'available' },
    values: [
      { territory: '22001', type: 'commune', nom: 'Commune A', value: 50, status: 'measured', sources: [{ sourceId: 's', name: 'Source' }] },
      { territory: '22002', type: 'commune', nom: 'Commune B', value: 60, status: 'measured', sources: [{ sourceId: 's', name: 'Source' }] },
      { territory: '29001', type: 'commune', nom: 'Commune C', value: 70, status: 'measured', sources: [{ sourceId: 's', name: 'Source' }] },
      { territory: '29002', type: 'commune', nom: 'Commune D', value: null, status: 'not_available', sources: [] },
    ],
  },
  {
    key: `${cellKey(CELL)}|epci`, cell: CELL, level: 'epci', availability: { status: 'available' },
    values: [
      { territory: '200000001', type: 'epci', nom: 'EPCI X', value: 15, status: 'measured', sources: [] },
      { territory: '200000002', type: 'epci', nom: 'EPCI Y', value: 25, status: 'measured', sources: [] },
    ],
  },
  {
    key: `${cellKey(CELL)}|region`, cell: CELL, level: 'region', availability: { status: 'available' },
    values: [
      { territory: '53', type: 'region', nom: 'Bretagne', value: 40, status: 'measured', sources: [] },
    ],
  },
]

const littoralC: FiltreSpecData = {
  conditions: {
    A: { source: { kind: 'reference', attribut: 'littoral', niveau: 'commune' }, condition: { kind: 'dans', valeurs: ['C'] } },
  },
  expression: 'A',
  auto: true,
}

const rural: FiltreSpecData = {
  conditions: {
    A: { source: { kind: 'reference', attribut: 'classe-densite', niveau: 'commune' }, condition: { kind: 'dans', valeurs: ['7'] } },
  },
  expression: 'A',
  auto: true,
}
const aucun: FiltreSpecData = {
  conditions: {
    A: { source: { kind: 'reference', attribut: 'classe-densite', niveau: 'commune' }, condition: { kind: 'dans', valeurs: ['99'] } },
  },
  expression: 'A',
  auto: true,
}

function arbre(filtre: FiltreSpecData | null | undefined) {
  return resoudreFiltre(filtre).arbre
}

function specBarres(territory: FigureTerritoryBinding, extra: Record<string, unknown> = {}): FigureBarsSpecResolu {
  return {
    bars: [{ id: 'g1', barres: [{ id: 'b1', segments: [{ cell: CELL, territory }] }] }],
    orientation: 'colonnes',
    sort: 'manuel',
    percentScale: false,
    nameSource: 'cellule',
    ...extra,
  }
}

function specCourbe(territory: FigureTerritoryBinding): FigureCourbeSpec {
  return {
    series: [{ id: 'serie-a', cell: CELL, territory }],
    axe: 'horizon',
    nameSource: 'cellule',
  }
}

function docFigure(spec: unknown): unknown {
  return {
    type: 'doc',
    content: [{
      type: 'figure',
      attrs: { spec, id: 'f1' },
      content: [
        { type: 'figureTitle', attrs: { auto: true } },
        { type: 'figureSubtitle', attrs: { auto: true } },
        { type: 'figureAxisX', attrs: { auto: true } },
        { type: 'figureAxisY', attrs: { auto: true } },
        { type: 'figureLegend', attrs: { auto: true } },
        { type: 'figureSource', attrs: { auto: true } },
      ],
    }],
  }
}

function docBarres(bars: unknown): unknown {
  return docFigure({
    prereglage: 'barres',
    mark: 'bar',
    rows: { kind: 'level', level: 'region' },
    encodings: {},
    display: displayedByDefault(),
    texts: {},
    bars: {
      bars: [{ id: 'g1', barres: [{ id: 'b1', segments: [{ cell: CELL, territory: bars }] }] }],
      orientation: 'colonnes',
      sort: 'manuel',
      percentScale: false,
      nameSource: 'cellule',
    },
  })
}

function docCourbe(territory: unknown): unknown {
  return docFigure({
    prereglage: 'courbe',
    mark: 'line',
    rows: { kind: 'level', level: 'commune' },
    encodings: {},
    display: displayedByDefault(),
    texts: {},
    courbe: {
      series: [{ id: 'serie-a', cell: CELL, territory }],
      axe: 'horizon',
      nameSource: 'cellule',
    },
  })
}

function figureBarres(
  groupes: FigureBarGroupResolu[],
  override: Partial<CahierFigureSpecResolu> = {},
  barsExtra: Partial<FigureBarsSpecResolu> = {},
): CahierFigureSpecResolu {
  return {
    prereglage: 'barres',
    mark: 'bar',
    rows: { kind: 'level', level: 'region' },
    encodings: {},
    display: displayedByDefault(),
    texts: {},
    bars: {
      bars: groupes,
      orientation: 'colonnes',
      sort: 'manuel',
      percentScale: false,
      nameSource: 'territoire',
      ...barsExtra,
    },
    ...override,
  } as unknown as CahierFigureSpecResolu
}

function composerBarres(spec: CahierFigureSpecResolu, cahier: Territoire | null = null) {
  const modele = composeFigure({ spec, reference, cohorts: COHORTES, discovery: DISCOVERY, cahierTerritory: cahier })
  expect(modele.bars).toBeTruthy()
  return modele.bars!
}

function groupe(id: string, barres: FigureBarGroupResolu['barres']): FigureBarGroupResolu {
  return { id, barres }
}

function barreGen(
  id: string,
  binding: FigureTerritoryBinding,
  placement: 'dans-groupe' | 'nouveaux-groupes',
  extra: Record<string, unknown> = {},
) {
  const { filtre, alpha, ...reste } = extra as { filtre?: FiltreSpecData; alpha?: number } & Record<string, unknown>
  return {
    id,
    segments: [{
      cell: CELL, territory: binding, placement,
      ...(filtre ? { filtre } : {}),
      ...(alpha !== undefined ? { alpha } : {}),
    }],
    ...reste,
  }
}

const GEN_EPCI_X: FigureTerritoryBinding = {
  kind: 'generator', source: { kind: 'fixed', type: 'epci', id: '200000001' }, level: 'commune',
}
const GEN_EPCI_Y: FigureTerritoryBinding = {
  kind: 'generator', source: { kind: 'fixed', type: 'epci', id: '200000002' }, level: 'commune',
}
const GEN_CAHIER: FigureTerritoryBinding = {
  kind: 'generator', source: { kind: 'cahier' }, level: 'commune',
}

const COURBE_CELL = { resource: 'acces_equipements', coordinates: {} }
const COURBE_HORIZONS = ['5', '10']
const COURBE_DISCOVERY: FigureDiscoveryResource[] = [{
  resource_id: 'acces_equipements',
  label: 'Accès aux équipements',
  unit: '%',
  cellule: {
    coordinates: [{
      name: 'horizon',
      values: [
        { value: '5', label: '5 min', unit: 'minutes' },
        { value: '10', label: '10 min', unit: 'minutes' },
      ],
    }],
    default_point: { horizon: '10' },
  },
}]

function cohorteCourbe(horizon: string, level: 'commune' | 'region', rows: Array<[string, number | null]>): AdmittedCohort {
  const cell = { resource: 'acces_equipements', coordinates: { horizon } }
  return {
    key: `${cellKey(cell)}|${level}`, cell, level, availability: { status: 'available' },
    values: rows.map(([territory, value]) => ({
      territory, type: level, nom: territory, value,
      status: value === null ? 'not_available' : 'measured',
      sources: [{ sourceId: 's', name: 'Source' }],
    })),
  }
}

const COURBE_COHORTES: AdmittedCohort[] = COURBE_HORIZONS.flatMap((horizon, index) => [
  cohorteCourbe(horizon, 'commune', [
    ['22001', 10 + index * 10],
    ['22002', 20 + index * 10],
    ['29001', 30 + index * 10],
    ['29002', null],
  ]),
  cohorteCourbe(horizon, 'region', [['53', 50 + index * 10]]),
])

function figureCourbe(
  series: FigureCourbeSerie[],
  override: Partial<CahierFigureSpecResolu> = {},
  courbeExtra: Partial<FigureCourbeSpec> = {},
): CahierFigureSpecResolu {
  return {
    prereglage: 'courbe',
    mark: 'line',
    rows: { kind: 'level', level: 'commune' },
    encodings: {},
    display: displayedByDefault(),
    texts: {},
    courbe: {
      series,
      axe: 'horizon',
      nameSource: 'territoire',
      ...courbeExtra,
    },
    ...override,
  } as unknown as CahierFigureSpecResolu
}

function composerCourbe(spec: CahierFigureSpecResolu, cahier: Territoire | null = null) {
  const modele = composeFigure({
    spec,
    reference,
    cohorts: COURBE_COHORTES,
    discovery: COURBE_DISCOVERY,
    cahierTerritory: cahier,
  })
  expect(modele.courbe).toBeTruthy()
  return modele.courbe!
}

/* --------------------------------------------------------------- schéma */

describe('schéma — rattachement générateur partagé (#1487)', () => {
  it('accepte un générateur Barres (source fixe ou Cahier, niveau explicite, placement sur le segment)', () => {
    const fixe = { kind: 'generator', source: { kind: 'fixed', type: 'epci', id: '200000001' }, level: 'commune' }
    const cahier = { kind: 'generator', source: { kind: 'cahier' }, level: 'commune' }
    expect(documentInvalidPath(docBarres(fixe))).toBeNull()
    expect(documentInvalidPath(docBarres({ ...cahier }))).toBeNull()
    expect(documentInvalidPath(docFigure({
      prereglage: 'barres', mark: 'bar', rows: { kind: 'level', level: 'region' }, encodings: {},
      display: displayedByDefault(), texts: {},
      bars: {
        bars: [{ id: 'g1', barres: [{ id: 'b1', segments: [{ cell: CELL, territory: fixe, placement: 'dans-groupe' }] }] }],
        orientation: 'colonnes', sort: 'manuel', percentScale: false, nameSource: 'cellule',
      },
    }))).toBeNull()
    expect(documentInvalidPath(docFigure({
      prereglage: 'barres', mark: 'bar', rows: { kind: 'level', level: 'region' }, encodings: {},
      display: displayedByDefault(), texts: {},
      bars: {
        bars: [{ id: 'g1', barres: [{ id: 'b1', segments: [{ cell: CELL, territory: fixe, placement: 'nouveaux-groupes' }] }] }],
        orientation: 'colonnes', sort: 'manuel', percentScale: false, nameSource: 'cellule',
      },
    }))).toBeNull()
  })

  it('refuse un générateur mal formé par chemin, et le placement hors générateur', () => {
    expect(documentInvalidPath(docBarres({ kind: 'generator', source: { kind: 'fixed', type: 'epci', id: '200000001' } })))
      .toContain('figure.bars.bars[0].barres[0]')
    expect(documentInvalidPath(docBarres({ kind: 'generator', source: { kind: 'fixed', type: 'epci', id: '200000001' }, level: 'pays' })))
      .toContain('figure.bars.bars[0].barres[0]')
    expect(documentInvalidPath(docBarres({ kind: 'generator', source: { kind: 'cahier' }, level: 'commune', extra: 1 })))
      .toContain('figure.bars.bars[0].barres[0]')
    // Niveau strictement sous la source fixe : une source commune n'a rien sous elle.
    expect(documentInvalidPath(docBarres({ kind: 'generator', source: { kind: 'fixed', type: 'commune', id: '22001' }, level: 'epci' })))
      .toContain('figure.bars.bars[0].barres[0]')
    expect(documentInvalidPath(docBarres({ kind: 'generator', source: { kind: 'fixed', type: 'region', id: '53' }, level: 'region' })))
      .toContain('figure.bars.bars[0].barres[0]')
    // Un générateur ne peut pas être sa propre source.
    expect(documentInvalidPath(docBarres({ kind: 'generator', source: { kind: 'generator', source: { kind: 'cahier' }, level: 'commune' }, level: 'commune' })))
      .toContain('figure.bars.bars[0].barres[0]')
    expect(documentInvalidPath(docFigure({
      prereglage: 'barres', mark: 'bar', rows: { kind: 'level', level: 'region' }, encodings: {},
      display: displayedByDefault(), texts: {},
      bars: {
        bars: [{ id: 'g1', barres: [{ id: 'b1', segments: [{ cell: CELL, territory: { kind: 'fixed', type: 'region', id: '53' }, placement: 'dans-groupe' }] }] }],
        orientation: 'colonnes', sort: 'manuel', percentScale: false, nameSource: 'cellule',
      },
    }))).toContain('figure.bars.bars[0].barres[0]')
    expect(documentInvalidPath(docFigure({
      prereglage: 'barres', mark: 'bar', rows: { kind: 'level', level: 'region' }, encodings: {},
      display: displayedByDefault(), texts: {},
      bars: {
        bars: [{ id: 'g1', barres: [{ id: 'b1', segments: [{ cell: CELL, territory: { kind: 'cahier' }, placement: 'autre' }] }] }],
        orientation: 'colonnes', sort: 'manuel', percentScale: false, nameSource: 'cellule',
      },
    }))).toContain('figure.bars.bars[0].barres[0]')
  })

  it('accepte le générateur sur une série Courbe et refuse la moindre clé en plus', () => {
    const gen = { kind: 'generator', source: { kind: 'fixed', type: 'region', id: '53' }, level: 'commune' }
    expect(documentInvalidPath(docCourbe(gen))).toBeNull()
    expect(documentInvalidPath(docCourbe({ ...gen, extra: 1 }))).toContain('figure.courbe.series[0].territory')
    expect(documentInvalidPath(docCourbe({ ...gen, level: undefined }))).toContain('figure.courbe.series[0].territory')
  })
})

/* ------------------------------------------------------- comptage des membres */

describe('comptage des membres générateurs (#1487)', () => {
  it('source fixe EPCI → communes, sous-ensemble filtré, Inconnu exclu', () => {
    const source: FigureTerritorySource = { kind: 'fixed', type: 'epci', id: '200000001' }
    const sans = compterMembresGenerateur(source, 'commune', null, reference)
    expect(sans.eligibles.map((t) => t.territoire)).toEqual(['22001', '22002'])
    expect(sans.retenus.map((t) => t.territoire)).toEqual(['22001', '22002'])
    const filtre = compterMembresGenerateur(source, 'commune', arbre(rural), reference)
    expect(filtre.eligibles.map((t) => t.territoire)).toEqual(['22001', '22002'])
    expect(filtre.retenus.map((t) => t.territoire)).toEqual(['22001'])

    // EPCI Y : Commune D a une classe de densité absente → Inconnu, jamais retenu.
    const inconnu = compterMembresGenerateur(
      { kind: 'fixed', type: 'epci', id: '200000002' },
      'commune',
      arbre(rural),
      reference,
    )
    expect(inconnu.eligibles.map((t) => t.territoire)).toEqual(['29001', '29002'])
    expect(inconnu.retenus.map((t) => t.territoire)).toEqual(['29001'])
  })

  it('source Cahier : le changement de territoire du Cahier fait suivre l’ensemble', () => {
    const epciX = reference.find((t) => t.territoire === '200000001')!
    const epciY = reference.find((t) => t.territoire === '200000002')!
    const avant = compterMembresGenerateur({ kind: 'cahier' }, 'commune', null, reference, { cahier: epciX })
    expect(avant.retenus.map((t) => t.territoire)).toEqual(['22001', '22002'])
    const apres = compterMembresGenerateur({ kind: 'cahier' }, 'commune', null, reference, { cahier: epciY })
    expect(apres.retenus.map((t) => t.territoire)).toEqual(['29001', '29002'])
  })

  it('zéro membre : filtre qui n’en retient aucun, niveau non inférieur à la source', () => {
    const zero = compterMembresGenerateur(
      { kind: 'fixed', type: 'epci', id: '200000001' },
      'commune',
      arbre(aucun),
      reference,
    )
    expect(zero.eligibles).toHaveLength(2)
    expect(zero.retenus).toEqual([])
    const memeNiveau = compterMembresGenerateur(
      { kind: 'fixed', type: 'epci', id: '200000001' },
      'epci',
      null,
      reference,
    )
    expect(memeNiveau.eligibles).toEqual([])
    expect(memeNiveau.retenus).toEqual([])
  })

  it('filtre effectif cumulé : un arbre figure ∧ barre se compose par le moteur existant', () => {
    const effectif = combinerFiltresEt(arbre(rural), arbre({
      conditions: {
        A: { source: { kind: 'reference', attribut: 'littoral', niveau: 'commune' }, condition: { kind: 'dans', valeurs: ['NC'] } },
      },
      expression: 'A', auto: true,
    }))
    const compte = compterMembresGenerateur(
      { kind: 'fixed', type: 'epci', id: '200000001' },
      'commune',
      effectif,
      reference,
    )
    expect(compte.retenus.map((t) => t.territoire)).toEqual(['22001'])
  })
})

/* ------------------------------------------------------- expansion modèle Barres */

describe('expansion modèle Barres (#1487)', () => {
  it('dans le créneau : une sous-barre membre par territoire retenu, ordre de référence, ids stables dérivés du parent', () => {
    const spec = figureBarres([
      groupe('g1', [barreGen('b1', GEN_EPCI_X, 'dans-groupe')]),
      groupe('g2', [{ id: 'b2', segments: [{ cell: CELL, territory: { kind: 'fixed', type: 'region', id: '53' } }] }]),
    ])
    const bars = composerBarres(spec)
    expect(bars.bars.map((b) => b.id)).toEqual(['b1::22001', 'b1::22002', 'b2'])
    expect(bars.bars.slice(0, 2).map((b) => b.territory?.id)).toEqual(['22001', '22002'])
    expect(bars.bars.slice(0, 2).map((b) => b.segments[0]?.value)).toEqual([10, 20])
    expect(bars.bars.slice(0, 2).map((b) => b.name)).toEqual(['Commune A', 'Commune B'])
    expect(bars.bars.slice(0, 2).map((b) => b.generatedBy)).toEqual(['b1', 'b1'])
    expect(bars.bars[2]!.generatedBy).toBeUndefined()
    expect(bars.groupes.map((g) => g.id)).toEqual(['g1', 'g2'])
    expect(bars.groupes[0]!.barres.map((b) => b.id)).toEqual(['b1::22001', 'b1::22002'])
    // Ids stables d'une composition à l'autre.
    expect(composerBarres(spec).bars.map((b) => b.id)).toEqual(bars.bars.map((b) => b.id))
  })

  it('pile entière développée (même source, niveau, placement) : une sous-barre membre par membre contenant toute la pile', () => {
    const gen: FigureTerritoryBinding = {
      kind: 'generator', source: { kind: 'fixed', type: 'region', id: '53' }, level: 'commune',
    }
    const spec = figureBarres([groupe('g1', [{
      id: 'b1',
      segments: [
        { cell: CELL, territory: gen, placement: 'dans-groupe' },
        { cell: CELL2, territory: gen, placement: 'dans-groupe' },
      ],
    }])])
    const bars = composerBarres(spec)
    expect(bars.bars.map((b) => b.id)).toEqual(['b1::22001', 'b1::22002', 'b1::29001', 'b1::29002'])
    expect(bars.bars.map((b) => b.segments.length)).toEqual([2, 2, 2, 2])
    expect(bars.bars.map((b) => b.generatedBy)).toEqual(['b1', 'b1', 'b1', 'b1'])
    expect(bars.groupes.map((g) => g.id)).toEqual(['g1'])
    expect(bars.groupes[0]!.barres).toHaveLength(4)
    // Ordre écrit de la pile conservé, territoires membres sur chaque segment.
    expect(bars.bars[0]!.segments.map((s) => s.value)).toEqual([10, 50])
    expect(bars.bars[1]!.segments.map((s) => s.value)).toEqual([20, 60])
  })

  it('pile entière en nouveaux créneaux : un créneau membre par membre, pile conservée, résiduels avant/après', () => {
    const gen: FigureTerritoryBinding = {
      kind: 'generator', source: { kind: 'fixed', type: 'region', id: '53' }, level: 'commune',
    }
    const fixe = (id: string): FigureBarResolu => ({
      id, segments: [{ cell: CELL, territory: { kind: 'fixed', type: 'region', id: '53' } }],
    })
    const spec = figureBarres([groupe('g1', [
      fixe('b0'),
      {
        id: 'b1',
        segments: [
          { cell: CELL, territory: gen, placement: 'nouveaux-groupes' },
          { cell: CELL2, territory: gen, placement: 'nouveaux-groupes' },
        ],
      },
      fixe('b2'),
    ])])
    const bars = composerBarres(spec)
    expect(bars.groupes.map((g) => g.id)).toEqual([
      'g1', 'g1::b1::22001', 'g1::b1::22002', 'g1::b1::29001', 'g1::b1::29002', 'g1::suite',
    ])
    expect(bars.groupes[0]!.barres.map((b) => b.id)).toEqual(['b0'])
    expect(bars.groupes[5]!.barres.map((b) => b.id)).toEqual(['b2'])
    for (const groupeMembre of bars.groupes.slice(1, 5)) {
      expect(groupeMembre.barres).toHaveLength(1)
      expect(groupeMembre.barres[0]!.segments).toHaveLength(2)
    }
    expect(bars.groupes[1]!.barres[0]!.segments.map((s) => s.value)).toEqual([10, 50])
  })

  it('sélection partielle d’une pile : sémantique par segment inchangée', () => {
    const spec = figureBarres([groupe('g1', [{
      id: 'b1',
      segments: [
        { cell: CELL, territory: { kind: 'fixed', type: 'region', id: '53' } },
        { cell: CELL2, territory: GEN_EPCI_X, placement: 'dans-groupe' },
      ],
    }])])
    const bars = composerBarres(spec)
    expect(bars.bars.map((b) => b.id)).toEqual(['b1', 'b1::22001', 'b1::22002'])
    expect(bars.bars.map((b) => b.segments.length)).toEqual([1, 1, 1])
  })

  it('pile à niveaux différents : sémantique par segment, jamais répliquée', () => {
    const genEpci: FigureTerritoryBinding = {
      kind: 'generator', source: { kind: 'fixed', type: 'region', id: '53' }, level: 'epci',
    }
    const genCommune: FigureTerritoryBinding = {
      kind: 'generator', source: { kind: 'fixed', type: 'region', id: '53' }, level: 'commune',
    }
    const spec = figureBarres([groupe('g1', [{
      id: 'b1',
      segments: [
        { cell: CELL, territory: genEpci, placement: 'dans-groupe' },
        { cell: CELL2, territory: genCommune, placement: 'dans-groupe' },
      ],
    }])])
    const bars = composerBarres(spec)
    // 2 EPCI + 4 communes, chacun en segment seul : aucun membre à pile de 2.
    expect(bars.bars).toHaveLength(6)
    expect(bars.bars.every((b) => b.segments.length === 1)).toBe(true)
  })

  it('Replier une pile développée restaure la pile d’origine', () => {
    const depart = figureBarres([groupe('g1', [{
      id: 'b1',
      segments: [
        { cell: CELL, territory: { kind: 'fixed', type: 'epci', id: '200000001' } },
        { cell: CELL2, territory: { kind: 'fixed', type: 'epci', id: '200000001' } },
      ],
    }])])
    const departStocke = specStockeeAvecListeDepuisResolue(depart).spec.bars!
    const dev0 = developperSegment(departStocke, 'b1', 0, { level: 'commune', placement: 'dans-groupe' })
    const developpe = developperSegment(dev0, 'b1', 1, { level: 'commune', placement: 'dans-groupe' })
    const docDeveloppe: CahierFigureSpecResolu = { ...depart, bars: resoudrePartBarres(developpe, specStockeeAvecListeDepuisResolue(depart).liste) }
    const modeleDeveloppe = composerBarres(docDeveloppe)
    expect(modeleDeveloppe.bars.map((b) => b.id)).toEqual(['b1::22001', 'b1::22002'])
    expect(modeleDeveloppe.bars.map((b) => b.segments.length)).toEqual([2, 2])

    const replie0 = replierSegment(developpe, 'b1', 0)
    const replie = replierSegment(replie0, 'b1', 1)
    expect(replie.bars[0]!.barres[0]!.segments).toEqual(depart.bars!.bars[0]!.barres[0]!.segments)
    const modeleReplie = composerBarres({ ...depart, bars: resoudrePartBarres(replie, specStockeeAvecListeDepuisResolue(depart).liste) })
    expect(modeleReplie.bars.map((b) => b.id)).toEqual(['b1'])
    expect(modeleReplie.bars[0]!.segments).toHaveLength(2)
  })

  it('déploie avant les tris : le tri intra-groupe ordonne les membres générés, manuel garde l’ordre de référence (#1490)', () => {
    const groupes = [
      groupe('g1', [barreGen('b1', GEN_EPCI_X, 'dans-groupe')]),
      // b2 = EPCI X fixé : valeur 15 — entre la première sous-barre écrite du membre (22001 = 10)
      // et le membre que le tri interne dessine en premier (22002 = 20).
      groupe('g2', [{ id: 'b2', segments: [{ cell: CELL, territory: { kind: 'fixed', type: 'epci', id: '200000001' } }] }]),
    ]
    // Manuel : les membres générés gardent l'ordre écrit de référence (22001 puis 22002).
    const manuel = figureBarres(groupes, {}, { sort: 'ascendant', sortSousBarres: 'manuel' })
    expect(composerBarres(manuel).bars.map((b) => b.id)).toEqual(['b1::22001', 'b1::22002', 'b2'])
    // Intra-groupe descendant : les membres générés sont triés comme toute sous-barre (22002 = 20 avant 22001 = 10).
    // Inter-groupe ascendant : la clé reste la PREMIÈRE sous-barre écrite (membre 22001 = 10), pas la première
    // dessinée (22002 = 20) — g1 (clé 10) reste donc devant g2 (b2 = 15).
    const trie = figureBarres(groupes, {}, { sort: 'ascendant', sortSousBarres: 'descendant' })
    const bars = composerBarres(trie)
    expect(bars.groupes.map((g) => g.id)).toEqual(['g1', 'g2'])
    expect(bars.groupes[0]!.barres.map((b) => b.id)).toEqual(['b1::22002', 'b1::22001'])
    expect(bars.bars.map((b) => b.id)).toEqual(['b1::22002', 'b1::22001', 'b2'])
  })

  it('filtre effectif figure ∧ sous-barre propriétaire : sous-ensemble retenu, Inconnu exclu, zéro membre honnête', () => {
    // Figure rurale (22001, 29001) ∧ barre littoral C (22002) : aucune commune de X.
    const intersecte = figureBarres(
      [groupe('g1', [barreGen('b1', GEN_EPCI_X, 'dans-groupe', { filtre: littoralC })])],
      { filtre: rural },
    )
    expect(composerBarres(intersecte).bars).toEqual([])
    expect(composerBarres(intersecte).groupes).toEqual([])

    // Figure rurale seule : 22001 est retenue, 22002 (classe 1) exclue.
    const figureFiltre = figureBarres(
      [groupe('g1', [barreGen('b1', GEN_EPCI_X, 'dans-groupe')])],
      { filtre: rural },
    )
    expect(composerBarres(figureFiltre).bars.map((b) => b.id)).toEqual(['b1::22001'])

    // Filtre de la sous-barre seule : littoral C retient 22002.
    const barreFiltre = figureBarres(
      [groupe('g1', [barreGen('b1', GEN_EPCI_X, 'dans-groupe', { filtre: littoralC })])],
    )
    expect(composerBarres(barreFiltre).bars.map((b) => b.id)).toEqual(['b1::22002'])

    // Inconnu (Commune D sans classe de densité) jamais retenu.
    const inconnu = figureBarres(
      [groupe('g1', [barreGen('b1', GEN_EPCI_Y, 'dans-groupe')])],
      { filtre: rural },
    )
    expect(composerBarres(inconnu).bars.map((b) => b.id)).toEqual(['b1::29001'])
  })

  it('pile entière génératrice : filtres identiques par segment → réplication complète, filtres hérités sur chaque membre', () => {
    const tous: FiltreSpecData = {
      conditions: {
        A: { source: { kind: 'reference', attribut: 'classe-densite', niveau: 'commune' }, condition: { kind: 'dans', valeurs: ['1', '7'] } },
      },
      expression: 'A', auto: true,
    }
    const spec = figureBarres([groupe('g1', [{
      id: 'b1',
      segments: [
        { cell: CELL, territory: GEN_EPCI_X, placement: 'dans-groupe', filtre: tous },
        { cell: CELL2, territory: GEN_EPCI_X, placement: 'dans-groupe', filtre: tous },
      ],
    }])])
    const bars = composerBarres(spec)
    expect(bars.bars.map((b) => b.id)).toEqual(['b1::22001', 'b1::22002'])
    expect(bars.bars.every((b) => b.segments.length === 2)).toBe(true)
    expect(bars.bars.every((b) => b.generatedBy === 'b1')).toBe(true)
    // Chaque segment hérite du filtre de SON segment source et du compte du générateur.
    for (const barre of bars.bars) {
      expect(barre.segments[0]).toMatchObject({ membresRetenus: 2, membresTotal: 2, memberLevel: 'commune' })
      expect(barre.segments[1]).toMatchObject({ membresRetenus: 2, membresTotal: 2, memberLevel: 'commune' })
    }
    expect(bars.bars[0]!.segments[0]!.value).toBeCloseTo(10)
    expect(bars.bars[0]!.segments[1]!.value).toBeCloseTo(50)
  })

  it('pile entière génératrice : filtres distincts par segment → piles partielles honnêtes, jamais complétées', () => {
    const spec = figureBarres([groupe('g1', [{
      id: 'b1',
      segments: [
        { cell: CELL, territory: GEN_EPCI_X, placement: 'dans-groupe', filtre: rural },
        { cell: CELL2, territory: GEN_EPCI_X, placement: 'dans-groupe', filtre: littoralC },
      ],
    }])])
    const bars = composerBarres(spec)
    // Segment 0 (rural) retient 22001 seul ; segment 1 (littoral C) retient 22002 seul.
    expect(bars.bars.map((b) => b.id)).toEqual(['b1::22001', 'b1::22002'])
    expect(bars.bars[0]!.segments).toHaveLength(1)
    expect(bars.bars[1]!.segments).toHaveLength(1)
    expect(bars.bars[0]!.segments[0]).toMatchObject({ membresRetenus: 1, membresTotal: 2, memberLevel: 'commune' })
    expect(bars.bars[1]!.segments[0]).toMatchObject({ membresRetenus: 1, membresTotal: 2, memberLevel: 'commune' })
    // Valeurs publiées des cellules de chaque segment retenu (jamais un agrégat inventé).
    expect(bars.bars[0]!.segments[0]!.value).toBeCloseTo(10)
    expect(bars.bars[1]!.segments[0]!.value).toBeCloseTo(60)
    // Chaque membre porte le filtre de SON segment source, en copie indépendante.
    expect(spec.bars!.bars[0]!.barres[0]!.segments[0]!.filtre).toEqual(rural)
    expect(spec.bars!.bars[0]!.barres[0]!.segments[1]!.filtre).toEqual(littoralC)
    expect(spec.bars!.bars[0]!.barres[0]!.segments[0]!.filtre).not.toBe(spec.bars!.bars[0]!.barres[0]!.segments[1]!.filtre)
  })

  it('pile entière génératrice : un segment sans membre laisse une pile partielle sans inventer son morceau', () => {
    const spec = figureBarres([groupe('g1', [{
      id: 'b1',
      segments: [
        { cell: CELL, territory: GEN_EPCI_X, placement: 'dans-groupe', filtre: rural },
        { cell: CELL2, territory: GEN_EPCI_X, placement: 'dans-groupe', filtre: aucun },
      ],
    }])])
    const bars = composerBarres(spec)
    expect(bars.bars.map((b) => b.id)).toEqual(['b1::22001'])
    expect(bars.bars[0]!.segments).toHaveLength(1)
    expect(bars.bars[0]!.segments[0]).toMatchObject({ membresRetenus: 1, membresTotal: 2 })
  })

  it('source Cahier : le changement de territoire du Cahier fait suivre les membres', () => {
    const spec = figureBarres([groupe('g1', [barreGen('b1', GEN_CAHIER, 'dans-groupe')])])
    const epciX = reference.find((t) => t.territoire === '200000001')!
    const epciY = reference.find((t) => t.territoire === '200000002')!
    expect(composerBarres(spec, epciX).bars.map((b) => b.id)).toEqual(['b1::22001', 'b1::22002'])
    expect(composerBarres(spec, epciY).bars.map((b) => b.id)).toEqual(['b1::29001', 'b1::29002'])
  })

  it('nouveaux créneaux : un créneau par membre à la place du créneau d’origine, ordre de référence', () => {
    const spec = figureBarres([
      groupe('g0', [{ id: 'b0', segments: [{ cell: CELL, territory: { kind: 'fixed', type: 'region', id: '53' } }] }]),
      groupe('g1', [barreGen('b1', GEN_EPCI_X, 'nouveaux-groupes')]),
      groupe('g2', [{ id: 'b2', segments: [{ cell: CELL, territory: { kind: 'fixed', type: 'region', id: '53' } }] }]),
    ])
    const bars = composerBarres(spec)
    expect(bars.bars.map((b) => b.id)).toEqual(['b0', 'b1::22001', 'b1::22002', 'b2'])
    expect(bars.groupes).toHaveLength(4)
    expect(bars.groupes[0]!.id).toBe('g0')
    expect(bars.groupes[1]!.id).toBe('g1::b1::22001')
    expect(bars.groupes[2]!.id).toBe('g1::b1::22002')
    expect(bars.groupes[3]!.id).toBe('g2')
    expect(bars.groupes[1]!.barres.map((b) => b.id)).toEqual(['b1::22001'])
    expect(bars.groupes[2]!.barres.map((b) => b.id)).toEqual(['b1::22002'])
    expect(bars.groupes.slice(1, 3).map((g) => g.barres[0]?.territory?.id)).toEqual(['22001', '22002'])
  })

  it('générateur en pile : les segments empilés voisins restent intacts, le segment générateur se déploie en sous-barres', () => {
    const spec = figureBarres([
      groupe('g1', [{
        id: 'b1',
        segments: [
          { cell: CELL, territory: { kind: 'fixed', type: 'region', id: '53' } },
          { cell: CELL, territory: GEN_EPCI_X, placement: 'dans-groupe' },
        ],
      }]),
    ])
    const bars = composerBarres(spec)
    expect(bars.groupes).toHaveLength(1)
    expect(bars.groupes[0]!.barres.map((b) => b.id)).toEqual(['b1', 'b1::22001', 'b1::22002'])
    const pile = bars.groupes[0]!.barres[0]!
    expect(pile.segments).toHaveLength(1)
    expect(pile.segments[0]!.value).toBe(40)
    expect(pile.territory?.id).toBe('53')
    expect(bars.groupes[0]!.barres.slice(1).every((b) => b.segments.length === 1)).toBe(true)
  })

  it('générateur en pile placé en nouveaux créneaux : le segment empilé voisin reste dans son créneau résiduel', () => {
    const spec = figureBarres([
      groupe('g1', [{
        id: 'b1',
        segments: [
          { cell: CELL, territory: { kind: 'fixed', type: 'region', id: '53' } },
          { cell: CELL, territory: GEN_EPCI_X, placement: 'nouveaux-groupes' },
        ],
      }]),
    ])
    const bars = composerBarres(spec)
    expect(bars.groupes.map((g) => g.id)).toEqual(['g1', 'g1::b1::22001', 'g1::b1::22002'])
    const residuel = bars.groupes[0]!.barres[0]!
    expect(residuel.id).toBe('b1')
    expect(residuel.segments).toHaveLength(1)
    expect(residuel.segments[0]!.value).toBe(40)
  })

  it('générateur au milieu d’un groupe multi-barres, dans le créneau : les membres remplacent le parent à son index', () => {
    const fixe = (id: string): FigureBarResolu => ({ id, segments: [{ cell: CELL, territory: { kind: 'fixed', type: 'region', id: '53' } }] })
    const spec = figureBarres([
      groupe('g1', [fixe('b0'), barreGen('b1', GEN_EPCI_X, 'dans-groupe'), fixe('b2')]),
    ])
    const bars = composerBarres(spec)
    expect(bars.groupes).toHaveLength(1)
    expect(bars.groupes[0]!.id).toBe('g1')
    expect(bars.groupes[0]!.barres.map((b) => b.id)).toEqual(['b0', 'b1::22001', 'b1::22002', 'b2'])
    expect(bars.bars.map((b) => b.id)).toEqual(['b0', 'b1::22001', 'b1::22002', 'b2'])
  })

  it('générateur au milieu d’un groupe multi-barres, en nouveaux créneaux : barres avant, membres, barres après', () => {
    const fixe = (id: string): FigureBarResolu => ({ id, segments: [{ cell: CELL, territory: { kind: 'fixed', type: 'region', id: '53' } }] })
    const spec = figureBarres([
      groupe('g1', [fixe('b0'), barreGen('b1', GEN_EPCI_X, 'nouveaux-groupes'), fixe('b2')]),
    ])
    const bars = composerBarres(spec)
    expect(bars.groupes.map((g) => g.id)).toEqual(['g1', 'g1::b1::22001', 'g1::b1::22002', 'g1::suite'])
    expect(bars.groupes.map((g) => g.barres.map((b) => b.id))).toEqual([
      ['b0'], ['b1::22001'], ['b1::22002'], ['b2'],
    ])
    expect(bars.bars.map((b) => b.id)).toEqual(['b0', 'b1::22001', 'b1::22002', 'b2'])
  })

  it('hérite de l’alpha du segment parent et des lois de noms/couleurs existantes', () => {
    const spec = figureBarres(
      [groupe('g1', [barreGen('b1', GEN_EPCI_X, 'dans-groupe', { alpha: 45 })])],
      {},
      { nameSource: 'cellule' },
    )
    const bars = composerBarres(spec)
    expect(bars.bars.map((b) => b.id)).toEqual(['b1::22001', 'b1::22002'])
    expect(bars.bars.every((b) => b.segments[0]!.alpha === 45)).toBe(true)
    expect(bars.bars.every((b) => b.segments[0]!.fill.includes(' 45%, transparent)'))).toBe(true)
    // Même Cellule sur deux membres : la part commune monte au titre, chaque membre montre son territoire.
    expect(bars.bars.map((b) => b.name)).toEqual(['Commune A', 'Commune B'])
  })

  it('le nom auto d’une unité génératrice vient de la part commune ou de sa Cellule parente, jamais d’un membre (#1564)', () => {
    const spec = figureBarres(
      [groupe('g1', [barreGen('b1', GEN_EPCI_X, 'dans-groupe')])],
      {},
      { nameSource: 'cellule' },
    )
    const bars = composerBarres(spec)
    expect(bars.sharedName).toBe('Indicateur')
    expect(nomBarreEcrite(spec.bars!, bars, 'b1')).toEqual({ nom: 'Indicateur', nomAutomatique: 'Indicateur' })
    // Source Territoire : part commune vide, repli sur le libellé de la Cellule parente.
    const parTerritoire = figureBarres(
      [groupe('g1', [barreGen('b1', GEN_EPCI_X, 'dans-groupe')])],
      {},
      { nameSource: 'territoire' },
    )
    const barsTerritoire = composerBarres(parTerritoire)
    expect(barsTerritoire.sharedName).toBe('')
    expect(nomBarreEcrite(parTerritoire.bars!, barsTerritoire, 'b1', { discovery: DISCOVERY }))
      .toEqual({ nom: 'Indicateur', nomAutomatique: 'Indicateur' })
    const specCourbe = figureCourbe(
      [{ id: 'gen', cell: COURBE_CELL, territory: GEN_EPCI_X }],
      {},
      { nameSource: 'cellule' },
    )
    const courbe = composerCourbe(specCourbe)
    expect(courbe.sharedName).toBe('Accès aux équipements')
    expect(nomSerieEcrite(specCourbe.courbe!, courbe, 'gen'))
      .toEqual({ nom: 'Accès aux équipements', nomAutomatique: 'Accès aux équipements' })
  })

  it('une barre génératrice qui masque son nom (#1564) le transmet à ses membres', () => {
    const bars = composerBarres(figureBarres(
      [groupe('g1', [barreGen('b1', GEN_EPCI_X, 'dans-groupe', { showName: false })])],
      {},
      { nameSource: 'cellule' },
    ))
    expect(bars.bars).toHaveLength(2)
    expect(bars.bars.every((b) => b.showName === false)).toBe(true)
  })

  it('renommer une sous-barre génératrice propage son nom écrit tel quel à ses membres, sans suffixe ; créneau auto et auto restent (#1488)', () => {
    const base = figureBarres(
      [groupe('g1', [barreGen('b1', GEN_EPCI_X, 'dans-groupe')])],
      {},
      { nameSource: 'cellule', labels: { b1: 'Mon nom' } },
    )
    const bars = composerBarres(base)
    expect(bars.bars.map((b) => b.name)).toEqual(['Mon nom', 'Mon nom'])
    expect(bars.bars.every((b) => b.customLabel)).toBe(true)
    expect(bars.bars.map((b) => b.defaultName)).toEqual(['Commune A', 'Commune B'])
    // #1452 : le nom auto du créneau suit sa première sous-barre.
    expect(bars.groupes![0]!.name).toBe(bars.bars[0]!.name)
    // Un libellé de créneau écrit reste maître du nom du créneau.
    const avecCreneau: FigureBarsSpecResolu = {
      ...base.bars!,
      bars: [{ ...base.bars!.bars[0]!, libelle: 'Mon créneau' }],
    }
    expect(composerBarres({ ...base, bars: avecCreneau }).groupes![0]!.name).toBe('Mon créneau')
    // Sans nom écrit sur le parent, les membres reprennent leurs noms automatiques.
    const auto = composerBarres({ ...base, bars: { ...base.bars!, labels: undefined } })
    expect(auto.bars.map((b) => b.name)).toEqual(['Commune A', 'Commune B'])
    expect(auto.groupes![0]!.name).toBe(auto.bars[0]!.name)
    // Source Territoire : le nom écrit reste tel quel sur chaque membre, jamais suffixé.
    const parTerritoire = composerBarres(figureBarres(
      [groupe('g1', [barreGen('b1', GEN_EPCI_X, 'dans-groupe')])],
      {},
      { nameSource: 'territoire', labels: { b1: 'Mon nom' } },
    ))
    expect(parTerritoire.bars.map((b) => b.name)).toEqual(['Mon nom', 'Mon nom'])
  })
})

/* ------------------------------------------------------- expansion modèle Courbes */

describe('expansion modèle Courbes (#1487)', () => {
  it('séries membres contiguës à la place de la génératrice, generatedBy parent, ordre de référence', () => {
    const serieAvant: FigureCourbeSerie = {
      id: 'avant', cell: COURBE_CELL, territory: { kind: 'fixed', type: 'region', id: '53' },
    }
    const serieGen: FigureCourbeSerie = { id: 'gen', cell: COURBE_CELL, territory: GEN_EPCI_X }
    const serieApres: FigureCourbeSerie = {
      id: 'apres', cell: COURBE_CELL, territory: { kind: 'fixed', type: 'region', id: '53' },
    }
    const courbe = composerCourbe(figureCourbe([serieAvant, serieGen, serieApres]))
    expect(courbe.series.map((s) => s.id)).toEqual(['avant', 'gen::22001', 'gen::22002', 'apres'])
    expect(courbe.series.slice(1, 3).map((s) => s.territory?.id)).toEqual(['22001', '22002'])
    expect(courbe.series.slice(1, 3).map((s) => s.generatedBy)).toEqual(['gen', 'gen'])
    expect(courbe.series[0]!.generatedBy).toBeUndefined()
    expect(courbe.series[3]!.generatedBy).toBeUndefined()
    expect(courbe.series.slice(1, 3).map((s) => s.name)).toEqual(['Commune A', 'Commune B'])
    expect(courbe.series[1]!.points.map((p) => p.value)).toEqual([10, 20])
    expect(courbe.series[2]!.points[0]!.value).toBeCloseTo(20)
    expect(courbe.series[2]!.points[1]!.value).toBeCloseTo(30)
  })

  it('source Cahier vivante, filtre figure seul, Inconnu exclu et zéro membre honnête', () => {
    const genCahier: FigureCourbeSerie = { id: 'gen', cell: COURBE_CELL, territory: GEN_CAHIER }
    const epciX = reference.find((t) => t.territoire === '200000001')!
    const epciY = reference.find((t) => t.territoire === '200000002')!
    expect(composerCourbe(figureCourbe([genCahier]), epciX).series.map((s) => s.id))
      .toEqual(['gen::22001', 'gen::22002'])
    expect(composerCourbe(figureCourbe([genCahier]), epciY).series.map((s) => s.id))
      .toEqual(['gen::29001', 'gen::29002'])

    const filtre = composerCourbe(figureCourbe([genCahier], { filtre: rural }), epciY)
    expect(filtre.series.map((s) => s.id)).toEqual(['gen::29001'])

    const zero = composerCourbe(figureCourbe([{ id: 'gen', cell: COURBE_CELL, territory: GEN_EPCI_X }], { filtre: aucun }))
    expect(zero.series).toEqual([])
  })

  it('hérite de l’alpha parent ; noms et couleurs gardent les lois existantes', () => {
    const gen: FigureCourbeSerie = { id: 'gen', cell: COURBE_CELL, territory: GEN_EPCI_X, alpha: 45 }
    // #1539: couleur explicite par territoire (ancien défaut colourSource='territoire').
    const courbe = composerCourbe(figureCourbe([gen], { encodings: { colour: { kind: 'source', par: 'territoire' } } }))
    expect(courbe.series.map((s) => s.id)).toEqual(['gen::22001', 'gen::22002'])
    expect(courbe.series.every((s) => s.alpha === 45)).toBe(true)
    expect(courbe.series.every((s) => s.color.includes(' 45%, transparent)'))).toBe(true)
    expect(courbe.series[0]!.color).not.toBe(courbe.series[1]!.color)
    expect(courbe.legend.map((e) => e.label)).toEqual(courbe.series.map((s) => s.name))
  })

  it('série génératrice + filtre de figure : points membres comptés, aperçu retenu jamais sans effet (#1488)', () => {
    const gen: FigureCourbeSerie = { id: 'gen', cell: COURBE_CELL, territory: GEN_EPCI_X }
    const spec = figureCourbe([gen], { filtre: rural }, { nameSource: 'cellule' })
    const modele = composeFigure({
      spec, reference, cohorts: COURBE_COHORTES, discovery: COURBE_DISCOVERY, cahierTerritory: null,
    })
    const courbe = modele.courbe!
    expect(courbe.series.map((s) => s.id)).toEqual(['gen::22001'])
    expect(courbe.series[0]!.points[0]).toMatchObject({
      membresRetenus: 1, membresTotal: 2, memberLevel: 'commune',
    })
    const apercu = texteAppercuFiltre(modele)!
    expect(apercu).toContain('1 commune retenue sur 2')
    expect(apercu).not.toContain('ne change pas les valeurs des courbes')
  })

  it('renommer une série génératrice nomme ses lignes générées tel quel, sans suffixe ; auto garde ses lois (#1488)', () => {
    const gen: FigureCourbeSerie = { id: 'gen', cell: COURBE_CELL, territory: GEN_EPCI_X }
    const courbe = composerCourbe(figureCourbe([gen], {}, {
      nameSource: 'cellule', labels: { gen: 'Mon nom' },
    }))
    expect(courbe.series.map((s) => s.name)).toEqual(['Mon nom', 'Mon nom'])
    // Les deux lignes membres partagent nom, couleur et alpha : la légende
    // les effondre en une entrée (#1489 ronde 2).
    expect(courbe.legend.map((e) => e.label)).toEqual(['Mon nom'])
    expect(courbe.sharedName).toBe('Mon nom')
    expect(courbe.series.every((s) => s.customLabel)).toBe(true)
    expect(courbe.series.map((s) => s.defaultName)).toEqual(['Commune A', 'Commune B'])
    // Filtré à une seule commune membre : le nom écrit reste tel quel.
    const seule = composerCourbe(figureCourbe([gen], { filtre: rural }, {
      nameSource: 'cellule', labels: { gen: 'Mon nom' },
    }))
    expect(seule.series.map((s) => s.name)).toEqual(['Mon nom'])
  })
})

/* ------------------------------------------- plan de lecture et libellés */

describe('plan de lecture Atelier et libellés exhaustifs (#1487)', () => {
  it('Barres : le plan de lecture inclut les Cellules des membres générés au niveau membre', () => {
    const spec = figureBarres([groupe('g1', [barreGen('b1', GEN_EPCI_X, 'dans-groupe')])])
    expect(figureReads(spec, 'region')).toEqual([{ cell: CELL, level: 'commune' }])
    // Le Cahier peut être à un autre niveau : les membres se lisent au niveau explicite du générateur.
    const cahierSpec = figureBarres([groupe('g1', [barreGen('b1', GEN_CAHIER, 'dans-groupe')])])
    expect(figureReads(cahierSpec, 'departement')).toEqual([{ cell: CELL, level: 'commune' }])
    const demand = planFigureReads([spec], 'region')
    expect(demand.map((d) => `${d.cell.resource}|${d.level}`)).toEqual(['indicateur|commune'])
    expect(demand[0]!.level).toBe('commune')
  })

  it('Courbes : le plan de lecture inclut chaque valeur d’axe des séries membres au niveau membre', () => {
    const spec = figureCourbe([{ id: 'gen', cell: COURBE_CELL, territory: GEN_EPCI_X }])
    const reads = figureReads(spec, 'region', COURBE_DISCOVERY)
    expect(reads).toEqual([
      { cell: { resource: 'acces_equipements', coordinates: { horizon: '5' } }, level: 'commune' },
      { cell: { resource: 'acces_equipements', coordinates: { horizon: '10' } }, level: 'commune' },
    ])
    const demand = planFigureReads([spec], 'region', COURBE_DISCOVERY)
    expect(demand.map((d) => `${d.cell.resource}|${d.level}`))
      .toEqual(['acces_equipements|commune', 'acces_equipements|commune'])
    const cahierSpec = figureCourbe([{ id: 'gen', cell: COURBE_CELL, territory: GEN_CAHIER }])
    expect(figureReads(cahierSpec, 'departement', COURBE_DISCOVERY).every((r) => r.level === 'commune')).toBe(true)
  })

  it('resoudreTerritoire et libellé d’affichage : le générateur se résout par sa source et s’annonce développé', () => {
    expect(resoudreTerritoire(GEN_EPCI_X, null, reference)?.territoire.territoire).toBe('200000001')
    expect(libelleTerritoireBinding(GEN_EPCI_X, reference)).toBe('Développé — EPCI X · communes')
    expect(libelleTerritoireBinding({ kind: 'generator', source: { kind: 'cahier' }, level: 'commune' }, reference))
      .toBe('Développé — Territoire du Cahier · communes')
    expect(libelleTerritoireBinding({ kind: 'fixed', type: 'region', id: '53' }, reference)).toBe('Bretagne')
    expect(libelleTerritoireBinding({ kind: 'cahier' }, reference)).toBe('Territoire du Cahier')
  })
})

/* --------------------------------------------------------------- brouillon */

describe('brouillon — développer / replier (#1487)', () => {
  it('Barres : développer écrit source + niveau explicite et placement sur le segment ; replier revient à la source', () => {
    const departResolu: FigureBarsSpecResolu = {
      ...specBarres({ kind: 'fixed', type: 'epci', id: '200000001' }),
      bars: [{
        id: 'g1',
        barres: [{
          id: 'b1',
          segments: [{ cell: CELL, territory: { kind: 'fixed', type: 'epci', id: '200000001' }, filtre: rural, alpha: 45 }],
        }],
      }],
    }
    const depart = specStockeeAvecListeDepuisResolue({
      prereglage: 'barres', mark: 'bar', rows: { kind: 'level', level: 'region' },
      encodings: {}, display: displayedByDefault(), texts: {}, bars: departResolu,
    }).spec.bars!
    const developpe = developperSegment(depart, 'b1', 0, { level: 'commune', placement: 'nouveaux-groupes' })
    const segment = developpe.bars[0]!.barres[0]!.segments[0]!
    expect(segment.territory).toEqual({
      kind: 'generator',
      source: { kind: 'fixed', type: 'epci', id: '200000001' },
      level: 'commune',
    })
    expect(segment.placement).toBe('nouveaux-groupes')
    expect(segment.cell).toEqual(CELL)
    expect(developpe.bars[0]!.barres[0]!.segments[0]!.alpha).toBe(45)
    expect(segment.filtre).toBe('A')

    const replie = replierSegment(developpe, 'b1', 0)
    const retour = replie.bars[0]!.barres[0]!.segments[0]!
    expect(retour.territory).toEqual({ kind: 'fixed', type: 'epci', id: '200000001' })
    expect(retour.placement).toBeUndefined()
    expect(replierSegment(replie, 'b1', 0)).toBe(replie)
  })

  it('Barres : développer depuis le Cahier garde la source Cahier ; niveau et placement toujours écrits', () => {
    const depart = specStockeeAvecListeDepuisResolue(figureBarres([groupe('g1', [barreGen('b1', { kind: 'cahier' }, 'dans-groupe')])])).spec.bars!
    const developpe = developperSegment(depart, 'b1', 0, { level: 'departement', placement: 'dans-groupe' })
    expect(developpe.bars[0]!.barres[0]!.segments[0]!.territory).toEqual({
      kind: 'generator',
      source: { kind: 'cahier' },
      level: 'departement',
    })
    expect(developpe.bars[0]!.barres[0]!.segments[0]!.placement).toBe('dans-groupe')
    // Redévelopper met à jour niveau et placement sans perdre la source.
    const re = developperSegment(developpe, 'b1', 0, { level: 'commune', placement: 'nouveaux-groupes' })
    expect(re.bars[0]!.barres[0]!.segments[0]!.territory).toEqual({
      kind: 'generator',
      source: { kind: 'cahier' },
      level: 'commune',
    })
    expect(re.bars[0]!.barres[0]!.segments[0]!.placement).toBe('nouveaux-groupes')
  })

  it('Barres : réassigner un territoire sur un segment générateur remplace le binding et retire le placement', () => {
    const depart = specStockeeAvecListeDepuisResolue(figureBarres([groupe('g1', [barreGen('b1', { kind: 'cahier' }, 'dans-groupe')])])).spec.bars!
    const developpe = developperSegment(depart, 'b1', 0, { level: 'commune', placement: 'dans-groupe' })
    const fixe = definirTerritoire(developpe, 'b1', 0, { kind: 'fixed', type: 'region', id: '53' })
    expect(fixe.bars[0]!.barres[0]!.segments[0]!.territory).toEqual({ kind: 'fixed', type: 'region', id: '53' })
    expect(fixe.bars[0]!.barres[0]!.segments[0]!.placement).toBeUndefined()

    const collectif = definirTerritoireBarres(developpe, ['b1'], { kind: 'fixed', type: 'region', id: '53' })
    expect(collectif.bars[0]!.barres[0]!.segments[0]!.territory).toEqual({ kind: 'fixed', type: 'region', id: '53' })
    expect(collectif.bars[0]!.barres[0]!.segments[0]!.placement).toBeUndefined()
    // Même binding qu'un générateur : aucune écriture inutile.
    expect(definirTerritoireBarres(developpe, ['b1'], developpe.bars[0]!.barres[0]!.segments[0]!.territory)).toBe(developpe)
  })

  it('Courbe : développer écrit source + niveau, replier revient au binding source unique', () => {
    const depart = {
      ...specCourbe({ kind: 'fixed', type: 'region', id: '53' }),
      series: [{ id: 'serie-a', cell: CELL, territory: { kind: 'fixed', type: 'region', id: '53' } as FigureTerritoryBinding, alpha: 45 }],
    }
    const developpe = developperSerie(depart, 'serie-a', { level: 'commune' })
    expect(developpe.series[0]!.territory).toEqual({
      kind: 'generator',
      source: { kind: 'fixed', type: 'region', id: '53' },
      level: 'commune',
    })
    expect(developpe.series[0]!.alpha).toBe(45)
    expect(developpe.series[0]!.cell).toEqual(CELL)
    const replie = replierSerie(developpe, 'serie-a')
    expect(replie.series[0]!.territory).toEqual({ kind: 'fixed', type: 'region', id: '53' })
    expect(replierSerie(replie, 'serie-a')).toBe(replie)
  })

  it('sourceDeBinding rend la source du générateur, ou le binding lui-même', () => {
    expect(sourceDeBinding({ kind: 'cahier' })).toEqual({ kind: 'cahier' })
    expect(sourceDeBinding({ kind: 'fixed', type: 'epci', id: '200000001' })).toEqual({ kind: 'fixed', type: 'epci', id: '200000001' })
    expect(sourceDeBinding({ kind: 'generator', source: { kind: 'cahier' }, level: 'commune' })).toEqual({ kind: 'cahier' })
  })
})
