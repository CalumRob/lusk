/**
 * Territoire(s) 2/4 (#1488) : l'onglet Territoire(s) des Barres et des Courbes,
 * la sélection de segments/séries sur la toile et sa liste, l'assignation
 * collective en une écriture, le dialogue Développer avec compteurs après
 * filtre effectif, et « Replier ».
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { DOMWrapper, flushPromises, mount } from '@vue/test-utils'
import { nextTick } from 'vue'

import {
  FIGURE_SECTION_TERRITOIRE_LABEL,
  FIGURE_TERRITOIRE_ALPHA_MIXTE_PLACEHOLDER,
  FIGURE_TERRITOIRE_ALPHA_PLUSIEURS_VALEURS_LABEL,
  FIGURE_TERRITOIRE_AUCUN_RETENU_TEXT,
  FIGURE_TERRITOIRE_DIALOGUE_LABEL,
  FIGURE_TERRITOIRE_REPLIER_LABEL,
  FIGURE_TERRITOIRE_DEVELOPPER_LABEL,
} from '@/cahier/content'
import DataChooser from '@/cahier/figure/DataChooser.vue'
import EnteteGroupeTerritoire from '@/cahier/figure/territoire/EnteteGroupeTerritoire.vue'
import LigneTerritoire from '@/cahier/figure/territoire/LigneTerritoire.vue'
import { FIGURE_PREREGLAGES } from '@/cahier/figure/prereglages'
import { displayedByDefault } from '@/cahier/figure/types'
import type { CahierFigureSpec, CahierFigureSpecResolu } from '@/cahier/figure/types'
import { specStockeeAvecListeDepuisResolue } from '@/cahier/conditions/listeCahier'
import type { FigureDiscoveryResource } from '@/cahier/figure/discovery'
import type { FiltreSpecData } from '@/cahier/figure/core/filtre'
import {
  assignerAlphaSegments, assignerAlphaSeries,
  assignerTerritoireSegments, assignerTerritoireSeries, cibleModeleDepuisSegment, cibleSerieDepuisModele,
  compterNiveauGenerateur, developperSegments, developperSeries, filtreEffectif, niveauxSousSource,
  replierSegments, replierSeries, selectionModeleDepuisSegments, selectionModeleDepuisSeries,
  sourceResolueAuDessusCommune,
} from '@/cahier/figure/core/territoireOnglet'
import { composeFigure } from '@/cahier/figure/grammar'
import type {
  FigureBarGroupResolu, FigureBarResolu, FigureBarsSpecResolu, FigureTerritoryBinding,
} from '@/cahier/figure/barres/types'
import type { FigureCourbeSerie, FigureCourbeSpec } from '@/cahier/figure/courbe/types'
import type { FigureAnneauPart, FigureAnneauRing, FigureAnneauSpec } from '@/cahier/figure/anneau/types'
import type { Territoire } from '@/payload/types'
import { apiV2DepuisDecouverte, type FakeFetchV2 } from './helpers/v2ApiFixture'

/* ------------------------------------------------------------------ fixtures */

const reference: Territoire[] = [
  { territoire: '22001', type: 'commune', nom: 'Commune A', epci: '200000001', departement: '22', classe_densite_code: '7', classe_densite_libelle_public: 'Rural dispersé', littoral_code: 'NC' },
  { territoire: '22002', type: 'commune', nom: 'Commune B', epci: '200000001', departement: '22', classe_densite_code: '1', classe_densite_libelle_public: 'Grande ville', littoral_code: 'C' },
  { territoire: '29001', type: 'commune', nom: 'Commune C', epci: '200000002', departement: '29', classe_densite_code: '7', classe_densite_libelle_public: 'Rural dispersé', littoral_code: 'NC' },
  { territoire: '29002', type: 'commune', nom: 'Commune D', epci: '200000002', departement: '29', classe_densite_code: null, classe_densite_libelle_public: null, littoral_code: null },
  { territoire: '200000001', type: 'epci', nom: 'EPCI X', epci: null, departement: '22' },
  { territoire: '200000002', type: 'epci', nom: 'EPCI Y', epci: null, departement: '29' },
  { territoire: '22', type: 'departement', nom: 'Département 22', epci: null, departement: null },
  { territoire: '29', type: 'departement', nom: 'Département 29', epci: null, departement: null },
  { territoire: '53', type: 'region', nom: 'Bretagne', epci: null, departement: null },
]

const CAHIER_REGION = reference.find((t) => t.territoire === '53')!
const CAHIER_COMMUNE = reference.find((t) => t.territoire === '22001')!

const EPCI_VARIABLE = '200000013'

function referenceAvecEpci(nombreCommunes: number): Territoire[] {
  const epci = reference.find((t) => t.type === 'epci' && t.territoire === EPCI_VARIABLE)
  const communes: Territoire[] = Array.from({ length: nombreCommunes }, (_, index) => ({
    territoire: String(40001 + index), type: 'commune', nom: `Commune ${index + 1}`, epci: EPCI_VARIABLE,
    departement: '22', classe_densite_code: '7', classe_densite_libelle_public: 'Rural dispersé', littoral_code: 'NC',
  }))
  return [
    ...reference.filter((t) => t.territoire !== EPCI_VARIABLE),
    ...communes,
    epci ?? { territoire: EPCI_VARIABLE, type: 'epci', nom: 'EPCI Variable', epci: null, departement: '22' },
  ]
}

const HORIZONS = [
  { value: '5', label: '5 min', unit: 'minutes' },
  { value: '10', label: '10 min', unit: 'minutes' },
]

const discovery: FigureDiscoveryResource[] = [
  {
    resource_id: 'ind', label: 'Indicateur', unit: '%', theme_id: 'demographie',
    allowed_levels: ['commune', 'epci', 'departement', 'region'],
    cellule: { coordinates: [], default_point: {} },
  },
  {
    resource_id: 'ind2', label: 'Autre indicateur', unit: '%', theme_id: 'demographie',
    allowed_levels: ['commune', 'epci', 'departement', 'region'],
    cellule: { coordinates: [], default_point: {} },
  },
  {
    resource_id: 'acces', label: 'Accès', unit: '%', theme_id: 'mobilite',
    allowed_levels: ['commune', 'epci', 'departement', 'region'],
    cellule: {
      coordinates: [{ name: 'horizon', values: HORIZONS }],
      default_point: { horizon: '5' },
    },
  },
]

const CELL = { resource: 'ind', coordinates: {} }
const CELL2 = { resource: 'ind2', coordinates: {} }
const COURBE_CELL = { resource: 'acces', coordinates: {} }

const FIXED_REGION: FigureTerritoryBinding = { kind: 'fixed', type: 'region', id: '53' }
const FIXED_EPCI_X: FigureTerritoryBinding = { kind: 'fixed', type: 'epci', id: '200000001' }
const FIXED_EPCI_Y: FigureTerritoryBinding = { kind: 'fixed', type: 'epci', id: '200000002' }
const FIXED_COMMUNE: FigureTerritoryBinding = { kind: 'fixed', type: 'commune', id: '22001' }
const CAHIER: FigureTerritoryBinding = { kind: 'cahier' }
const GEN_EPCI_X: FigureTerritoryBinding = { kind: 'generator', source: FIXED_EPCI_X, level: 'commune' }

const rural: FiltreSpecData = {
  conditions: {
    A: { source: { kind: 'reference', attribut: 'classe-densite', niveau: 'commune' }, condition: { kind: 'dans', valeurs: ['7'] } },
  },
  expression: 'A', auto: true,
}
const littoralC: FiltreSpecData = {
  conditions: {
    A: { source: { kind: 'reference', attribut: 'littoral', niveau: 'commune' }, condition: { kind: 'dans', valeurs: ['C'] } },
  },
  expression: 'A', auto: true,
}
const aucun: FiltreSpecData = {
  conditions: {
    A: { source: { kind: 'reference', attribut: 'classe-densite', niveau: 'commune' }, condition: { kind: 'dans', valeurs: ['99'] } },
  },
  expression: 'A', auto: true,
}

function barreSpec(groupes: FigureBarGroupResolu[]): FigureBarsSpecResolu {
  return {
    bars: groupes, orientation: 'colonnes', sort: 'manuel', percentScale: false,
    nameSource: 'cellule',
  }
}

function docBarres(groupes: FigureBarGroupResolu[], filtre?: FiltreSpecData): CahierFigureSpecResolu {
  return {
    prereglage: 'barres', mark: 'bar', rows: { kind: 'level', level: 'region' },
    encodings: {}, display: displayedByDefault(), texts: {},
    ...(filtre ? { filtre } : {}),
    bars: barreSpec(groupes),
  }
}

function docCourbe(series: FigureCourbeSerie[], filtre?: FiltreSpecData): CahierFigureSpecResolu {
  return {
    prereglage: 'courbe', mark: 'line', rows: { kind: 'level', level: 'commune' },
    encodings: {}, display: displayedByDefault(), texts: {},
    ...(filtre ? { filtre } : {}),
    courbe: {
      series, axe: 'horizon', nameSource: 'cellule',
    },
  }
}

function docAnneau(rings: FigureAnneauRing[]): CahierFigureSpecResolu {
  const specAnneau: FigureAnneauSpec = {
    groupes: rings.length ? [{ id: 'g1', rings }] : [], echelle: 'chacun-le-sien', tri: 'manuel',
  }
  return {
    prereglage: 'anneau', mark: 'arc', rows: { kind: 'level', level: 'region' },
    encodings: { colour: { kind: 'source', par: 'cellule' } }, display: displayedByDefault(), texts: {},
    anneau: specAnneau,
  } as unknown as CahierFigureSpecResolu
}

function partAnneau(cell: FigureAnneauPart['cell'], territory: FigureTerritoryBinding): FigureAnneauPart {
  return { cell, territory }
}

function barre(
  id: string,
  segments: FigureBarResolu['segments'],
  extra: Partial<Omit<FigureBarResolu, 'segments'>> & { filtre?: FiltreSpecData } = {},
): FigureBarResolu {
  const { filtre, ...reste } = extra
  // Ancienne écriture des fixtures (#1453) : le filtre de barre est réparti
  // sur chaque segment (#1488), jamais conservé au niveau de la barre.
  const segmentsFiltres = filtre ? segments.map((seg) => ({ ...seg, filtre })) : segments
  return { id, segments: segmentsFiltres, ...reste }
}

function groupe(id: string, barres: FigureBarResolu[]): FigureBarGroupResolu {
  return { id, barres }
}

function segment(
  cell: { resource: string; coordinates: Record<string, string> },
  territory: FigureTerritoryBinding,
  placement?: 'dans-groupe' | 'nouveaux-groupes',
  filtre?: FiltreSpecData,
) {
  return { cell, territory, ...(placement ? { placement } : {}), ...(filtre ? { filtre } : {}) }
}

function serie(id: string, territory: FigureTerritoryBinding, cell = COURBE_CELL): FigureCourbeSerie {
  return { id, cell, territory }
}

/* ------------------------------------------------------------------ fetch */

function rowsPour(type: string): Array<[string, number | null]> {
  if (type === 'region') return [['53', 0.6]]
  if (type === 'departement') return [['22', 0.5], ['29', 0.2]]
  if (type === 'epci') return [['200000001', 0.4], ['200000002', 0.3]]
  return [['22001', 0.4], ['22002', 0.2], ['29001', 0.7], ['29002', 0.1]]
}

function fakeFetch(): FakeFetchV2 {
  return apiV2DepuisDecouverte({
    reference,
    decouverte: discovery,
    valeurs: Object.fromEntries(discovery.map((ressource) => [
      ressource.resource_id,
      {
        parNiveau: {
          region: rowsPour('region'),
          departement: rowsPour('departement'),
          epci: rowsPour('epci'),
          commune: rowsPour('commune'),
        },
      },
    ])),
  })
}

async function attendreAcquisitions(): Promise<void> {
  for (let i = 0; i < 5; i++) { await flushPromises(); await nextTick() }
}

const montages: Array<{ unmount: () => void }> = []
/** La part Barres stockée des groupes résolus, pour les ops pures du brouillon. */
const barsStockees = (groupes: Parameters<typeof docBarres>[0]) =>
  specStockeeAvecListeDepuisResolue(docBarres(groupes)).spec.bars!

function monterChoix(spec: CahierFigureSpecResolu, props: Record<string, unknown> = {}) {
  const convertie = specStockeeAvecListeDepuisResolue(spec)
  const wrapper = mount(DataChooser, {
    attachTo: document.body,
    props: {
      open: true, discovery, loading: false, error: null,
      level: 'commune', spec: convertie.spec, targetEncoding: null,
      conditionsDuCahier: convertie.liste,
      prereglages: FIGURE_PREREGLAGES, reference, territoire: CAHIER_REGION,
      ...props,
    },
  })
  montages.push(wrapper)
  return wrapper
}

