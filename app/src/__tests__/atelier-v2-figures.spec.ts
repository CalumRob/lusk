import type { ListeConditionsCahier } from '@/cahier/conditions/listeCahier'
import { resoudreSpecFigure } from '@/cahier/conditions/listeCahier'
/**
 * Figures de bout en bout sur la couche v2 (#1504) : une Figure par nature
 * de ressource — composable, valeur avec Combinaison, AEDAR par typequ,
 * plusieurs axes — de la lecture jusqu'au modèle composé.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'

import { acquireFigureCohorts } from '@/cahier/figure/read'
import { composeFigure } from '@/cahier/figure/grammar'
import { displayedByDefault } from '@/cahier/figure/types'
import type { CahierFigureSpec } from '@/cahier/figure/types'
import { decouverteDepuisCatalogue, territoiresDepuisReference } from '@/atelier/decouverteV2'
import { catalogue, reference } from '@/donnees'
import type { Territoire } from '@/payload/types'
import { creerApiV2Fixture, type RessourceV2Fixture } from './helpers/v2ApiFixture'

const REFERENCE: Territoire[] = [
  { territoire: '22001', type: 'commune', nom: 'Commune A', departement: '22', epci: '200000001', classe_densite_code: '7', littoral_code: 'NC' },
  { territoire: '22002', type: 'commune', nom: 'Commune B', departement: '22', epci: '200000001', classe_densite_code: '1', littoral_code: 'C' },
  { territoire: '29001', type: 'commune', nom: 'Commune C', departement: '29', epci: '200000002', classe_densite_code: '7', littoral_code: 'NC' },
  { territoire: '200000001', type: 'epci', nom: 'EPCI X', departement: '22', epci: null },
  { territoire: '200000002', type: 'epci', nom: 'EPCI Y', departement: '29', epci: null },
  { territoire: '22', type: 'departement', nom: 'Département 22', departement: '22', epci: null },
  { territoire: '29', type: 'departement', nom: 'Département 29', departement: '29', epci: null },
  { territoire: '53', type: 'region', nom: 'Bretagne', departement: null, epci: null },
]

const RESSOURCES: RessourceV2Fixture[] = [
  {
    id: 'densite',
    unit: 'hab/km²',
    composable: true,
    parNiveau: {
      commune: [['22001', 100], ['22002', 200], ['29001', 300]],
      region: [['53', 180]],
    },
  },
  {
    id: 'part_passoires',
    unit: '%',
    composable: true,
    parNiveau: {
      commune: [['22001', 0.3], ['22002', 0.5], ['29001', 0.2]],
      region: [['53', 0.4]],
    },
  },
  {
    id: 'conso_enaf_annuel',
    unit: 'ha',
    composable: false,
    combinaison: 'somme',
    axes: { annee: ['2023'] },
    parNiveau: {
      commune: [['22001', 120], ['22002', 80], ['29001', 50]],
      region: [['53', 999]],
    },
  },
  {
    id: 'aedar_distribution',
    unit: 'équipements',
    refuseEntier: true,
    composable: false,
    combinaison: { min: 'minimum', decile5: 'moyenne_des_valeurs' },
    axes: {
      typequ: ['D265', 'A129'],
      horizon: ['15'],
      mode: ['bike_lts2'],
      statistique: ['min', 'decile5'],
    },
    parNiveau: {
      commune: [
        ['22001', 12],
        ['22002', 10],
        ['29001', 14],
      ],
    },
    sources: [{
      source_id: 'aedar_bretagne', vintage_id: '2026-v1', observation_date: null,
      publication_date: '2026-09-30', license: 'ODbL',
      attribution: 'Lusk, d’après la BPE (INSEE), © les contributeurs d’OpenStreetMap',
      url: 'https://example.test/aedar',
    }],
  },
  {
    id: 'structure_age',
    unit: '%',
    composable: true,
    axes: {
      tranche: ['65_79', 'lt15'],
      sexe: ['F', 'M'],
    },
    valeurs: (membre, coordonnees) => {
      if (membre.type !== 'commune') return null
      if (coordonnees['tranche'] !== '65_79' || coordonnees['sexe'] !== 'F') return 0.01
      if (membre.id === '22001') return 0.12
      if (membre.id === '22002') return 0.05
      return 0.07
    },
  },
]

function figureNuage(x: CahierFigureSpec['encodings']['x'], y: CahierFigureSpec['encodings']['y']): CahierFigureSpec {
  return {
    prereglage: 'nuage', mark: 'point', rows: { kind: 'level', level: 'commune' },
    encodings: { x, y },
    display: displayedByDefault(), texts: {},
  }
}

const LISTE_FILTREE: ListeConditionsCahier = {
  entrees: { A: { condition: { kind: 'attribut', attribut: 'classe-densite', niveauMesure: 'commune', valeurs: ['7'] } } },
  allouees: 1,
}

function figureBarresFiltree(cell: CahierFigureSpec['encodings']['x']): CahierFigureSpec {
  return {
    prereglage: 'barres', mark: 'bar', rows: { kind: 'level', level: 'region' },
    encodings: {}, display: displayedByDefault(), texts: {},
    filtre: 'A',
    bars: {
      bars: [{
        barres: [{
          segments: [{
            cell: cell!,
            territory: { kind: 'fixed', type: 'region', id: '53' },
          }],
        }],
      }],
      orientation: 'colonnes', sort: 'manuel', percentScale: false,
      nameSource: 'cellule',
    },
  }
}

async function composerFigure(
  spec: CahierFigureSpec,
  options: { fetch?: ReturnType<typeof vi.fn> } = {},
) {
  const fetchMock = options.fetch ?? creerApiV2Fixture({ reference: REFERENCE, ressources: RESSOURCES })
  vi.stubGlobal('fetch', fetchMock)
  const cat = await catalogue()
  const discovery = decouverteDepuisCatalogue(cat)
  const referenceV2 = await reference()
  const territoires = territoiresDepuisReference(referenceV2)
  const cohorts = await acquireFigureCohorts([resoudreSpecFigure(spec, LISTE_FILTREE)], {}, spec.rows.level, discovery)
  const cahierTerritory = territoires.find((t) => t.territoire === '53') ?? null
  const modele = composeFigure({
    spec: resoudreSpecFigure(spec, LISTE_FILTREE), reference: territoires, cohorts, discovery, cahierTerritory,
  })
  return { modele, cohorts, discovery, fetchMock, territoires }
}

afterEach(() => { vi.unstubAllGlobals() })

describe('Atelier v2 - Figures de bout en bout par nature de ressource', () => {
  it('ressource composable : les ratios publiés passent par la loi, jamais par l’UI', async () => {
    const spec = figureNuage(
      { resource: 'part_passoires', coordinates: {} },
      { resource: 'densite', coordinates: {} },
    )
    const { modele, cohorts } = await composerFigure(spec)
    expect(cohorts.every((cohort) => cohort.availability.status === 'available')).toBe(true)
    expect(modele.points?.map((point) => ({ x: point.x, y: point.y }))).toEqual([
      { x: 30, y: 100 },
      { x: 50, y: 200 },
      { x: 20, y: 300 },
    ])
  })

  it('ressource valeur avec Combinaison : somme des communes filtrées sur un territoire agrégé', async () => {
    const spec = figureBarresFiltree({ resource: 'conso_enaf_annuel', coordinates: { annee: '2023' } })
    const { modele, cohorts } = await composerFigure(spec)
    expect(cohorts[0]!.combinaison).toBe('somme')
    // Communes rurales (densité 7) : 22001 (120 ha) + 29001 (50 ha) = 170, jamais la valeur publiée 999.
    const segment = modele.bars!.bars[0]!.segments[0]!
    expect(segment.value).toBe(170)
    expect(segment.value).not.toBe(999)
  })

  it('ressource AEDAR : un seul typequ demandé, valeur lue avec la Combinaison de sa statistique', async () => {
    const spec = figureNuage(
      { resource: 'aedar_distribution', coordinates: { typequ: 'D265', horizon: '15', mode: 'bike_lts2', statistique: 'decile5' } },
      { resource: 'densite', coordinates: {} },
    )
    const { modele, cohorts, fetchMock, discovery } = await composerFigure(spec)
    const urls = fetchMock.mock.calls.map(([url]) => String(url))
    const aedar = urls.filter((url) => url.includes('/api/v2/values/aedar_distribution'))
    const version = `version=${'aa'.repeat(32)}`
    expect(aedar).toEqual([
      `/api/v2/values/aedar_distribution?${version}`,
      `/api/v2/values/aedar_distribution?typequ=D265&${version}`,
    ])
    expect(cohorts.find((cohort) => cohort.cell.resource === 'aedar_distribution')!.combinaison)
      .toBe('moyenne_des_valeurs')
    expect(modele.points?.map((point) => point.x)).toEqual([12, 10, 14])
    const titre = modele.axes.x!.defaultTitle
    expect(titre).toContain('Distribution des équipements accessibles')
    expect(titre).toContain('Décile 5')
    expect(titre).not.toContain('decile5')
    expect(discovery.find((ressource) => ressource.resource_id === 'aedar_distribution')!.label)
      .toBe('Distribution des équipements accessibles')
  })

  it('document enregistré v1 : une Cellule AEDAR agrégée et une Cellule à anciens axes restent indisponibles, sans nombre', async () => {
    const spec = figureNuage(
      { resource: 'aedar_territorial_aggregate', coordinates: { typequ: 'D265', statistic: 'count' } },
      { resource: 'structure_age', coordinates: { detail: '65-79', sex: 'F' } },
    )
    const { modele, cohorts } = await composerFigure(spec)
    expect(cohorts).toHaveLength(2)
    const aedar = cohorts.find((cohort) => cohort.cell.resource === 'aedar_territorial_aggregate')!
    expect(aedar.availability).toEqual({
      status: 'publication_unavailable', reason: 'publication_absent', family: 'v2',
    })
    expect(aedar.values).toEqual([])
    const age = cohorts.find((cohort) => cohort.cell.resource === 'structure_age')!
    expect(age.availability).toEqual({ status: 'unsupported_shape', shape: 'ligne_absente' })
    expect(age.values).toEqual([])
    expect(modele.points).toEqual([])
    expect(modele.points.some((point) => Number.isFinite(point.x) || Number.isFinite(point.y))).toBe(false)
  })

  it('ressource multi-axes : tranche et sexe lus ensemble, libellés de la table v2', async () => {
    const spec = figureNuage(
      { resource: 'structure_age', coordinates: { tranche: '65_79', sexe: 'F' } },
      { resource: 'densite', coordinates: {} },
    )
    const { modele } = await composerFigure(spec)
    const x = modele.points?.map((point) => point.x ?? null) ?? []
    expect(x).toHaveLength(3)
    expect(x[0]).toBeCloseTo(12)
    expect(x[1]).toBeCloseTo(5)
    expect(x[2]).toBeCloseTo(7)
    const titre = modele.axes.x!.defaultTitle
    expect(titre).toContain('Structure par âge')
    expect(titre).toContain('65 à 79 ans')
    expect(titre).toContain('Femmes')
    expect(titre).not.toContain('tranche')
    expect(titre).not.toContain('sexe')
    expect(titre).not.toContain('65_79')
  })
})