beforeEach(() => {
  ;(window as any).matchMedia = (window as any).matchMedia || (() => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
  vi.stubGlobal('fetch', fakeFetch())
})
afterEach(() => {
  montages.splice(0).forEach((w) => w.unmount())
  document.body.innerHTML = ''
  vi.unstubAllGlobals()
})

const boutonTexte = (w: ReturnType<typeof monterChoix>, texte: string) =>
  w.findAll('button').find((b) => b.text() === texte)!

/* ------------------------------------------------------------------ logique pure */

describe('Territoire(s) - logique pure (#1488)', () => {
  it('éligibilité : au-dessus de la commune seulement (fixe EPCI/département/région, Cahier au-dessus de la commune)', () => {
    expect(sourceResolueAuDessusCommune(FIXED_REGION, CAHIER_REGION, reference)).toBe(true)
    expect(sourceResolueAuDessusCommune(FIXED_EPCI_X, CAHIER_REGION, reference)).toBe(true)
    expect(sourceResolueAuDessusCommune({ kind: 'fixed', type: 'departement', id: '22' }, CAHIER_REGION, reference)).toBe(true)
    expect(sourceResolueAuDessusCommune(FIXED_COMMUNE, CAHIER_REGION, reference)).toBe(false)
    expect(sourceResolueAuDessusCommune(CAHIER, CAHIER_REGION, reference)).toBe(true)
    expect(sourceResolueAuDessusCommune(CAHIER, CAHIER_COMMUNE, reference)).toBe(false)
    expect(sourceResolueAuDessusCommune(
      { kind: 'generator', source: FIXED_EPCI_X, level: 'commune' }, CAHIER_REGION, reference,
    )).toBe(true)
  })

  it('niveaux strictement sous la source, immédiat enfant en premier', () => {
    expect(niveauxSousSource(FIXED_REGION, CAHIER_REGION, reference)).toEqual(['departement', 'epci', 'commune'])
    expect(niveauxSousSource(FIXED_EPCI_X, CAHIER_REGION, reference)).toEqual(['commune'])
    expect(niveauxSousSource({ kind: 'fixed', type: 'departement', id: '22' }, CAHIER_REGION, reference)).toEqual(['epci', 'commune'])
    expect(niveauxSousSource(FIXED_COMMUNE, CAHIER_REGION, reference)).toEqual([])
    expect(niveauxSousSource(CAHIER, CAHIER_REGION, reference)).toEqual(['departement', 'epci', 'commune'])
  })

  it('assignation collective Barres : chaque segment choisi change, les autres restent, une seule spec rendue', () => {
    const spec = barsStockees([
      groupe('g1', [
        barre('b1', [segment(CELL, FIXED_REGION, 'dans-groupe'), segment(CELL2, CAHIER)]),
        barre('b2', [segment(CELL, FIXED_COMMUNE)]),
      ]),
    ])
    const next = assignerTerritoireSegments(spec, [
      { barId: 'b1', segmentIndex: 0, key: 'b1::0' },
      { barId: 'b1', segmentIndex: 1, key: 'b1::1' },
    ], FIXED_EPCI_X)
    expect(next).not.toBe(spec)
    expect(next.bars[0]!.barres[0]!.segments[0]!.territory).toEqual(FIXED_EPCI_X)
    expect(next.bars[0]!.barres[0]!.segments[0]!.placement).toBeUndefined()
    expect(next.bars[0]!.barres[0]!.segments[1]!.territory).toEqual(FIXED_EPCI_X)
    expect(next.bars[0]!.barres[0]!.segments[0]!.territory).not.toBe(next.bars[0]!.barres[0]!.segments[1]!.territory)
    expect(next.bars[0]!.barres[1]!.segments[0]!.territory).toEqual(FIXED_COMMUNE)
  })

  it('développer/replier collectif Barres : même niveau et placement sur chaque segment choisi', () => {
    const spec = barsStockees([
      groupe('g1', [
        barre('b1', [segment(CELL, FIXED_EPCI_X), segment(CELL2, FIXED_COMMUNE)]),
        barre('b2', [segment(CELL, FIXED_EPCI_X)]),
      ]),
    ])
    const developpe = developperSegments(spec, [
      { barId: 'b1', segmentIndex: 0, key: 'b1::0' },
      { barId: 'b2', segmentIndex: 0, key: 'b2::0' },
    ], { level: 'commune', placement: 'nouveaux-groupes' })
    expect(developpe.bars[0]!.barres[0]!.segments[0]!.territory).toEqual({
      kind: 'generator', source: FIXED_EPCI_X, level: 'commune',
    })
    expect(developpe.bars[0]!.barres[0]!.segments[0]!.placement).toBe('nouveaux-groupes')
    expect(developpe.bars[0]!.barres[1]!.segments[0]!.territory).toEqual({
      kind: 'generator', source: FIXED_EPCI_X, level: 'commune',
    })
    expect(developpe.bars[0]!.barres[1]!.segments[0]!.placement).toBe('nouveaux-groupes')
    expect(developpe.bars[0]!.barres[0]!.segments[1]!.territory).toEqual(FIXED_COMMUNE)

    const replie = replierSegments(developpe, [
      { barId: 'b1', segmentIndex: 0, key: 'b1::0' },
      { barId: 'b2', segmentIndex: 0, key: 'b2::0' },
    ])
    expect(replie.bars[0]!.barres[0]!.segments[0]!.territory).toEqual(FIXED_EPCI_X)
    expect(replie.bars[0]!.barres[0]!.segments[0]!.placement).toBeUndefined()
    expect(replie.bars[0]!.barres[1]!.segments[0]!.territory).toEqual(FIXED_EPCI_X)
    expect(replie.bars[0]!.barres[1]!.segments[0]!.placement).toBeUndefined()
  })

  it('assigner/développer/replier collectif Courbe : seules les séries choisies changent', () => {
    const spec: FigureCourbeSpec = {
      series: [serie('s1', FIXED_EPCI_X), serie('s2', FIXED_EPCI_Y), serie('s3', FIXED_COMMUNE)],
      axe: 'horizon', nameSource: 'cellule',
    }
    const assigne = assignerTerritoireSeries(spec, ['s1', 's2'], FIXED_REGION)
    expect(assigne.series.map((s) => s.territory)).toEqual([FIXED_REGION, FIXED_REGION, FIXED_COMMUNE])
    const developpe = developperSeries(spec, ['s1', 's2'], { level: 'commune' })
    expect(developpe.series[0]!.territory).toEqual({ kind: 'generator', source: FIXED_EPCI_X, level: 'commune' })
    expect(developpe.series[1]!.territory).toEqual({ kind: 'generator', source: FIXED_EPCI_Y, level: 'commune' })
    expect(developpe.series[2]!.territory).toEqual(FIXED_COMMUNE)
    const replie = replierSeries(developpe, ['s1', 's2'])
    expect(replie.series[0]!.territory).toEqual(FIXED_EPCI_X)
    expect(replie.series[1]!.territory).toEqual(FIXED_EPCI_Y)
    expect(replie.series[2]!.territory).toEqual(FIXED_COMMUNE)
  })

  it('comptage après filtre effectif : figure ET sous-barre, 0 retenu nommé, erreur nommée', () => {
    const sans = filtreEffectif(undefined)
    expect(compterNiveauGenerateur(FIXED_EPCI_X, 'commune', sans, reference, { cahier: CAHIER_REGION }))
      .toEqual({ retenus: 2, eligibles: 2, motif: null })

    const ruralSeul = filtreEffectif(rural)
    const ruralEtLittoral = filtreEffectif(rural, littoralC)
    expect(compterNiveauGenerateur(FIXED_EPCI_X, 'commune', ruralSeul, reference, { cahier: CAHIER_REGION }))
      .toEqual({ retenus: 1, eligibles: 2, motif: null })
    expect(compterNiveauGenerateur(FIXED_EPCI_X, 'commune', ruralEtLittoral, reference, { cahier: CAHIER_REGION }))
      .toEqual({ retenus: 0, eligibles: 2, motif: FIGURE_TERRITOIRE_AUCUN_RETENU_TEXT })
    expect(compterNiveauGenerateur(FIXED_EPCI_X, 'commune', filtreEffectif(aucun), reference, { cahier: CAHIER_REGION }).retenus).toBe(0)

    const invalide: FiltreSpecData = {
      conditions: rural.conditions, expression: 'A ET (', auto: false,
    }
    const erreur = compterNiveauGenerateur(FIXED_EPCI_X, 'commune', filtreEffectif(invalide), reference, { cahier: CAHIER_REGION })
    expect(erreur.retenus).toBe(0)
    expect(erreur.motif).toBeTruthy()
    expect(erreur.motif).not.toBe(FIGURE_TERRITOIRE_AUCUN_RETENU_TEXT)
  })

  it('mapping toile -> cible écrite : segment ordinaire, segment générateur et série générée', () => {
    const spec = barreSpec([
      groupe('g1', [
        barre('b1', [segment(CELL, FIXED_EPCI_X), segment(CELL2, CAHIER)]),
        barre('b2', [segment(CELL, { kind: 'generator', source: FIXED_EPCI_X, level: 'commune' }, 'dans-groupe')]),
      ]),
    ])
    const doc: CahierFigureSpecResolu = {
      prereglage: 'barres', mark: 'bar', rows: { kind: 'level', level: 'region' },
      encodings: {}, display: displayedByDefault(), texts: {}, bars: spec,
    }
    const modele = composeFigure({ spec: doc, reference, cohorts: [], discovery })
    const specOps = specStockeeAvecListeDepuisResolue(doc).spec.bars!
    const cibleOrdinaire = cibleModeleDepuisSegment(specOps, modele.bars, 'b1', 1)
    expect(cibleOrdinaire).toMatchObject({ barId: 'b1', segmentIndex: 1 })
    const membre = modele.bars!.bars.find((b) => b.generatedBy === 'b2')!
    const cibleGeneree = cibleModeleDepuisSegment(specOps, modele.bars, membre.id, 0)
    expect(cibleGeneree).toMatchObject({ barId: 'b2', segmentIndex: 0 })
    expect(selectionModeleDepuisSegments(specOps, modele.bars, [{ barId: 'b2', segmentIndex: 0, key: 'b2::0' }]))
      .toContain(`${membre.id}::0`)

    const courbeSpec: FigureCourbeSpec = {
      series: [serie('s1', { kind: 'generator', source: FIXED_EPCI_X, level: 'commune' })],
      axe: 'horizon', nameSource: 'cellule',
    }
    const courbeDoc: CahierFigureSpecResolu = {
      prereglage: 'courbe', mark: 'line', rows: { kind: 'level', level: 'commune' },
      encodings: {}, display: displayedByDefault(), texts: {}, courbe: courbeSpec,
    }
    const courbeModele = composeFigure({ spec: courbeDoc, reference, cohorts: [], discovery })
    const serieGeneree = courbeModele.courbe!.series.find((s) => s.generatedBy === 's1')!
    expect(cibleSerieDepuisModele(courbeModele.courbe, serieGeneree.id)).toBe('s1')
    expect(selectionModeleDepuisSeries(courbeSpec, courbeModele.courbe, ['s1'])).toContain(serieGeneree.id)
  })
})

/* ------------------------------------------------------------------ interface */

describe('Territoire(s) - onglet dans le dialogue (#1488)', () => {
  it('Barres : l’onglet Territoire(s) existe, la toile et la liste montrent les segments et leur binding, Valider n’est pas bloqué', async () => {
    const spec = docBarres([
      groupe('g1', [
        barre('b1', [segment(CELL, FIXED_REGION), segment(CELL2, CAHIER)]),
      ]),
    ])
    const w = monterChoix(spec)
    await attendreAcquisitions()
    const onglet = w.find('[data-onglet="territoire"]')
    expect(onglet.exists()).toBe(true)
    expect(onglet.text()).toContain(FIGURE_SECTION_TERRITOIRE_LABEL)
    await onglet.trigger('click')
    expect(w.find('[data-onglet-territoire][data-mode="barres"]').exists()).toBe(true)
    expect(w.find('[data-barres-canvas]').exists()).toBe(true)
    const cible0 = w.find('[data-territoire-cible="b1::0"]')
    const cible1 = w.find('[data-territoire-cible="b1::1"]')
    expect(cible0.exists()).toBe(true)
    expect(cible0.find('[data-binding]').text()).toBe('Bretagne')
    expect(cible1.find('[data-binding]').text()).toBe('Territoire du Cahier')
    expect(boutonTexte(w, 'Valider').attributes('disabled')).toBeUndefined()
  })

  it('Barres : sélectionner un segment générateur développé teinte TOUS ses membres, pas les autres (#1488)', async () => {
    const spec = docBarres([
      groupe('g1', [
        barre('b1', [segment(CELL, GEN_EPCI_X, 'dans-groupe')]),
        barre('b2', [segment(CELL2, FIXED_REGION)]),
      ]),
    ])
    const w = monterChoix(spec)
    await attendreAcquisitions()
    await w.find('[data-onglet="territoire"]').trigger('click')
    const canvas = w.find('[data-barres-canvas]')
    const membres = canvas.findAll('[data-barre-id^="b1::"] .cahier-barres__segment')
    expect(membres.length).toBeGreaterThan(0)
    expect(membres.every((m) => m.attributes('data-segment-choisi') === undefined)).toBe(true)

    await w.find('[data-territoire-cible="b1::0"]').trigger('click')
    expect(membres.every((m) => m.attributes('data-segment-choisi') !== undefined)).toBe(true)
    expect(membres.every((m) => m.classes().includes('cahier-barres__segment--choisi'))).toBe(true)
    const autres = canvas.findAll('[data-barre-id="b2"] .cahier-barres__segment')
    expect(autres.length).toBeGreaterThan(0)
    expect(autres.every((m) => m.attributes('data-segment-choisi') === undefined)).toBe(true)

    // Sélection mixte : l'ordinaire b2::0 se teinte aussi, sans teinter un autre générateur.
    await w.find('[data-territoire-cible="b2::0"]').trigger('click')
    expect(autres.every((m) => m.attributes('data-segment-choisi') !== undefined)).toBe(true)
    expect(membres.every((m) => m.attributes('data-segment-choisi') !== undefined)).toBe(true)
  })

  it('Courbe : l’onglet Territoire(s) existe, la liste montre les séries et leur binding', async () => {
    const spec = docCourbe([serie('s1', FIXED_REGION), serie('s2', CAHIER)])
    const w = monterChoix(spec)
    await attendreAcquisitions()
    await w.find('[data-onglet="territoire"]').trigger('click')
    expect(w.find('[data-onglet-territoire][data-mode="courbe"]').exists()).toBe(true)
    expect(w.find('[data-territoire-cible="s1"] [data-binding]').text()).toBe('Bretagne')
    expect(w.find('[data-territoire-cible="s2"] [data-binding]').text()).toBe('Territoire du Cahier')
    expect(w.find('[data-developper]').exists()).toBe(false)
  })

  it('Nuage : aucun onglet Territoire(s)', async () => {
    const spec: CahierFigureSpecResolu = {
      prereglage: 'nuage', mark: 'point', rows: { kind: 'level', level: 'commune' },
      encodings: {}, display: displayedByDefault(), texts: {},
    }
    const w = monterChoix(spec)
    expect(w.find('[data-onglet="territoire"]').exists()).toBe(false)
  })

  it('Barres : clic sur un segment de la pile, multi-sélection par la liste, assignation collective en une écriture, sans ouvrir le dialogue', async () => {
    const spec = docBarres([
      groupe('g1', [
        barre('b1', [segment(CELL, FIXED_REGION), segment(CELL2, CAHIER)]),
        barre('b2', [segment(CELL, FIXED_REGION)]),
      ]),
    ])
    const w = monterChoix(spec)
    await attendreAcquisitions()
    await w.find('[data-onglet="territoire"]').trigger('click')
    const rectSegment = w.find('[data-barres-canvas] [data-barre-id="b1"] .cahier-barres__segment[data-segment-index="1"]')
    expect(rectSegment.exists()).toBe(true)
    await rectSegment.trigger('click')
    expect(w.find('[data-territoire-cible="b1::1"]').attributes('aria-pressed')).toBe('true')
    expect(w.find('[data-panneau-territoire]').text()).toContain('Territoire du Cahier')
    expect(rectSegment.attributes('data-segment-choisi')).toBeDefined()
    // Multi-sélection : ajoute b2::0 par la liste ; re-sélectionner b1::1 le retire.
    await w.find('[data-territoire-cible="b2::0"]').trigger('click')
    expect(w.find('[data-territoire-cible="b2::0"]').attributes('aria-pressed')).toBe('true')
    expect(w.find('[data-panneau-territoire]').text()).toContain('2 segments sélectionnés')
    expect(w.find('[data-bindings-choisis] [data-binding-cible="b1::1"]').text()).toContain('Territoire du Cahier')
    expect(w.find('[data-bindings-choisis] [data-binding-cible="b2::0"]').text()).toContain('Bretagne')

    await w.find('[data-territoire-collectif]').trigger('click')
    const menu = new DOMWrapper(document.body)
    await menu.find('.bouton-comparaison__champ').setValue('EPCI X')
    await new Promise((resolve) => setTimeout(resolve, 250))
    const option = [...document.querySelectorAll('.bouton-comparaison__option:not([data-option-cahier])')]
      .find((o) => o.textContent?.includes('EPCI X'))!
    await new DOMWrapper(option).trigger('click')
    await flushPromises()
    expect(w.find('[data-bindings-choisis] [data-binding-cible="b1::1"]').text()).toContain('EPCI X')
    expect(w.find('[data-bindings-choisis] [data-binding-cible="b2::0"]').text()).toContain('EPCI X')
    expect(w.find('[data-territoire-cible="b1::1"] [data-binding]').text()).toBe('EPCI X')
    expect(w.find('[data-territoire-cible="b2::0"] [data-binding]').text()).toBe('EPCI X')
    expect(w.find('[data-territoire-cible="b1::0"] [data-binding]').text()).toBe('Bretagne')
    expect(w.find('[data-dialogue-developper]').exists()).toBe(false)
    expect(w.find('[data-developper]').attributes('disabled')).toBeUndefined()

    await boutonTexte(w, 'Valider').trigger('click')
    const saved = w.emitted('save')!.at(-1)![0] as CahierFigureSpecResolu
    expect(saved.bars!.bars[0]!.barres[0]!.segments[1]!.territory).toEqual(FIXED_EPCI_X)
    expect(saved.bars!.bars[0]!.barres[1]!.segments[0]!.territory).toEqual(FIXED_EPCI_X)
    expect(saved.bars!.bars[0]!.barres[0]!.segments[0]!.territory).toEqual(FIXED_REGION)
  })

  it('Courbe : sélection multiple par la liste et assignation collective au Cahier en une écriture', async () => {
    const spec = docCourbe([serie('s1', FIXED_REGION), serie('s2', FIXED_REGION), serie('s3', FIXED_EPCI_X)])
    const w = monterChoix(spec)
    await attendreAcquisitions()
    await w.find('[data-onglet="territoire"]').trigger('click')
    await w.find('[data-territoire-cible="s1"]').trigger('click')
    await w.find('[data-territoire-cible="s2"]').trigger('click')
    expect(w.find('[data-panneau-territoire]').text()).toContain('2 séries sélectionnées')
    await w.find('[data-territoire-collectif]').trigger('click')
    await new DOMWrapper(document.body).find('[data-option-cahier]').trigger('click')
    await flushPromises()
    expect(w.find('[data-territoire-cible="s1"] [data-binding]').text()).toBe('Territoire du Cahier')
    expect(w.find('[data-territoire-cible="s2"] [data-binding]').text()).toBe('Territoire du Cahier')
    expect(w.find('[data-territoire-cible="s3"] [data-binding]').text()).toBe('EPCI X')
    await boutonTexte(w, 'Valider').trigger('click')
    const saved = w.emitted('save')!.at(-1)![0] as CahierFigureSpecResolu
    expect(saved.courbe!.series.map((s) => s.territory)).toEqual([CAHIER, CAHIER, FIXED_EPCI_X])
  })

  it('Développer Barres : source nommée, compteurs après filtre effectif, niveau immédiat présélectionné, placement et écriture génératrice', async () => {
    const spec = docBarres([
      groupe('g1', [barre('b1', [segment(CELL, FIXED_EPCI_X)])]),
    ], rural)
    // Filtre de la sous-barre : littoral C — le filtre effectif rural ET littoral ne retient aucune commune d'EPCI X.
    const avecFiltreBarre = docBarres([
      groupe('g1', [barre('b1', [segment(CELL, FIXED_EPCI_X)], { filtre: littoralC })]),
    ], rural)
    const w = monterChoix(avecFiltreBarre)
    await attendreAcquisitions()
    await w.find('[data-onglet="territoire"]').trigger('click')
    await w.find('[data-territoire-cible="b1::0"]').trigger('click')
    await w.find('[data-developper]').trigger('click')
    const dialogue = w.find('[data-dialogue-developper]')
    expect(dialogue.exists()).toBe(true)
    expect(dialogue.element.tagName).toBe('DIALOG')
    expect(dialogue.attributes('aria-modal')).toBe('true')
    const titreId = dialogue.attributes('aria-labelledby')
    expect(titreId).toBeTruthy()
    expect(w.find(`#${titreId}`).text()).toBe(FIGURE_TERRITOIRE_DIALOGUE_LABEL)
    expect(dialogue.find('.cahier-dialog__close').attributes('aria-label')).toBe('Fermer la fenêtre')
    expect(dialogue.find('[data-dialogue-source]').text()).toContain('EPCI X')
    expect(dialogue.findAll('[data-niveau-option]').map((n) => n.attributes('data-niveau-option'))).toEqual(['commune'])
    const compte = dialogue.find('[data-niveau-option="commune"] [data-groupe-compte]').text()
    expect(compte).toContain('EPCI X')
    expect(compte).toContain('filtre du segment')
    expect(compte).toContain('0 commune retenue sur 2')
    const raison = dialogue.find('[data-raison-developper]').text()
    expect(raison).toContain('EPCI X')
    expect(raison).toContain('filtre du segment')
    expect(raison).toContain(FIGURE_TERRITOIRE_AUCUN_RETENU_TEXT)
    expect(dialogue.find('[data-confirmer-developper]').attributes('disabled')).toBeDefined()

    // Annuler n'écrit rien.
    await dialogue.find('[data-annuler-developper]').trigger('click')
    expect(w.find('[data-dialogue-developper]').exists()).toBe(false)
    expect(w.find('[data-territoire-cible="b1::0"] [data-binding]').text()).toBe('EPCI X')

    // Sans filtre de barre, le filtre de figure rural laisse 1 commune sur 2.
    const w2 = monterChoix(spec)
    await attendreAcquisitions()
    await w2.find('[data-onglet="territoire"]').trigger('click')
    await w2.find('[data-territoire-cible="b1::0"]').trigger('click')
    await w2.find('[data-developper]').trigger('click')
    const dialogue2 = w2.find('[data-dialogue-developper]')
    const compte2 = dialogue2.find('[data-niveau-option="commune"] [data-groupe-compte]').text()
    expect(compte2).toContain('EPCI X')
    expect(compte2).toContain('1 commune retenue sur 2')
    expect(dialogue2.find('[data-confirmer-developper]').attributes('disabled')).toBeUndefined()
    const radioCommune = dialogue2.find('[data-niveau-option="commune"] input')
    expect((radioCommune.element as HTMLInputElement).checked).toBe(true)
    await dialogue2.find('[data-placement-option="nouveaux-groupes"] input').setValue(true)
    await dialogue2.find('[data-confirmer-developper]').trigger('click')
    expect(w2.find('[data-dialogue-developper]').exists()).toBe(false)
    expect(w2.find('[data-territoire-cible="b1::0"] [data-binding]').text())
      .toBe('Développé — EPCI X · communes')
    expect(w2.find('[data-replier]').text()).toBe(FIGURE_TERRITOIRE_REPLIER_LABEL)
    await boutonTexte(w2, 'Valider').trigger('click')
    const saved = w2.emitted('save')!.at(-1)![0] as CahierFigureSpecResolu
    const seg = saved.bars!.bars[0]!.barres[0]!.segments[0]!
    expect(seg.territory).toEqual({ kind: 'generator', source: FIXED_EPCI_X, level: 'commune' })
    expect(seg.placement).toBe('nouveaux-groupes')
  })

  it('Développer Courbe : niveaux sous la source, filtre de figure seulement, niveau immédiat présélectionné, confirmation', async () => {
    const spec = docCourbe([serie('s1', FIXED_REGION), serie('s2', FIXED_EPCI_X)], rural)
    const w = monterChoix(spec)
    await attendreAcquisitions()
    await w.find('[data-onglet="territoire"]').trigger('click')
    await w.find('[data-territoire-cible="s1"]').trigger('click')
    await w.find('[data-developper]').trigger('click')
    const dialogue = w.find('[data-dialogue-developper]')
    expect(dialogue.find('[data-dialogue-source]').text()).toContain('Bretagne')
    expect(dialogue.findAll('[data-niveau-option]').map((n) => n.attributes('data-niveau-option')))
      .toEqual(['departement', 'epci', 'commune'])
    expect(dialogue.find('[data-placement-option]').exists()).toBe(false)
    const radioDepartement = dialogue.find('[data-niveau-option="departement"] input')
    expect((radioDepartement.element as HTMLInputElement).checked).toBe(true)
    // Filtre figure rural : au niveau commune, 2 communes retenues sur 4 sous Bretagne.
    await dialogue.find('[data-niveau-option="commune"] input').setValue(true)
    const compteCommune = dialogue.find('[data-niveau-option="commune"] [data-groupe-compte]').text()
    expect(compteCommune).toContain('Bretagne')
    expect(compteCommune).toContain('filtre de la figure')
    expect(compteCommune).toContain('2 communes retenues sur 4')
    await dialogue.find('[data-confirmer-developper]').trigger('click')
    expect(w.find('[data-dialogue-developper]').exists()).toBe(false)
    await boutonTexte(w, 'Valider').trigger('click')
    const saved = w.emitted('save')!.at(-1)![0] as CahierFigureSpecResolu
    expect(saved.courbe!.series[0]!.territory).toEqual({ kind: 'generator', source: FIXED_REGION, level: 'commune' })
    expect(saved.courbe!.series[1]!.territory).toEqual(FIXED_EPCI_X)
  })

  it('Développer Courbe : 0 retenu bloque la confirmation avec le motif du filtre effectif ; Annuler n’écrit rien', async () => {
    const spec = docCourbe([serie('s1', FIXED_REGION)], aucun)
    const w = monterChoix(spec)
    await attendreAcquisitions()
    await w.find('[data-onglet="territoire"]').trigger('click')
    await w.find('[data-territoire-cible="s1"]').trigger('click')
    await w.find('[data-developper]').trigger('click')
    const dialogue = w.find('[data-dialogue-developper]')
    await dialogue.find('[data-niveau-option="commune"] input').setValue(true)
    const compteZero = dialogue.find('[data-niveau-option="commune"] [data-groupe-compte]').text()
    expect(compteZero).toContain('Bretagne')
    expect(compteZero).toContain('filtre de la figure')
    expect(compteZero).toContain('0 commune retenue sur 4')
    const raisonZero = dialogue.find('[data-raison-developper]').text()
    expect(raisonZero).toContain('Bretagne')
    expect(raisonZero).toContain('filtre de la figure')
    expect(raisonZero).toContain(FIGURE_TERRITOIRE_AUCUN_RETENU_TEXT)
    expect(dialogue.find('[data-confirmer-developper]').attributes('disabled')).toBeDefined()
    await dialogue.find('[data-annuler-developper]').trigger('click')
    expect(w.find('[data-territoire-cible="s1"] [data-binding]').text()).toBe('Bretagne')
    await boutonTexte(w, 'Valider').trigger('click')
    const saved = w.emitted('save')!.at(-1)![0] as CahierFigureSpecResolu
    expect(saved.courbe!.series[0]!.territory).toEqual(FIXED_REGION)
  })

  it('Courbe : le filtre de sous-barre des Barres n’entre pas dans l’aperçu d’une série', async () => {
    // Une série Cahier sur region, figure sans filtre : 4 communes retenues sur 4, même si un filtre « aucun » traîne sur une barre.
    const spec: CahierFigureSpecResolu = {
      ...docCourbe([serie('s1', CAHIER)]),
      bars: barreSpec([groupe('g1', [barre('b1', [segment(CELL, FIXED_REGION)], { filtre: aucun })])]),
    }
    const w = monterChoix(spec, { territoire: CAHIER_REGION })
    await attendreAcquisitions()
    await w.find('[data-onglet="territoire"]').trigger('click')
    await w.find('[data-territoire-cible="s1"]').trigger('click')
    await w.find('[data-developper]').trigger('click')
    const dialogue = w.find('[data-dialogue-developper]')
    await dialogue.find('[data-niveau-option="commune"] input').setValue(true)
    const compte = dialogue.find('[data-niveau-option="commune"] [data-groupe-compte]').text()
    expect(compte).toContain('filtre de la figure')
    expect(compte).toContain('4 communes retenues sur 4')
  })

  it('Anneau : l’onglet Territoire(s) montre les parts et le générateur s’écrit par Développer puis Valider', async () => {
    const spec = docAnneau([
      { id: 'r1', parts: [partAnneau(CELL, FIXED_REGION), partAnneau(CELL2, CAHIER)], tourComplet: { kind: 'somme' } },
    ])
    const w = monterChoix(spec)
    await attendreAcquisitions()
    const onglet = w.find('[data-onglet="territoire"]')
    expect(onglet.exists()).toBe(true)
    await onglet.trigger('click')
    expect(w.find('[data-onglet-territoire][data-mode="anneau"]').exists()).toBe(true)
    expect(w.find('[data-anneau-canvas] [data-donut-arc]').exists()).toBe(true)
    expect(w.find('[data-territoire-cible="r1::0"] [data-binding]').text()).toBe('Bretagne')
    expect(w.find('[data-territoire-cible="r1::1"] [data-binding]').text()).toBe('Territoire du Cahier')

    await w.find('[data-territoire-cible="r1::0"]').trigger('click')
    expect(w.find('[data-panneau-territoire]').text()).toContain('1 part sélectionnée')
    expect(w.find('[data-developper]').attributes('disabled')).toBeUndefined()
    await w.find('[data-developper]').trigger('click')
    const dialogue = w.find('[data-dialogue-developper]')
    expect(dialogue.exists()).toBe(true)
    expect(dialogue.find('[data-dialogue-source]').text()).toContain('Bretagne')
    expect(dialogue.findAll('[data-niveau-option]').map((n) => n.attributes('data-niveau-option')))
      .toEqual(['departement', 'epci', 'commune'])
    expect(dialogue.find('[data-placement-option]').exists()).toBe(false)
    await dialogue.find('[data-confirmer-developper]').trigger('click')
    expect(w.find('[data-dialogue-developper]').exists()).toBe(false)
    expect(w.find('[data-territoire-cible="r1::0"] [data-binding]').text()).toBe('Développé — Bretagne · départements')
    expect(w.find('[data-replier]').exists()).toBe(true)

    // Replier : le générateur revient à sa source unique.
    await w.find('[data-replier]').trigger('click')
    expect(w.find('[data-territoire-cible="r1::0"] [data-binding]').text()).toBe('Bretagne')

    // Assignation collective : la part choisie prend le territoire du Cahier en une écriture.
    await w.find('[data-territoire-collectif]').trigger('click')
    await new DOMWrapper(document.body).find('[data-option-cahier]').trigger('click')
    await flushPromises()
    expect(w.find('[data-territoire-cible="r1::0"] [data-binding]').text()).toBe('Territoire du Cahier')
    expect(w.find('[data-territoire-cible="r1::1"] [data-binding]').text()).toBe('Territoire du Cahier')

    await boutonTexte(w, 'Valider').trigger('click')
    const saved = w.emitted('save')!.at(-1)![0] as CahierFigureSpecResolu
    expect(saved.anneau!.groupes[0]!.rings[0]!.parts[0]!.territory).toEqual(CAHIER)
  })

  it('Replier : un segment générateur revient à sa source unique, un segment non développé n’offre pas Replier', async () => {
    const spec = docBarres([
      groupe('g1', [
        barre('b1', [segment(CELL, { kind: 'generator', source: FIXED_EPCI_X, level: 'commune' }, 'nouveaux-groupes')]),
        barre('b2', [segment(CELL, FIXED_EPCI_X)]),
      ]),
    ])
    const w = monterChoix(spec)
    await attendreAcquisitions()
    await w.find('[data-onglet="territoire"]').trigger('click')
    expect(w.find('[data-territoire-cible="b1::0"] [data-binding]').text()).toBe('Développé — EPCI X · communes')
    await w.find('[data-territoire-cible="b2::0"]').trigger('click')
    expect(w.find('[data-replier]').exists()).toBe(false)
    await w.find('[data-territoire-cible="b1::0"]').trigger('click')
    expect(w.find('[data-replier]').exists()).toBe(true)
    await w.find('[data-replier]').trigger('click')
    expect(w.find('[data-territoire-cible="b1::0"] [data-binding]').text()).toBe('EPCI X')
    expect(w.find('[data-replier]').exists()).toBe(false)
    await boutonTexte(w, 'Valider').trigger('click')
    const saved = w.emitted('save')!.at(-1)![0] as CahierFigureSpecResolu
    const seg = saved.bars!.bars[0]!.barres[0]!.segments[0]!
    expect(seg.territory).toEqual(FIXED_EPCI_X)
    expect(seg.placement).toBeUndefined()
  })

  it('Replier Courbe : une série génératrice revient à sa source unique', async () => {
    const spec = docCourbe([
      serie('s1', { kind: 'generator', source: FIXED_REGION, level: 'departement' }),
    ])
    const w = monterChoix(spec)
    await attendreAcquisitions()
    await w.find('[data-onglet="territoire"]').trigger('click')
    expect(w.find('[data-territoire-cible="s1"] [data-binding]').text()).toBe('Développé — Bretagne · départements')
    await w.find('[data-territoire-cible="s1"]').trigger('click')
    await w.find('[data-replier]').trigger('click')
    expect(w.find('[data-territoire-cible="s1"] [data-binding]').text()).toBe('Bretagne')
    await boutonTexte(w, 'Valider').trigger('click')
    const saved = w.emitted('save')!.at(-1)![0] as CahierFigureSpecResolu
    expect(saved.courbe!.series[0]!.territory).toEqual(FIXED_REGION)
  })

  it('Développer n’est actif que si tous les bindings choisis résolvent au-dessus de la commune', async () => {
    const spec = docBarres([
      groupe('g1', [
        barre('b1', [segment(CELL, FIXED_COMMUNE)]),
        barre('b2', [segment(CELL, FIXED_EPCI_X)]),
      ]),
    ])
    const w = monterChoix(spec)
    await attendreAcquisitions()
    await w.find('[data-onglet="territoire"]').trigger('click')
    await w.find('[data-territoire-cible="b1::0"]').trigger('click')
    expect(w.find('[data-developper]').attributes('disabled')).toBeDefined()
    expect(w.find('[data-developper]').attributes('title')).toBeTruthy()
    await w.find('[data-territoire-cible="b2::0"]').trigger('click')
    expect(w.find('[data-developper]').attributes('disabled')).toBeDefined()
    await w.find('[data-territoire-cible="b1::0"]').trigger('click')
    expect(w.find('[data-developper]').attributes('disabled')).toBeUndefined()
    // Cliquer Développer ouvre le dialogue ; assigner un fixe ne l'ouvrait pas (déjà couvert).
    expect(w.find('[data-developper]').text()).toBe(FIGURE_TERRITOIRE_DEVELOPPER_LABEL)
    await w.find('[data-developper]').trigger('click')
    expect(w.find('[data-dialogue-developper]').exists()).toBe(true)
  })

  it('Cahier sur une commune : Développer reste inactif ; Cahier sur une région : actif', async () => {
    const spec = docBarres([groupe('g1', [barre('b1', [segment(CELL, CAHIER)])])])
    const wCommune = monterChoix(spec, { territoire: CAHIER_COMMUNE })
    await attendreAcquisitions()
    await wCommune.find('[data-onglet="territoire"]').trigger('click')
    await wCommune.find('[data-territoire-cible="b1::0"]').trigger('click')
    expect(wCommune.find('[data-developper]').attributes('disabled')).toBeDefined()

    const wRegion = monterChoix(spec, { territoire: CAHIER_REGION })
    await attendreAcquisitions()
    await wRegion.find('[data-onglet="territoire"]').trigger('click')
    await wRegion.find('[data-territoire-cible="b1::0"]').trigger('click')
    expect(wRegion.find('[data-developper]').attributes('disabled')).toBeUndefined()
  })

  it('Courbe : clic sur une série du dessin bascule sa sélection Territoire(s) sur la toile unique (#1488 restauré, #1663 revue round 5)', async () => {
    const spec = docCourbe([serie('s1', FIXED_REGION), serie('s2', FIXED_EPCI_X)])
    const w = monterChoix(spec)
    await attendreAcquisitions()
    await w.find('[data-onglet="territoire"]').trigger('click')
    const serieDessin = w.find('[data-courbe-canvas] [data-serie-id="s1"]')
    expect(serieDessin.exists()).toBe(true)
    await serieDessin.trigger('click')
    expect(serieDessin.classes()).toContain('cahier-courbe__serie--choisie')
    expect(w.find('[data-territoire-cible="s1"]').attributes('aria-pressed')).toBe('true')
    await w.find('[data-territoire-cible="s2"]').trigger('click')
    expect(w.find('[data-territoire-cible="s2"]').attributes('aria-pressed')).toBe('true')
    expect(w.find('[data-territoire-cible="s1"]').attributes('aria-pressed')).toBe('true')
    await serieDessin.trigger('click')
    expect(w.find('[data-territoire-cible="s1"]').attributes('aria-pressed')).toBe('false')
    expect(w.find('[data-territoire-cible="s2"]').attributes('aria-pressed')).toBe('true')
  })

  it('Dialogue Développer : CahierDialog natif, focus initial sur Annuler, fermeture rendant le focus au déclencheur', async () => {
    const spec = docBarres([groupe('g1', [barre('b1', [segment(CELL, FIXED_REGION)])])])
    const w = monterChoix(spec)
    await attendreAcquisitions()
    await w.find('[data-onglet="territoire"]').trigger('click')
    await w.find('[data-territoire-cible="b1::0"]').trigger('click')
    await w.find('[data-developper]').trigger('click')
    await flushPromises()
    await nextTick()
    const dialogue = w.find('[data-dialogue-developper]')
    expect(dialogue.element.tagName).toBe('DIALOG')
    const annuler = dialogue.find('[data-annuler-developper]')
    expect(document.activeElement).toBe(annuler.element)
    // Échap (cancel natif du `<dialog>`) ferme et rend le focus au bouton Développer.
    await dialogue.trigger('cancel')
    await flushPromises()
    await nextTick()
    expect(w.find('[data-dialogue-developper]').exists()).toBe(false)
    expect(document.activeElement).toBe(w.find('[data-developper]').element)
    // La croix de CahierDialog ferme aussi et rend le focus.
    await w.find('[data-developper]').trigger('click')
    await flushPromises()
    await nextTick()
    await w.find('[data-dialogue-developper] .cahier-dialog__close').trigger('click')
    await flushPromises()
    await nextTick()
    expect(w.find('[data-dialogue-developper]').exists()).toBe(false)
    expect(document.activeElement).toBe(w.find('[data-developper]').element)
  })

  it('Développer Barres : même source dans deux sous-barres à filtres distincts — comptes par groupe, aucun cumul', async () => {
    const base = docBarres([
      groupe('g1', [
        barre('b1', [segment(CELL, FIXED_EPCI_X)], { filtre: rural }),
        barre('b2', [segment(CELL2, FIXED_EPCI_X)], { filtre: littoralC }),
      ]),
    ])
    const spec: CahierFigureSpecResolu = {
      ...base,
      bars: { ...base.bars!, labels: { b1: 'Barre rurale', b2: 'Barre littorale' } },
    }
    const w = monterChoix(spec)
    await attendreAcquisitions()
    await w.find('[data-onglet="territoire"]').trigger('click')
    await w.find('[data-territoire-cible="b1::0"]').trigger('click')
    await w.find('[data-territoire-cible="b2::0"]').trigger('click')
    await w.find('[data-developper]').trigger('click')
    const dialogue = w.find('[data-dialogue-developper]')
    const lignes = dialogue.findAll('[data-niveau-option="commune"] [data-groupe-compte]')
    expect(lignes).toHaveLength(2)
    expect(lignes[0]!.text()).toContain('EPCI X')
    expect(lignes[0]!.text()).toContain('Barre rurale')
    expect(lignes[0]!.text()).toContain('1 commune retenue sur 2')
    expect(lignes[1]!.text()).toContain('EPCI X')
    expect(lignes[1]!.text()).toContain('Barre littorale')
    expect(lignes[1]!.text()).toContain('1 commune retenue sur 2')
    expect(dialogue.text()).not.toContain('2 communes retenues sur 4')
    expect(dialogue.find('[data-confirmer-developper]').attributes('disabled')).toBeUndefined()
  })

  it('Développer Barres : deux segments d’une MÊME barre à filtres distincts — deux groupes, aucune fusion ni cumul', async () => {
    const base = docBarres([
      groupe('g1', [
        barre('b1', [
          segment(CELL, FIXED_EPCI_X, undefined, rural),
          segment(CELL2, FIXED_EPCI_X, undefined, littoralC),
        ]),
      ]),
    ])
    const spec: CahierFigureSpecResolu = {
      ...base,
      bars: { ...base.bars!, labels: { b1: 'Barre mixte' } },
    }
    const w = monterChoix(spec)
    await attendreAcquisitions()
    await w.find('[data-onglet="territoire"]').trigger('click')
    await w.find('[data-territoire-cible="b1::0"]').trigger('click')
    await w.find('[data-territoire-cible="b1::1"]').trigger('click')
    // Portée = les deux segments choisis, jamais les ids bruts ni « sous-barre ».
    expect(w.find('[data-filtre-portee]').text()).toContain('Filtres des segments')
    expect(w.find('[data-filtre-portee]').text()).toContain('Indicateur')
    expect(w.find('[data-filtre-portee]').text()).toContain('Autre indicateur')
    expect(w.find('[data-filtre-portee]').text()).not.toContain('b1::')
    expect(w.find('[data-filtre-portee]').text()).not.toContain('sous-barre')
    await w.find('[data-developper]').trigger('click')
    const dialogue = w.find('[data-dialogue-developper]')
    const lignes = dialogue.findAll('[data-niveau-option="commune"] [data-groupe-compte]')
    expect(lignes).toHaveLength(2)
    expect(lignes[0]!.text()).toContain('EPCI X')
    expect(lignes[0]!.text()).toContain('1 commune retenue sur 2')
    expect(lignes[1]!.text()).toContain('EPCI X')
    expect(lignes[1]!.text()).toContain('1 commune retenue sur 2')
    expect(lignes[0]!.text()).not.toBe(lignes[1]!.text())
    expect(dialogue.text()).not.toContain('2 communes retenues sur 4')
    // Pile répliquée : union des membres retenus par les deux filtres = 2 barres membres.
    expect(dialogue.find('[data-pile-repliquee]').text()).toContain('2 barres')
    expect(dialogue.find('[data-confirmer-developper]').attributes('disabled')).toBeUndefined()
  })

  it('Développer Barres : 0 retenu dans un groupe bloque et le motif nomme source + portée du filtre', async () => {
    const base = docBarres([
      groupe('g1', [
        barre('b1', [segment(CELL, FIXED_EPCI_X)], { filtre: rural }),
        barre('b2', [segment(CELL2, FIXED_EPCI_X)], { filtre: aucun }),
      ]),
    ])
    const spec: CahierFigureSpecResolu = {
      ...base,
      bars: { ...base.bars!, labels: { b1: 'Barre rurale', b2: 'Barre zéro' } },
    }
    const w = monterChoix(spec)
    await attendreAcquisitions()
    await w.find('[data-onglet="territoire"]').trigger('click')
    await w.find('[data-territoire-cible="b1::0"]').trigger('click')
    await w.find('[data-territoire-cible="b2::0"]').trigger('click')
    await w.find('[data-developper]').trigger('click')
    const dialogue = w.find('[data-dialogue-developper]')
    const lignes = dialogue.findAll('[data-niveau-option="commune"] [data-groupe-compte]')
    expect(lignes).toHaveLength(2)
    expect(lignes[0]!.text()).toContain('1 commune retenue sur 2')
    expect(lignes[1]!.text()).toContain('Barre zéro')
    expect(lignes[1]!.text()).toContain('0 commune retenue sur 2')
    expect(dialogue.find('[data-confirmer-developper]').attributes('disabled')).toBeDefined()
    const motif = dialogue.find('[data-raison-developper]').text()
    expect(motif).toContain('EPCI X')
    expect(motif).toContain('Barre zéro')
    expect(motif).not.toContain('Barre rurale')
    expect(motif).toContain(FIGURE_TERRITOIRE_AUCUN_RETENU_TEXT)
  })

  it('Redévelopper un générateur Barres : niveau et placement actuels présélectionnés, ne rien changer est sans effet', async () => {
    const segmentGen = segment(
      CELL,
      { kind: 'generator', source: FIXED_REGION, level: 'commune' },
      'nouveaux-groupes',
    )
    const spec = docBarres([groupe('g1', [barre('b1', [segmentGen])])])
    const w = monterChoix(spec)
    await attendreAcquisitions()
    await w.find('[data-onglet="territoire"]').trigger('click')
    await w.find('[data-territoire-cible="b1::0"]').trigger('click')
    await w.find('[data-developper]').trigger('click')
    const dialogue = w.find('[data-dialogue-developper]')
    expect((dialogue.find('[data-niveau-option="commune"] input').element as HTMLInputElement).checked).toBe(true)
    expect((dialogue.find('[data-placement-option="nouveaux-groupes"] input').element as HTMLInputElement).checked).toBe(true)
    await dialogue.find('[data-confirmer-developper]').trigger('click')
    await boutonTexte(w, 'Valider').trigger('click')
    const saved = w.emitted('save')!.at(-1)![0] as CahierFigureSpecResolu
    expect(saved.bars!.bars[0]!.barres[0]!.segments[0]).toEqual(segmentGen)
  })

  it('Redévelopper un générateur Courbe : niveau actuel présélectionné, ne rien changer est sans effet', async () => {
    const gen: FigureTerritoryBinding = { kind: 'generator', source: FIXED_REGION, level: 'commune' }
    const spec = docCourbe([serie('s1', gen)])
    const w = monterChoix(spec)
    await attendreAcquisitions()
    await w.find('[data-onglet="territoire"]').trigger('click')
    await w.find('[data-territoire-cible="s1"]').trigger('click')
    await w.find('[data-developper]').trigger('click')
    const dialogue = w.find('[data-dialogue-developper]')
    expect((dialogue.find('[data-niveau-option="commune"] input').element as HTMLInputElement).checked).toBe(true)
    await dialogue.find('[data-confirmer-developper]').trigger('click')
    await boutonTexte(w, 'Valider').trigger('click')
    const saved = w.emitted('save')!.at(-1)![0] as CahierFigureSpecResolu
    expect(saved.courbe!.series[0]!.territory).toEqual(gen)
  })

  it('Développer collectif multi-sources : seuls les niveaux communs sont offerts et présélectionnés (Région + EPCI)', async () => {
    const spec = docBarres([
      groupe('g1', [
        barre('b1', [segment(CELL, FIXED_REGION)]),
        barre('b2', [segment(CELL2, FIXED_EPCI_X)]),
      ]),
    ])
    const w = monterChoix(spec)
    await attendreAcquisitions()
    await w.find('[data-onglet="territoire"]').trigger('click')
    await w.find('[data-territoire-cible="b1::0"]').trigger('click')
    await w.find('[data-territoire-cible="b2::0"]').trigger('click')
    await w.find('[data-developper]').trigger('click')
    const dialogue = w.find('[data-dialogue-developper]')
    expect(dialogue.findAll('[data-niveau-option]').map((n) => n.attributes('data-niveau-option')))
      .toEqual(['commune'])
    expect((dialogue.find('[data-niveau-option="commune"] input').element as HTMLInputElement).checked).toBe(true)
  })

  it('Replier collectif mixte : ne replie que les cibles génératrices, les autres restent intactes', async () => {
    const gen: FigureTerritoryBinding = { kind: 'generator', source: FIXED_EPCI_X, level: 'commune' }
    const spec = docBarres([
      groupe('g1', [
        barre('b1', [segment(CELL, gen, 'nouveaux-groupes')]),
        barre('b2', [segment(CELL2, FIXED_REGION)]),
      ]),
    ])
    const w = monterChoix(spec)
    await attendreAcquisitions()
    await w.find('[data-onglet="territoire"]').trigger('click')
    await w.find('[data-territoire-cible="b1::0"]').trigger('click')
    await w.find('[data-territoire-cible="b2::0"]').trigger('click')
    expect(w.find('[data-replier]').exists()).toBe(true)
    await w.find('[data-replier]').trigger('click')
    expect(w.find('[data-territoire-cible="b1::0"] [data-binding]').text()).toBe('EPCI X')
    expect(w.find('[data-territoire-cible="b2::0"] [data-binding]').text()).toBe('Bretagne')
    await boutonTexte(w, 'Valider').trigger('click')
    const saved = w.emitted('save')!.at(-1)![0] as CahierFigureSpecResolu
    const segGen = saved.bars!.bars[0]!.barres[0]!.segments[0]!
    const segFixe = saved.bars!.bars[0]!.barres[1]!.segments[0]!
    expect(segGen.territory).toEqual(FIXED_EPCI_X)
    expect(segGen.placement).toBeUndefined()
    expect(segFixe.territory).toEqual(FIXED_REGION)
    expect(segFixe.placement).toBeUndefined()
  })

  it('Aperçu pile entière : compte les membres une fois et annonce la réplication par membre', async () => {
    const base = docBarres([
      groupe('g1', [
        barre('b1', [segment(CELL, { kind: 'fixed', type: 'epci', id: EPCI_VARIABLE }), segment(CELL2, { kind: 'fixed', type: 'epci', id: EPCI_VARIABLE })]),
      ]),
    ])
    const spec: CahierFigureSpecResolu = {
      ...base,
      bars: { ...base.bars!, labels: { b1: 'Barre double' } },
    }
    const w = monterChoix(spec, { reference: referenceAvecEpci(13) })
    await attendreAcquisitions()
    await w.find('[data-onglet="territoire"]').trigger('click')
    await w.find('[data-territoire-cible="b1::0"]').trigger('click')
    await w.find('[data-developper]').trigger('click')
    let dialogue = w.find('[data-dialogue-developper]')
    expect(dialogue.find('[data-pile-repliquee]').exists()).toBe(false)
    await dialogue.find('[data-annuler-developper]').trigger('click')
    // La sélection couvre maintenant toute la pile : réplication par membre.
    await w.find('[data-territoire-cible="b1::1"]').trigger('click')
    await w.find('[data-developper]').trigger('click')
    dialogue = w.find('[data-dialogue-developper]')
    expect(dialogue.findAll('[data-groupe-compte]')).toHaveLength(1)
    const note = dialogue.findAll('[data-pile-repliquee]')
    expect(note).toHaveLength(1)
    expect(note[0]!.text()).toContain('répliquée par membre')
    expect(note[0]!.text()).toContain('13 barres')
  })

  it('Avertit sans bloquer au-delà de 12 membres dans un même créneau, et se tait à 12 et en nouveaux créneaux', async () => {
    const build = (referenceTest: Territoire[]) => {
      const spec = docBarres([
        groupe('g1', [barre('b1', [segment(CELL, { kind: 'fixed', type: 'epci', id: EPCI_VARIABLE })])]),
      ])
      return monterChoix(spec, { reference: referenceTest })
    }
    const w12 = build(referenceAvecEpci(12))
    await attendreAcquisitions()
    await w12.find('[data-onglet="territoire"]').trigger('click')
    await w12.find('[data-territoire-cible="b1::0"]').trigger('click')
    await w12.find('[data-developper]').trigger('click')
    expect(w12.find('[data-dialogue-developper] [data-avertissement-creneau]').exists()).toBe(false)
    expect(w12.find('[data-confirmer-developper]').attributes('disabled')).toBeUndefined()

    const w13 = build(referenceAvecEpci(13))
    await attendreAcquisitions()
    await w13.find('[data-onglet="territoire"]').trigger('click')
    await w13.find('[data-territoire-cible="b1::0"]').trigger('click')
    await w13.find('[data-developper]').trigger('click')
    const dialogue = w13.find('[data-dialogue-developper]')
    const alerte = dialogue.find('[data-avertissement-creneau]')
    expect(alerte.exists()).toBe(true)
    expect(alerte.text()).toContain('Nouveaux créneaux')
    expect(dialogue.find('[data-confirmer-developper]').attributes('disabled')).toBeUndefined()
    await dialogue.find('[data-placement-option="nouveaux-groupes"] input').setValue(true)
    expect(dialogue.find('[data-avertissement-creneau]').exists()).toBe(false)
    expect(dialogue.find('[data-confirmer-developper]').attributes('disabled')).toBeUndefined()
  })

  it('Avertit sans bloquer quand la figure dépasserait 100 barres après l’opération', async () => {
    const build = (nombre: number) => {
      const barres = Array.from({ length: nombre }, (_, index) => barre(`b${index + 1}`, [segment(CELL, FIXED_REGION)]))
      return monterChoix(docBarres([groupe('g1', barres)]))
    }
    const w100 = build(97)
    await attendreAcquisitions()
    await w100.find('[data-onglet="territoire"]').trigger('click')
    await w100.find('[data-territoire-cible="b1::0"]').trigger('click')
    await w100.find('[data-developper]').trigger('click')
    await w100.find('[data-niveau-option="commune"] input').setValue(true)
    expect(w100.find('[data-dialogue-developper] [data-avertissement-total]').exists()).toBe(false)
    expect(w100.find('[data-confirmer-developper]').attributes('disabled')).toBeUndefined()

    const w101 = build(98)
    await attendreAcquisitions()
    await w101.find('[data-onglet="territoire"]').trigger('click')
    await w101.find('[data-territoire-cible="b1::0"]').trigger('click')
    await w101.find('[data-developper]').trigger('click')
    await w101.find('[data-niveau-option="commune"] input').setValue(true)
    const alerte = w101.find('[data-dialogue-developper] [data-avertissement-total]')
    expect(alerte.exists()).toBe(true)
    expect(alerte.text()).toContain('100')
    expect(alerte.text()).toContain('101')
    expect(w101.find('[data-confirmer-developper]').attributes('disabled')).toBeUndefined()
  })

  it('Territoire(s) : sélection vide = pas d’éditeur de filtre, texte d’aide seulement', async () => {
    const spec = docBarres([groupe('g1', [barre('b1', [segment(CELL, FIXED_EPCI_X)])])])
    const w = monterChoix(spec)
    await attendreAcquisitions()
    await w.find('[data-onglet="territoire"]').trigger('click')
    expect(w.find('[data-filtre-territoire]').exists()).toBe(false)
    const hint = w.find('[data-filtre-territoire-vide]')
    expect(hint.exists()).toBe(true)
    expect(hint.text()).toContain('filtre de population')
  })

  it('Territoire(s) : la portée du filtre nomme la ou les sous-barres propriétaires des segments choisis', async () => {
    const base = docBarres([
      groupe('g1', [
        barre('b1', [segment(CELL, FIXED_EPCI_X)]),
        barre('b2', [segment(CELL2, FIXED_REGION)]),
      ]),
    ])
    const spec: CahierFigureSpecResolu = {
      ...base,
      bars: { ...base.bars!, labels: { b1: 'Barre A', b2: 'Barre B' } },
    }
    const w = monterChoix(spec)
    await attendreAcquisitions()
    await w.find('[data-onglet="territoire"]').trigger('click')
    await w.find('[data-territoire-cible="b1::0"]').trigger('click')
    expect(w.find('[data-filtre-territoire]').exists()).toBe(true)
    expect(w.find('[data-filtre-portee]').text()).toBe('Filtre du segment « Indicateur (Barre A) »')
    expect(w.find('[data-filtre-territoire]').text()).not.toContain('sous-barre')
    await w.find('[data-territoire-cible="b2::0"]').trigger('click')
    expect(w.find('[data-filtre-portee]').text()).toBe('Filtres des segments « Indicateur (Barre A) », « Autre indicateur (Barre B) »')
    expect(w.find('[data-filtre-territoire]').text()).not.toContain('sous-barre')
  })

  it('Territoire(s) : le nom d’une sous-barre génératrice est résolu, jamais son id brut ; son nom écrit prime (#1488)', async () => {
    const idBrut = 'barre-mxpmgtvi-l4lrq1'
    const spec = docBarres([
      groupe('g1', [barre(idBrut, [segment(CELL, FIXED_EPCI_X, 'dans-groupe')])]),
    ])
    const w = monterChoix(spec)
    await attendreAcquisitions()
    await w.find('[data-onglet="territoire"]').trigger('click')
    await w.find(`[data-territoire-cible="${idBrut}::0"]`).trigger('click')
    expect(w.find('[data-filtre-portee]').text()).toBe('Filtre du segment « Indicateur »')
    expect(w.find('[data-filtre-portee]').text()).not.toContain(idBrut)
    const avecNom: CahierFigureSpecResolu = {
      ...spec,
      bars: { ...spec.bars!, labels: { [idBrut]: 'Mon nom' } },
    }
    const w2 = monterChoix(avecNom)
    await attendreAcquisitions()
    await w2.find('[data-onglet="territoire"]').trigger('click')
    await w2.find(`[data-territoire-cible="${idBrut}::0"]`).trigger('click')
    expect(w2.find('[data-filtre-portee]').text()).toBe('Filtre du segment « Indicateur (Mon nom) »')
  })

  it('Territoire(s) : éditer une condition met à jour le brouillon de la barre, identique dans l’onglet Filtre', async () => {
    const spec = docBarres([
      groupe('g1', [
        barre('b1', [segment(CELL, FIXED_EPCI_X)]),
        barre('b2', [segment(CELL2, FIXED_REGION)]),
      ]),
    ])
    const w = monterChoix(spec)
    await attendreAcquisitions()
    await w.find('[data-onglet="territoire"]').trigger('click')
    await w.find('[data-territoire-cible="b1::0"]').trigger('click')
    const filtre = w.find('[data-filtre-territoire]')
    await filtre.find('[data-filtre-ajouter-condition]').trigger('click')
    await filtre.find('[data-filtre-choix-reference="littoral"]').trigger('click')
    await filtre.find('[data-filtre-categorie="C"]').trigger('click')
    expect((filtre.find('[data-filtre-expression]').element as HTMLInputElement).value).toBe('A')
    expect(w.find('[data-filtre-resume]').text()).toContain('ittoral')
    // L'onglet Filtre montre la même portée et le même brouillon de segment.
    await w.find('[data-onglet="filtre"]').trigger('click')
    await attendreAcquisitions()
    // La portée suit la sélection Territoire(s) : segments (pas la figure entière).
    expect(w.find('[data-portee-figure]').attributes('aria-pressed')).toBe('false')
    expect((w.find('[data-filtre-expression]').element as HTMLInputElement).value).toBe('A')
    expect(w.find('[data-filtre-condition-lettre="A"]').exists()).toBe(true)
    await boutonTexte(w, 'Valider').trigger('click')
    const saved = w.emitted('save')!.at(-1)![0] as CahierFigureSpec
    const filtreSegment = saved.bars!.bars[0]!.barres[0]!.segments[0]!.filtre
    expect(filtreSegment).toBe('A')
    expect(saved.filtre).toBeUndefined()
    expect(saved.bars!.bars[0]!.barres[1]!.segments[0]!.filtre).toBeUndefined()
  })

  it('Territoire(s) Courbe : la sélection édite le brouillon de la figure, retrouvé dans l’onglet Filtre', async () => {
    const spec = docCourbe([serie('s1', FIXED_REGION)])
    const w = monterChoix(spec)
    await attendreAcquisitions()
    await w.find('[data-onglet="territoire"]').trigger('click')
    await w.find('[data-territoire-cible="s1"]').trigger('click')
    expect(w.find('[data-filtre-portee]').text()).toBe('Filtre de la figure')
    const filtre = w.find('[data-filtre-territoire]')
    await filtre.find('[data-filtre-ajouter-condition]').trigger('click')
    await filtre.find('[data-filtre-choix-reference="littoral"]').trigger('click')
    await filtre.find('[data-filtre-categorie="C"]').trigger('click')
    expect((filtre.find('[data-filtre-expression]').element as HTMLInputElement).value).toBe('A')
    await w.find('[data-onglet="filtre"]').trigger('click')
    expect((w.find('[data-filtre-expression]').element as HTMLInputElement).value).toBe('A')
    await boutonTexte(w, 'Valider').trigger('click')
    const saved = w.emitted('save')!.at(-1)![0] as CahierFigureSpec
    expect(saved.filtre).toBe('A')
  })

  it('Territoire(s) : édition multi-barres puis changement de sélection scelle le brouillon sur les barres quittées', async () => {
    const spec = docBarres([
      groupe('g1', [
        barre('b1', [segment(CELL, FIXED_EPCI_X)]),
        barre('b2', [segment(CELL2, FIXED_REGION)]),
      ]),
    ])
    const w = monterChoix(spec)
    await attendreAcquisitions()
    await w.find('[data-onglet="territoire"]').trigger('click')
    await w.find('[data-territoire-cible="b1::0"]').trigger('click')
    await w.find('[data-territoire-cible="b2::0"]').trigger('click')
    const filtre = w.find('[data-filtre-territoire]')
    await filtre.find('[data-filtre-ajouter-condition]').trigger('click')
    await filtre.find('[data-filtre-choix-reference="littoral"]').trigger('click')
    await filtre.find('[data-filtre-categorie="C"]').trigger('click')
    // Changer de sélection scelle l'édition multi sur b1+b2 avant de charger b1 seule.
    await w.find('[data-territoire-cible="b2::0"]').trigger('click')
    expect(w.find('[data-filtre-portee]').text()).toBe('Filtre du segment « Indicateur »')
    await boutonTexte(w, 'Valider').trigger('click')
    const saved = w.emitted('save')!.at(-1)![0] as CahierFigureSpec
    const [b1, b2] = saved.bars!.bars[0]!.barres
    // Format stocké (#1654) : l'expression seule sur les segments, la liste part au Cahier.
    expect(b1!.segments[0]!.filtre).toBe('A')
    expect(b2!.segments[0]!.filtre).toBe('A')
  })

  it('Territoire(s) : les compteurs du dialogue Développer suivent le brouillon de barre édité dans le panneau', async () => {
    const spec = docBarres([groupe('g1', [barre('b1', [segment(CELL, FIXED_EPCI_X)])])])
    const w = monterChoix(spec)
    await attendreAcquisitions()
    await w.find('[data-onglet="territoire"]').trigger('click')
    await w.find('[data-territoire-cible="b1::0"]').trigger('click')
    await w.find('[data-developper]').trigger('click')
    expect(w.find('[data-niveau-option="commune"] [data-groupe-compte]').text()).toContain('2 communes retenues sur 2')
    await w.find('[data-annuler-developper]').trigger('click')
    const filtre = w.find('[data-filtre-territoire]')
    await filtre.find('[data-filtre-ajouter-condition]').trigger('click')
    await filtre.find('[data-filtre-choix-reference="littoral"]').trigger('click')
    await filtre.find('[data-filtre-categorie="C"]').trigger('click')
    await w.find('[data-developper]').trigger('click')
    expect(w.find('[data-niveau-option="commune"] [data-groupe-compte]').text()).toContain('1 commune retenue sur 2')
    expect(w.find('[data-confirmer-developper]').attributes('disabled')).toBeUndefined()
  })

  it('Territoire(s) : les compteurs du dialogue Développer suivent le brouillon de figure édité dans l’onglet Filtre', async () => {
    const spec = docBarres([groupe('g1', [barre('b1', [segment(CELL, FIXED_EPCI_X)])])])
    const w = monterChoix(spec)
    await attendreAcquisitions()
    await w.find('[data-onglet="filtre"]').trigger('click')
    await w.find('[data-filtre-ajouter-condition]').trigger('click')
    await w.find('[data-filtre-choix-reference="littoral"]').trigger('click')
    await w.find('[data-filtre-categorie="C"]').trigger('click')
    await w.find('[data-onglet="territoire"]').trigger('click')
    await w.find('[data-territoire-cible="b1::0"]').trigger('click')
    await w.find('[data-developper]').trigger('click')
    expect(w.find('[data-niveau-option="commune"] [data-groupe-compte]').text()).toContain('1 commune retenue sur 2')
  })
})

/* ------------------------------------------------------------------ alpha (#1489) */

describe('Territoire(s) — alpha par segment/série (#1489)', () => {
  it('écritures collectives : chaque cible choisie reçoit l’alpha, les autres restent ; 100 s’écrit absent', () => {
    const spec = barsStockees([
      groupe('g1', [
        barre('b1', [segment(CELL, FIXED_REGION), segment(CELL2, CAHIER)]),
        barre('b2', [segment(CELL, FIXED_REGION)]),
      ]),
    ])
    const choisi = assignerAlphaSegments(spec, [
      { barId: 'b1', segmentIndex: 0, key: 'b1::0' },
      { barId: 'b2', segmentIndex: 0, key: 'b2::0' },
    ], 45)
    expect(choisi.bars[0]!.barres[0]!.segments[0]!.alpha).toBe(45)
    expect(choisi.bars[0]!.barres[0]!.segments[1]!.alpha).toBeUndefined()
    expect(choisi.bars[0]!.barres[1]!.segments[0]!.alpha).toBe(45)
    const plein = assignerAlphaSegments(choisi, [
      { barId: 'b1', segmentIndex: 0, key: 'b1::0' },
    ], 100)
    expect(plein.bars[0]!.barres[0]!.segments[0]!.alpha).toBeUndefined()

    const courbe: FigureCourbeSpec = {
      series: [serie('s1', FIXED_REGION), serie('s2', FIXED_REGION)],
      axe: 'horizon', nameSource: 'cellule',
    }
    const apres = assignerAlphaSeries(courbe, ['s1'], 70)
    expect(apres.series[0]!.alpha).toBe(70)
    expect(apres.series[1]!.alpha).toBeUndefined()
    expect(assignerAlphaSeries(apres, ['s1'], 100).series[0]!.alpha).toBeUndefined()
  })

  it('Barres : le panneau Territoire(s) lit l’alpha du segment choisi, l’écrit en %, et 100 revient à la pleine couleur', async () => {
    const spec = docBarres([
      groupe('g1', [
        barre('b1', [segment(CELL, FIXED_REGION), segment(CELL2, CAHIER)]),
      ]),
    ])
    const avecAlpha: CahierFigureSpecResolu = {
      ...spec,
      bars: {
        ...spec.bars!,
        bars: [{
          ...spec.bars!.bars[0]!,
          barres: [{
            ...spec.bars!.bars[0]!.barres[0]!,
            segments: spec.bars!.bars[0]!.barres[0]!.segments.map((s, i) => (i === 0 ? { ...s, alpha: 45 } : s)),
          }],
        }],
      },
    }
    const w = monterChoix(avecAlpha)
    await attendreAcquisitions()
    await w.find('[data-onglet="territoire"]').trigger('click')
    await w.find('[data-territoire-cible="b1::0"]').trigger('click')
    const plage = () => w.find('[data-alpha-plage]')
    expect(plage().attributes('min')).toBe('0')
    expect(plage().attributes('max')).toBe('100')
    expect((plage().element as HTMLInputElement).value).toBe('45')
    expect((w.find('[data-alpha-saisie]').element as HTMLInputElement).value).toBe('45')

    await plage().setValue('70')
    expect((w.find('[data-alpha-saisie]').element as HTMLInputElement).value).toBe('70')
    await boutonTexte(w, 'Valider').trigger('click')
    const saved = w.emitted('save')!.at(-1)![0] as CahierFigureSpecResolu
    expect(saved.bars!.bars[0]!.barres[0]!.segments[0]!.alpha).toBe(70)
    expect(saved.bars!.bars[0]!.barres[0]!.segments[1]!.alpha).toBeUndefined()
  })

  it('Barres : sélection collective de segments — un seul réglage écrit le même alpha partout', async () => {
    const spec = docBarres([
      groupe('g1', [
        barre('b1', [segment(CELL, FIXED_REGION)]),
        barre('b2', [segment(CELL2, CAHIER)]),
      ]),
    ])
    const w = monterChoix(spec)
    await attendreAcquisitions()
    await w.find('[data-onglet="territoire"]').trigger('click')
    await w.find('[data-territoire-cible="b1::0"]').trigger('click')
    await w.find('[data-territoire-cible="b2::0"]').trigger('click')
    expect((w.find('[data-alpha-saisie]').element as HTMLInputElement).value).toBe('100')
    await w.find('[data-alpha-plage]').setValue('60')
    expect((w.find('[data-alpha-saisie]').element as HTMLInputElement).value).toBe('60')
    await boutonTexte(w, 'Valider').trigger('click')
    const saved = w.emitted('save')!.at(-1)![0] as CahierFigureSpecResolu
    expect(saved.bars!.bars[0]!.barres[0]!.segments[0]!.alpha).toBe(60)
    expect(saved.bars!.bars[0]!.barres[1]!.segments[0]!.alpha).toBe(60)

    // Retour à 100 : la valeur redevient absente (pleine couleur).
    const w2 = monterChoix(saved)
    await attendreAcquisitions()
    await w2.find('[data-onglet="territoire"]').trigger('click')
    await w2.find('[data-territoire-cible="b1::0"]').trigger('click')
    expect((w2.find('[data-alpha-saisie]').element as HTMLInputElement).value).toBe('60')
    await w2.find('[data-alpha-plage]').setValue('100')
    await boutonTexte(w2, 'Valider').trigger('click')
    const plein = w2.emitted('save')!.at(-1)![0] as CahierFigureSpecResolu
    expect(plein.bars!.bars[0]!.barres[0]!.segments[0]!.alpha).toBeUndefined()
  })

  it('Barres : alphas distincts (45 % + 100 %) → état indéterminé « Plusieurs valeurs », puis le premier réglage écrit partout', async () => {
    const spec = docBarres([
      groupe('g1', [
        barre('b1', [segment(CELL, FIXED_REGION)]),
        barre('b2', [segment(CELL2, CAHIER)]),
      ]),
    ])
    const mixte: CahierFigureSpecResolu = {
      ...spec,
      bars: {
        ...spec.bars!,
        bars: [{
          ...spec.bars!.bars[0]!,
          barres: [{
            ...spec.bars!.bars[0]!.barres[0]!,
            segments: [{ ...spec.bars!.bars[0]!.barres[0]!.segments[0]!, alpha: 45 }],
          }, spec.bars!.bars[0]!.barres[1]!],
        }],
      },
    }
    const w = monterChoix(mixte)
    await attendreAcquisitions()
    await w.find('[data-onglet="territoire"]').trigger('click')
    await w.find('[data-territoire-cible="b1::0"]').trigger('click')
    expect((w.find('[data-alpha-saisie]').element as HTMLInputElement).value).toBe('45')
    expect(w.find('[data-alpha-plage]').attributes('data-alpha-indetermine')).toBeUndefined()
    await w.find('[data-territoire-cible="b2::0"]').trigger('click')
    expect((w.find('[data-alpha-saisie]').element as HTMLInputElement).value).toBe('')
    expect(w.find('[data-alpha-saisie]').attributes('placeholder')).toBe(FIGURE_TERRITOIRE_ALPHA_MIXTE_PLACEHOLDER)
    const plage = w.find('[data-alpha-plage]')
    expect(plage.attributes('data-alpha-indetermine')).toBeDefined()
    expect(plage.classes()).toContain('onglet-territoire__alpha-plage--indetermine')
    expect(plage.attributes('aria-valuetext')).toBe(FIGURE_TERRITOIRE_ALPHA_PLUSIEURS_VALEURS_LABEL)
    expect(plage.attributes('value')).toBeUndefined()

    await plage.setValue('60')
    expect((w.find('[data-alpha-saisie]').element as HTMLInputElement).value).toBe('60')
    expect(w.find('[data-alpha-plage]').attributes('data-alpha-indetermine')).toBeUndefined()
    await boutonTexte(w, 'Valider').trigger('click')
    const saved = w.emitted('save')!.at(-1)![0] as CahierFigureSpecResolu
    expect(saved.bars!.bars[0]!.barres[0]!.segments[0]!.alpha).toBe(60)
    expect(saved.bars!.bars[0]!.barres[1]!.segments[0]!.alpha).toBe(60)
  })

  it('Barres : alphas uniformes (70 % et absents = 100 %) affichent la valeur commune, jamais indéterminée', async () => {
    const spec = docBarres([
      groupe('g1', [
        barre('b1', [segment(CELL, FIXED_REGION)]),
        barre('b2', [segment(CELL2, CAHIER)]),
      ]),
    ])
    const uniforme70: CahierFigureSpecResolu = {
      ...spec,
      bars: {
        ...spec.bars!,
        bars: [{
          ...spec.bars!.bars[0]!,
          barres: spec.bars!.bars[0]!.barres.map((b) => ({
            ...b,
            segments: b.segments.map((s) => ({ ...s, alpha: 70 })),
          })),
        }],
      },
    }
    const w70 = monterChoix(uniforme70)
    await attendreAcquisitions()
    await w70.find('[data-onglet="territoire"]').trigger('click')
    await w70.find('[data-territoire-cible="b1::0"]').trigger('click')
    await w70.find('[data-territoire-cible="b2::0"]').trigger('click')
    expect((w70.find('[data-alpha-saisie]').element as HTMLInputElement).value).toBe('70')
    expect(w70.find('[data-alpha-plage]').attributes('data-alpha-indetermine')).toBeUndefined()
    expect((w70.find('[data-alpha-plage]').element as HTMLInputElement).value).toBe('70')

    const wAbsent = monterChoix(spec)
    await attendreAcquisitions()
    await wAbsent.find('[data-onglet="territoire"]').trigger('click')
    await wAbsent.find('[data-territoire-cible="b1::0"]').trigger('click')
    await wAbsent.find('[data-territoire-cible="b2::0"]').trigger('click')
    expect((wAbsent.find('[data-alpha-saisie]').element as HTMLInputElement).value).toBe('100')
    expect(wAbsent.find('[data-alpha-plage]').attributes('data-alpha-indetermine')).toBeUndefined()
    expect((wAbsent.find('[data-alpha-plage]').element as HTMLInputElement).value).toBe('100')
  })

  it('Barres : un segment générateur choisi reçoit l’alpha stocké, propagé à tous ses membres au rendu', async () => {
    const spec = docBarres([
      groupe('g1', [barre('b1', [segment(CELL, GEN_EPCI_X, 'dans-groupe')])]),
    ])
    const w = monterChoix(spec)
    await attendreAcquisitions()
    await w.find('[data-onglet="territoire"]').trigger('click')
    await w.find('[data-territoire-cible="b1::0"]').trigger('click')
    await w.find('[data-alpha-plage]').setValue('45')
    await boutonTexte(w, 'Valider').trigger('click')
    const saved = w.emitted('save')!.at(-1)![0] as CahierFigureSpecResolu
    expect(saved.bars!.bars[0]!.barres[0]!.segments[0]!.alpha).toBe(45)
    const modele = composeFigure({
      spec: saved, reference, cohorts: [], discovery,
    })
    const membres = modele.bars!.bars.filter((b) => b.generatedBy === 'b1')
    expect(membres.length).toBeGreaterThan(0)
    expect(membres.every((b) => b.segments[0]!.alpha === 45)).toBe(true)
  })

  it('Courbe : le panneau Territoire(s) règle l’alpha d’une série puis collectivement', async () => {
    const spec = docCourbe([serie('s1', FIXED_REGION), serie('s2', CAHIER)])
    const w = monterChoix(spec)
    await attendreAcquisitions()
    await w.find('[data-onglet="territoire"]').trigger('click')
    await w.find('[data-territoire-cible="s1"]').trigger('click')
    expect((w.find('[data-alpha-plage]').element as HTMLInputElement).value).toBe('100')
    await w.find('[data-alpha-plage]').setValue('45')
    await w.find('[data-territoire-cible="s2"]').trigger('click')
    expect(w.find('[data-panneau-territoire]').text()).toContain('2 séries sélectionnées')
    await w.find('[data-alpha-plage]').setValue('70')
    await boutonTexte(w, 'Valider').trigger('click')
    const saved = w.emitted('save')!.at(-1)![0] as CahierFigureSpecResolu
    expect(saved.courbe!.series.map((s) => s.alpha)).toEqual([70, 70])
  })

  it('Alpha exact : la saisie numérique suit le curseur dans les deux sens et ne s’écrit qu’à la validation (change/Entrée), bornée 0–100 (#1489 ronde 2)', async () => {
    const spec = docCourbe([serie('s1', FIXED_REGION), serie('s2', CAHIER)])
    const w = monterChoix(spec)
    await attendreAcquisitions()
    await w.find('[data-onglet="territoire"]').trigger('click')
    await w.find('[data-territoire-cible="s1"]').trigger('click')
    await w.find('[data-territoire-cible="s2"]').trigger('click')
    const saisie = () => w.find('[data-alpha-saisie]')
    expect(saisie().exists()).toBe(true)
    expect((saisie().element as HTMLInputElement).value).toBe('100')
    // Le curseur met la saisie à jour.
    await w.find('[data-alpha-plage]').setValue('60')
    expect((saisie().element as HTMLInputElement).value).toBe('60')
    expect((w.find('[data-alpha-saisie]').element as HTMLInputElement).value).toBe('60')
    // Taper ne commet rien tant que la valeur n'est pas validée : on simule la
    // frappe (`input` seul — `setValue` de VTU émet aussi `change`).
    const taper = async (valeur: string) => {
      const champ = saisie()
      ;(champ.element as HTMLInputElement).value = valeur
      await champ.trigger('input')
    }
    await taper('37')
    expect((w.find('[data-alpha-plage]').element as HTMLInputElement).value).toBe('60')
    await saisie().trigger('change')
    await flushPromises()
    expect((saisie().element as HTMLInputElement).value).toBe('37')
    expect((w.find('[data-alpha-plage]').element as HTMLInputElement).value).toBe('37')
    // Entrée commet aussi, en une seule écriture collective.
    await taper('55')
    await saisie().trigger('keydown', { key: 'Enter' })
    await flushPromises()
    expect((saisie().element as HTMLInputElement).value).toBe('55')
    expect((w.find('[data-alpha-plage]').element as HTMLInputElement).value).toBe('55')
    // Bornes : au-delà de 100 = 100 (série pleine couleur, alpha absent), sous 0 = 0.
    await taper('150')
    await saisie().trigger('change')
    await flushPromises()
    expect((saisie().element as HTMLInputElement).value).toBe('100')
    await taper('-5')
    await saisie().trigger('change')
    await flushPromises()
    expect((saisie().element as HTMLInputElement).value).toBe('0')
    // Vide = aucune écriture, la saisie revient à la valeur stockée.
    await taper('')
    await saisie().trigger('change')
    await flushPromises()
    expect((saisie().element as HTMLInputElement).value).toBe('0')
    await boutonTexte(w, 'Valider').trigger('click')
    const saved = w.emitted('save')!.at(-1)![0] as CahierFigureSpecResolu
    expect(saved.courbe!.series.map((s) => s.alpha)).toEqual([0, 0])
  })

  it('Alpha exact : sélection mixte = saisie vide avec le libellé « Plusieurs valeurs », puis la saisie committe partout (#1489 ronde 2)', async () => {
    const spec = docBarres([
      groupe('g1', [
        barre('b1', [{ ...segment(CELL, FIXED_REGION), alpha: 45 }]),
        barre('b2', [segment(CELL2, FIXED_REGION)]),
      ]),
    ])
    const w = monterChoix(spec)
    await attendreAcquisitions()
    await w.find('[data-onglet="territoire"]').trigger('click')
    await w.find('[data-territoire-cible="b1::0"]').trigger('click')
    await w.find('[data-territoire-cible="b2::0"]').trigger('click')
    const saisie = w.find('[data-alpha-saisie]')
    expect((saisie.element as HTMLInputElement).value).toBe('')
    expect(saisie.attributes('placeholder')).toBe(FIGURE_TERRITOIRE_ALPHA_MIXTE_PLACEHOLDER)
    ;(saisie.element as HTMLInputElement).value = '37'
    await saisie.trigger('input')
    await saisie.trigger('change')
    await flushPromises()
    expect((w.find('[data-alpha-saisie]').element as HTMLInputElement).value).toBe('37')
    expect((w.find('[data-alpha-plage]').element as HTMLInputElement).value).toBe('37')
    await boutonTexte(w, 'Valider').trigger('click')
    const saved = w.emitted('save')!.at(-1)![0] as CahierFigureSpecResolu
    expect(saved.bars!.bars[0]!.barres[0]!.segments[0]!.alpha).toBe(37)
    expect(saved.bars!.bars[0]!.barres[1]!.segments[0]!.alpha).toBe(37)
  })

  it('Barres et Courbe : les toiles ne portent plus le toggle Demi-teinte (#1489)', async () => {
    const wBarres = monterChoix(docBarres([groupe('g1', [barre('b1', [segment(CELL, FIXED_REGION)])])]))
    await attendreAcquisitions()
    await wBarres.find('[data-onglet="type"]').trigger('click')
    await wBarres.find('[data-type-choix="barres"]').trigger('click')
    expect(wBarres.find('[data-demi-teinte]').exists()).toBe(false)

    const wCourbe = monterChoix(docCourbe([serie('s1', FIXED_REGION)]))
    await attendreAcquisitions()
    await wCourbe.find('[data-onglet="type"]').trigger('click')
    await wCourbe.find('[data-type-choix="barres"]').trigger('click')
    expect(wCourbe.find('[data-demi-teinte]').exists()).toBe(false)
  })

  it('changement de marque : un filtre de segment édité en portée segments survit à Barres → Nuage → Barres → Valider (le brouillon du segment n’est pas écrasé)', async () => {
    const spec = docBarres([
      groupe('g1', [
        barre('b1', [segment(CELL, FIXED_EPCI_X)]),
        barre('b2', [segment(CELL2, FIXED_REGION)]),
      ]),
    ])
    const w = monterChoix(spec)
    await attendreAcquisitions()
    await w.find('[data-onglet="territoire"]').trigger('click')
    await w.find('[data-territoire-cible="b1::0"]').trigger('click')
    const filtre = w.find('[data-filtre-territoire]')
    await filtre.find('[data-filtre-ajouter-condition]').trigger('click')
    await filtre.find('[data-filtre-choix-reference="littoral"]').trigger('click')
    await filtre.find('[data-filtre-categorie="C"]').trigger('click')
    expect((filtre.find('[data-filtre-expression]').element as HTMLInputElement).value).toBe('A')

    // Passage au Nuage puis retour aux Barres : le brouillon du segment ne doit pas être écrasé.
    await w.find('[data-onglet="type"]').trigger('click')
    await w.find('[data-type-choix="nuage"]').trigger('click')
    await w.vm.$nextTick()
    await w.find('[data-type-choix="barres"]').trigger('click')
    await w.vm.$nextTick()

    await boutonTexte(w, 'Valider').trigger('click')
    const saved = w.emitted('save')!.at(-1)![0] as CahierFigureSpec
    const filtreSegment = saved.bars!.bars[0]!.barres[0]!.segments[0]!.filtre
    expect(filtreSegment).toBe('A')
    expect(saved.filtre).toBeUndefined()
    expect(saved.bars!.bars[0]!.barres[1]!.segments[0]!.filtre).toBeUndefined()
  })
})

describe('Territoire(s) — lignes partagées Barres / Anneaux (#1581)', () => {
  it('Barres : une ligne par barre, territoire et alpha de toute la barre (mixte lu comme tel), détail repliable par segment', async () => {
    const base = docBarres([
      groupe('g1', [
        barre('b1', [segment(CELL, FIXED_REGION), { ...segment(CELL2, CAHIER), alpha: 45 }]),
        barre('b2', [segment(CELL, FIXED_REGION)]),
      ]),
    ])
    const w = monterChoix(base)
    await attendreAcquisitions()
    await w.find('[data-onglet="territoire"]').trigger('click')
    // Un en-tête de groupe partagé : le nom seul, aucune action de cible dans cet onglet (#1592).
    const entete = w.find('[data-groupe-territoire="g1"]')
    expect(entete.exists()).toBe(true)
    expect(entete.find('[data-groupe-nom]').text()).toBeTruthy()
    expect(entete.find('[data-ajouter-dans-groupe-territoire]').exists()).toBe(false)
    expect(entete.find('[data-ajouter-nouveau-groupe-territoire]').exists()).toBe(false)

    // Une ligne par barre, avec les contrôles de toute la barre.
    const ligne = w.find('[data-territoire-ligne="b1"]')
    expect(ligne.exists()).toBe(true)
    expect(w.find('[data-territoire-ligne="b2"]').exists()).toBe(true)
    // Territoires et alphas distincts : la ligne lit « plusieurs » / « Mixte », jamais une valeur inventée.
    expect(ligne.find('[data-territoire-ligne-menu="b1"]').text()).toBe('Plusieurs territoires')
    const alphaLigne = ligne.find('[data-alpha-ligne="b1"]')
    expect((alphaLigne.element as HTMLInputElement).value).toBe('')
    expect(alphaLigne.attributes('placeholder')).toBe('Mixte')

    // Le détail est replié par défaut (compact), puis s'ouvre.
    const bascule = ligne.find('[data-ligne-detail-toggle]')
    expect(bascule.attributes('aria-expanded')).toBe('false')
    const detail = ligne.find('[data-ligne-detail]')
    expect((detail.element as HTMLElement).style.display).toBe('none')
    await bascule.trigger('click')
    expect(bascule.attributes('aria-expanded')).toBe('true')
    expect((detail.element as HTMLElement).style.display).not.toBe('none')
    expect(detail.find('[data-territoire-cible="b1::0"]').exists()).toBe(true)
    expect(detail.find('[data-alpha-detail="b1::0"]').exists()).toBe(true)

    // L'alpha de la ligne s'applique à tous les segments de la barre, pas aux autres barres.
    await alphaLigne.setValue('60')
    await alphaLigne.trigger('change')
    // Le territoire de la ligne s'applique à tous les segments de la barre.
    await ligne.find('[data-territoire-ligne-menu="b1"]').trigger('click')
    await new DOMWrapper(document.body).find('[data-option-cahier]').trigger('click')
    await flushPromises()
    // Le détail reste par segment : modifier un segment ne touche pas l'autre.
    const detailApres = w.find('[data-territoire-ligne="b1"] [data-ligne-detail]')
    await detailApres.find('[data-alpha-detail="b1::0"]').setValue('30')
    await detailApres.find('[data-alpha-detail="b1::0"]').trigger('change')
    await boutonTexte(w, 'Valider').trigger('click')
    const saved = w.emitted('save')!.at(-1)![0] as CahierFigureSpecResolu
    const segmentsB1 = saved.bars!.bars[0]!.barres[0]!.segments
    expect(segmentsB1.map((seg) => seg.territory)).toEqual([CAHIER, CAHIER])
    expect(segmentsB1.map((seg) => seg.alpha)).toEqual([30, 60])
    const segmentsB2 = saved.bars!.bars[0]!.barres[1]!.segments
    expect(segmentsB2[0]!.territory).toEqual(FIXED_REGION)
    expect(segmentsB2[0]!.alpha).toBeUndefined()
  })

  it('Anneau : une ligne par anneau sous son groupe, territoire de ligne pour toutes ses parts, Cercle complet dans la ligne, en-tête sans cible', async () => {
    const spec = docAnneau([
      { id: 'r1', parts: [partAnneau(CELL, FIXED_REGION), partAnneau(CELL2, FIXED_REGION)], tourComplet: { kind: 'somme' } },
      { id: 'r2', parts: [partAnneau(CELL, CAHIER)], tourComplet: { kind: 'somme' } },
    ])
    const w = monterChoix(spec)
    await attendreAcquisitions()
    await w.find('[data-onglet="territoire"]').trigger('click')
    // En-tête de groupe : son nom automatique (premier anneau) seul, aucune
    // action de cible dans cet onglet (#1592, #1600).
    const entete = w.find('[data-groupe-territoire="g1"]')
    expect(entete.find('[data-groupe-nom]').text()).toBe('Bretagne')
    expect(entete.find('[data-ajouter-dans-groupe-territoire]').exists()).toBe(false)
    expect(entete.find('[data-ajouter-nouveau-groupe-territoire]').exists()).toBe(false)
    // Les actions de cible restent dans la toile, onglet Toile.
    // (Tiroirs basculeurs #1663 revue round 2 : le premier clic replie le tiroir
    // resté ouvert, le second le rouvre en activant la dimension.)
    await w.find('[data-onglet="toile"]').trigger('click')
    await w.find('[data-onglet="toile"]').trigger('click')
    const boutonGroupe = w.find('[data-ajouter-dans-groupe-anneau]')
    expect(boutonGroupe.exists()).toBe(true)
    await boutonGroupe.trigger('click')
    await nextTick()
    expect(w.find('[data-ajouter-dans-groupe-anneau]').attributes('aria-pressed')).toBe('true')
    expect(w.find('[data-note-cible]').text()).toContain('Bretagne')
    await w.find('[data-onglet="territoire"]').trigger('click')
    await w.find('[data-onglet="territoire"]').trigger('click')
    expect(w.find('[data-groupe-territoire="g1"] [data-ajouter-dans-groupe-territoire]').exists()).toBe(false)

    // Une ligne par anneau : territoires communs lus, alpha commun lu.
    const ligneR1 = w.find('[data-territoire-ligne="r1"]')
    const ligneR2 = w.find('[data-territoire-ligne="r2"]')
    expect(ligneR1.exists()).toBe(true)
    expect(ligneR2.exists()).toBe(true)
    expect(ligneR1.find('[data-territoire-ligne-menu="r1"]').text()).toBe('Bretagne')
    expect(ligneR2.find('[data-territoire-ligne-menu="r2"]').text()).toBe('Territoire du Cahier')
    // Le détail par part est repliable ; il expose les cibles de sélection existantes.
    const bascule = ligneR1.find('[data-ligne-detail-toggle]')
    expect(bascule.attributes('aria-expanded')).toBe('false')
    await bascule.trigger('click')
    expect(ligneR1.find('[data-ligne-detail] [data-territoire-cible="r1::0"]').exists()).toBe(true)

    // Le territoire de la ligne r1 s'applique à toutes ses parts, pas à r2.
    await ligneR1.find('[data-territoire-ligne-menu="r1"]').trigger('click')
    await new DOMWrapper(document.body).find('[data-option-cahier]').trigger('click')
    await flushPromises()
    expect(w.find('[data-territoire-cible="r1::0"] [data-binding]').text()).toBe('Territoire du Cahier')
    expect(w.find('[data-territoire-cible="r1::1"] [data-binding]').text()).toBe('Territoire du Cahier')
    expect(w.find('[data-territoire-cible="r2::0"] [data-binding]').text()).toBe('Territoire du Cahier')

    // Les options de la marque (Cercle complet) vivent dans la même ligne : le total d'un indicateur s'écrit sur r1 seul.
    expect(ligneR1.find('[data-tour-anneau="somme"]').exists()).toBe(true)
    await ligneR1.find('[data-tour-anneau="cellule"]').trigger('click')
    await flushPromises()
    const ligneApres = w.find('[data-territoire-ligne="r1"]')
    expect(ligneApres.find('[data-tour-indicateur]').exists()).toBe(true)
    await ligneApres.find('[data-tour-indicateur]').setValue('part_b')
    await flushPromises()
    await boutonTexte(w, 'Valider').trigger('click')
    const saved = w.emitted('save')!.at(-1)![0] as CahierFigureSpecResolu
    const [r1, r2] = saved.anneau!.groupes[0]!.rings
    expect(r1!.parts.map((p) => p.territory)).toEqual([CAHIER, CAHIER])
    expect(r1!.tourComplet.kind).toBe('cellule')
    expect(r2!.tourComplet).toEqual({ kind: 'somme' })
  })

  it('Anneau : groupe plein (3 anneaux) — l’onglet Territoire(s) montre ses anneaux sans action de cible, la toile garde les siennes', async () => {
    const spec = docAnneau([
      { id: 'r1', parts: [partAnneau(CELL, CAHIER)], tourComplet: { kind: 'somme' } },
      { id: 'r2', parts: [partAnneau(CELL2, CAHIER)], tourComplet: { kind: 'somme' } },
      { id: 'r3', parts: [partAnneau(CELL, CAHIER)], tourComplet: { kind: 'somme' } },
    ])
    const w = monterChoix(spec)
    await attendreAcquisitions()
    await w.find('[data-onglet="territoire"]').trigger('click')
    const entete = w.find('[data-groupe-territoire="g1"]')
    expect(entete.find('[data-groupe-nom]').text()).toBeTruthy()
    expect(entete.find('[data-ajouter-dans-groupe-territoire]').exists()).toBe(false)
    expect(entete.find('[data-ajouter-nouveau-groupe-territoire]').exists()).toBe(false)
    expect(entete.find('[data-groupe-plein]').exists()).toBe(false)
    // Le groupe plein affiche simplement ses trois anneaux.
    expect(w.findAll('[data-territoire-ligne]')).toHaveLength(3)
    // La toile garde ses actions de cible inchangées.
    await w.find('[data-onglet="toile"]').trigger('click')
    await w.find('[data-onglet="toile"]').trigger('click')
    expect(w.find('[data-ajouter-dans-groupe-anneau]').exists()).toBe(false)
    expect(w.find('[data-ajouter-nouveau-groupe]').attributes('aria-pressed')).toBe('true')
    expect(w.find('[data-groupe-plein]').text()).toContain('trois anneaux')
    await w.find('[data-empiler-anneau]').trigger('click')
    await nextTick()
    expect(w.find('[data-ajouter-nouveau-groupe]').attributes('aria-pressed')).toBe('false')
    expect(w.find('[data-note-cible]').text()).not.toContain('nouveau groupe')
    await w.find('[data-onglet="territoire"]').trigger('click')
    await w.find('[data-onglet="territoire"]').trigger('click')
    expect(w.find('[data-groupe-territoire="g1"] [data-ajouter-nouveau-groupe-territoire]').exists()).toBe(false)
    expect(w.find('[data-groupe-territoire="g1"] [data-groupe-plein]').exists()).toBe(false)
    // Retour à la toile : la cible « nouveau groupe » se choisit là-bas.
    await w.find('[data-onglet="toile"]').trigger('click')
    await w.find('[data-onglet="toile"]').trigger('click')
    expect(w.find('[data-ajouter-nouveau-groupe]').attributes('aria-pressed')).toBe('false')
    await w.find('[data-ajouter-nouveau-groupe]').trigger('click')
    await nextTick()
    expect(w.find('[data-ajouter-nouveau-groupe]').attributes('aria-pressed')).toBe('true')
    expect(w.find('[data-note-cible]').text()).toContain('nouveau groupe')
  })

  it('Anneau : « Utiliser l’indicateur choisi » suit la sélection réelle du catalogue (PanneauAnneau → OngletTerritoire)', async () => {
    const spec = docAnneau([{ id: 'r1', parts: [partAnneau(CELL, CAHIER)], tourComplet: { kind: 'somme' } }])
    const w = monterChoix(spec)
    await attendreAcquisitions()
    await w.find('[data-onglet="territoire"]').trigger('click')
    let ligne = w.find('[data-territoire-ligne="r1"]')
    await ligne.find('[data-tour-anneau="cellule"]').trigger('click')
    await flushPromises()
    ligne = w.find('[data-territoire-ligne="r1"]')
    // Aucun indicateur choisi dans le catalogue : le bouton est désactivé et la note le dit.
    const utiliser = ligne.find('[data-utiliser-indicateur-choisi]')
    expect(utiliser.attributes('disabled')).toBeDefined()
    expect(ligne.text()).toContain('Aucun indicateur sélectionné')

    // Choisir un autre indicateur dans le catalogue, puis revenir à l'onglet Territoire(s).
    await w.find('[data-onglet="toile"]').trigger('click')
    await w.find('[data-onglet="toile"]').trigger('click')
    await w.find('[data-ligne-cle="ind2"]').trigger('click')
    await flushPromises()
    await w.find('[data-onglet="territoire"]').trigger('click')
    await w.find('[data-onglet="territoire"]').trigger('click')
    ligne = w.find('[data-territoire-ligne="r1"]')
    const utiliserActif = ligne.find('[data-utiliser-indicateur-choisi]')
    expect(utiliserActif.attributes('disabled')).toBeUndefined()
    await utiliserActif.trigger('click')
    await flushPromises()
    await boutonTexte(w, 'Valider').trigger('click')
    const saved = w.emitted('save')!.at(-1)![0] as CahierFigureSpecResolu
    expect(saved.anneau!.groupes[0]!.rings[0]!.tourComplet).toEqual({
      kind: 'cellule', cell: CELL2, territory: { kind: 'cahier' },
    })
  })

  it('le Préréglage Anneau est nommé au pluriel : « Anneaux » (chooser, titres, libellés)', async () => {
    expect(FIGURE_PREREGLAGES.find((p) => p.mark === 'arc')!.label).toBe('Anneaux')
    const spec = docAnneau([{ id: 'r1', parts: [partAnneau(CELL, CAHIER)], tourComplet: { kind: 'somme' } }])
    const w = monterChoix(spec)
    await attendreAcquisitions()
    await w.find('[data-onglet="type"]').trigger('click')
    expect(w.findAll('button').some((b) => b.text() === 'Anneaux')).toBe(true)
    const ongletToile = w.find('[data-onglet="toile"]')
    // #1663 : la section de la toile s'appelle « Données » (son résumé compte les anneaux).
    expect(ongletToile.text()).toContain('Données')
    expect(ongletToile.text()).toContain('anneau')
  })

  it('les deux marques partagent le même composant de ligne et le même en-tête de groupe (aucune copie par marque)', () => {
    const lignes = readFileSync(resolve(process.cwd(), 'src/cahier/figure/territoire/LigneTerritoire.vue'), 'utf8')
    const onglet = readFileSync(resolve(process.cwd(), 'src/cahier/figure/territoire/OngletTerritoire.vue'), 'utf8')
    // L'onglet ne réimplémente ni le menu de territoire ni le champ alpha par marque : il passe par la ligne partagée.
    expect(onglet).toContain('LigneTerritoire')
    expect(onglet).toContain('EnteteGroupeTerritoire')
    // Un seul gabarit de lignes pour Barres et Anneaux, un seul adaptateur de mode (pas de jumeaux if mode).
    expect(onglet.match(/<LigneTerritoire/g)).toHaveLength(1)
    expect(onglet).toContain('adaptateur')
    expect(lignes).toContain('MenuTerritoireBouton')
    expect(lignes).toContain('ChampAlpha')
    // Les canvas partagent aussi leurs primitives (menu, alpha, ligne de part/segment, note de cible).
    for (const canvas of ['barres/BarresCanvas.vue', 'anneau/AnneauCanvas.vue']) {
      const source = readFileSync(resolve(process.cwd(), 'src/cahier/figure', canvas), 'utf8')
      expect(source).toContain('LigneSegmentToile')
      expect(source).toContain('GroupeControles')
      expect(source).toContain('NoteCibleToile')
      expect(source).not.toContain("from '@/cahier/MenuTerritoire.vue'")
    }
    // Un seul stylesheet partagé porte les boutons/champs/panneaux, et le CSS
    // voyage avec chaque primitive (montage hors dialogue compris), pas seulement avec l'hôte.
    const css = readFileSync(resolve(process.cwd(), 'src/cahier/figure/toile/toile.css'), 'utf8')
    expect(css).toContain('.toile-bouton')
    expect(css).toContain('.toile-champ')
    for (const composant of [
      'toile/BoutonToile.vue', 'toile/GroupeControles.vue', 'toile/MenuTerritoireBouton.vue',
      'toile/ChampAlpha.vue', 'toile/LigneSegmentToile.vue', 'toile/NoteCibleToile.vue',
      'territoire/EnteteGroupeTerritoire.vue', 'territoire/LigneTerritoire.vue', 'territoire/OngletTerritoire.vue',
      'barres/BarresCanvas.vue', 'anneau/AnneauCanvas.vue', 'anneau/ControlesCercleComplet.vue',
    ]) {
      const source = readFileSync(resolve(process.cwd(), 'src/cahier/figure', composant), 'utf8')
      expect(source).toContain('toile.css')
      if (composant.startsWith('toile/')) expect(source).not.toContain('<style')
    }
    const hote = readFileSync(resolve(process.cwd(), 'src/cahier/figure/DataChooser.vue'), 'utf8')
    expect(hote).not.toContain("import './toile/toile.css'")
    // L'en-tête de groupe Territoire(s) ne porte plus d'action de cible (#1592).
    const entete = readFileSync(resolve(process.cwd(), 'src/cahier/figure/territoire/EnteteGroupeTerritoire.vue'), 'utf8')
    expect(entete).not.toContain('data-ajouter-dans-groupe-territoire')
    expect(entete).not.toContain('data-ajouter-nouveau-groupe-territoire')
    expect(onglet).not.toContain('cibleGroupe')
    expect(onglet).not.toContain('cibleNouvelle')
    expect(hote).not.toContain('cibleGroupe')
    expect(hote).not.toContain('cibleNouvelle')
  })

  it('les composants Territoire montés seuls portent les classes partagées (le CSS voyage avec eux)', () => {
    const entete = mount(EnteteGroupeTerritoire, { props: { nom: 'Groupe', groupeId: 'g1' } })
    expect(entete.find('.toile-entete').exists()).toBe(true)
    expect(entete.find('[data-groupe-nom]').text()).toBe('Groupe')
    expect(entete.find('button').exists()).toBe(false)
    entete.unmount()
    const ligne = mount(LigneTerritoire, {
      props: {
        titre: 'Barre', items: [], bindingCommun: CAHIER, alphaCommun: 100,
        selection: [], reference, cahier: CAHIER_REGION,
      },
    })
    expect(ligne.find('.toile-entete').exists()).toBe(true)
    expect(ligne.find('.toile-bouton').exists()).toBe(true)
    expect(ligne.find('.toile-champ').exists()).toBe(true)
    ligne.unmount()
  })
})

