/**
 * #1505 — la page 1 AEDAR du Cahier Mobilité sur la couche v2 et la loi.
 *
 * Les synthèses `aedar_diversite` / `aedar_volume` sont lues en entier (figures
 * qui comparent), `aedar_part` est lue PAR TERRITOIRE (`cibles`, une requête
 * pour la gaufre focal seul), et le Bac à sable lit son TYPEQU par cibles quand
 * il ne compare pas, en entier sur l'axe `typequ` quand le groupe est actif.
 * Les valeurs de groupe et les rangs sont recalculés par la loi à partir des
 * cellules publiées ; aucun client v1 n'est appelé.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'

import { acquerirAedarV2, appliquerSectionsAedarV2, chargerDetailExplorateurV2 } from '@/fiche/mobilite/aedarMobiliteV2'
import { resoudreMobiliteV2 as resoudreSelectionV2 } from '@/fiche/mobilite/donneesMobiliteV2'
import { resolveMobiliteThemeContent } from '@/fiche/content/themeContent'
import { aedarWaffleReading } from '@/fiche/prototype/aedarFigureReadings'
import { libelleCleV2 } from '@/contenu/libellesV2'
import { catalogue as lireCatalogue, reference as lireReference } from '@/donnees'
import type { TerritoryFacts, TerritoryIdentity } from '@/fiche/content/territoryFacts'
import type { Territoire } from '@/payload/types'
import { ressourcesAedarFixture } from './helpers/aedarV2Fixture'
import {
  creerApiV2Fixture,
  type FakeFetchV2,
  type ValeurCelluleV2,
} from './helpers/v2ApiFixture'

const TERRITOIRES: Territoire[] = [
  { territoire: '22001', type: 'commune', nom: 'Commune A', departement: '22', epci: '200000001', classe_densite_code: '3' },
  { territoire: '22002', type: 'commune', nom: 'Commune B', departement: '22', epci: '200000001', classe_densite_code: '3' },
  { territoire: '22003', type: 'commune', nom: 'Commune C', departement: '22', epci: '200000001', classe_densite_code: '2' },
  { territoire: '200000001', type: 'epci', nom: 'EPCI X', departement: '22', epci: null },
  { territoire: '22', type: 'departement', nom: 'Département 22', departement: '22', epci: null },
  { territoire: '53', type: 'region', nom: 'Bretagne', departement: null, epci: null },
]

const pct = (value: number): ValeurCelluleV2 => ({ numerateur: value, denominateur: 100, statut: 'measured' })
const par1000 = (value: number): ValeurCelluleV2 => ({ numerateur: value, denominateur: 1000, statut: 'measured' })

function ressources(): ReturnType<typeof ressourcesAedarFixture> {
  return [
    ...ressourcesAedarFixture(),
    {
      id: 'voitures_menage', unit: '%', composable: true,
      axes: { voitures: ['sans_voiture', 'une_voiture', 'deux_plus'] },
      valeurs: () => pct(30),
    },
    {
      id: 'surface_reseaux_routiers', unit: '%', composable: true,
      valeurs: () => pct(10),
    },
    {
      id: 'reseaux_par_habitant', unit: 'km / 1 000 hab.', composable: true,
      axes: { mode: ['t', 'b', 'c'] },
      valeurs: () => par1000(10),
    },
    {
      id: 'reseaux', unit: 'km', composable: false, axes: { mode: ['t', 'b', 'c'] }, combinaison: 'somme',
      valeurs: () => 10,
    },
    {
      id: 'offre_cyclable_par_habitant', unit: 'km / 1 000 hab', composable: true,
      axes: { mesure: ['protege', 'partage'] },
      valeurs: () => par1000(2),
    },
    {
      id: 'offre_cyclable', unit: 'km', composable: false,
      axes: { mesure: ['protege', 'partage', 'total'] }, combinaison: 'somme',
      valeurs: () => 2,
    },
    { id: 'places_stationnement_velo_1000', unit: 'places / 1 000 hab', composable: true, valeurs: () => par1000(5) },
    { id: 'places_stationnement_voiture_1000', unit: 'places / 1 000 hab', composable: true, valeurs: () => par1000(25) },
    { id: 'stationnement_velo_par_voiture', unit: 'places vélo / place voiture', composable: true, valeurs: () => ({ numerateur: 1, denominateur: 5, statut: 'measured' }) },
    { id: 'bornes_recharge', unit: 'bornes', composable: false, combinaison: 'somme', valeurs: () => 4 },
    { id: 'bornes_recharge_1000', unit: 'bornes / 1 000 hab', composable: true, valeurs: () => par1000(0.3) },
    { id: 'stations_service', unit: 'stations', composable: false, combinaison: 'somme', valeurs: () => 2 },
    { id: 'stations_service_1000', unit: 'stations / 1 000 hab', composable: true, valeurs: () => par1000(0.1) },
    { id: 'bornes_ev_par_station_service', unit: 'bornes / station', composable: true, valeurs: () => ({ numerateur: 2, denominateur: 1, statut: 'measured' }) },
    { id: 'offre_tc', unit: '%', composable: true, valeurs: () => pct(55) },
    {
      id: 'raccordement_courbe', unit: '%', composable: false,
      axes: { duree: ['t0000', 't0090', 't0360'] }, combinaison: 'moyenne_des_valeurs',
      valeurs: () => 0.2,
    },
  ]
}

function installer(): FakeFetchV2 {
  const fetchMock = creerApiV2Fixture({ reference: TERRITOIRES, ressources: ressources() })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

function territoireDe(cible: Territoire): TerritoryIdentity {
  const territoire = TERRITOIRES.find((candidat) => candidat.territoire === cible.territoire)
  const epci = territoire?.epci ? TERRITOIRES.find((candidat) => candidat.territoire === territoire.epci) : null
  return {
    code: cible.territoire,
    type: cible.type,
    name: cible.nom,
    department: cible.departement,
    epci: territoire?.epci ?? null,
    ...(epci ? { epciName: epci.nom } : {}),
    densityClassCode: territoire?.classe_densite_code ?? null,
  }
}

async function acquerir(type: string, id: string, demandeComparaison?: unknown) {
  const [referenceV2, catalogueV2] = await Promise.all([lireReference(), lireCatalogue()])
  const resolution = resoudreSelectionV2(referenceV2, type, id, demandeComparaison)
  if (!resolution.cible) throw new Error('Cible absente')
  const cible = referenceV2.parCle.get(`${resolution.cible.type}:${resolution.cible.territoire}`)!
  const focalPos = referenceV2.positionParCle.get(`${resolution.cible.type}:${resolution.cible.territoire}`)!
  const territory = territoireDe(resolution.cible)
  const aedar = await acquerirAedarV2({
    reference: referenceV2,
    catalogue: catalogueV2,
    cible,
    focalPos,
    comparaison: resolution.comparaison,
    territory,
  })
  if (!aedar) throw new Error('Données AEDAR absentes')
  return { aedar, territory, résolution: resolution.resolution }
}

function urlsDe(fetchMock: FakeFetchV2): string[] {
  return fetchMock.mock.calls.map((call) => String(call[0]))
}

const HASH_V2 = 'aa'.repeat(32)
const avecVersion = (chemin: string) =>
  `${chemin}${chemin.includes('?') ? '&' : '?'}version=${HASH_V2}`

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('page 1 AEDAR — couche v2, loi et lecture par cibles (#1505)', () => {
  it('lit les synthèses en entier et aedar_part par cibles, puis calcule références et rangs par la loi', async () => {
    const fetchMock = installer()
    const { aedar, territory } = await acquerir('commune', '22001')
    const urls = urlsDe(fetchMock)

    // Synthèses entières, part par cibles (une requête, le seul territoire
    // focal, filtrée sur l'horizon choisi).
    expect(urls).toContain(avecVersion('/api/v2/values/aedar_diversite'))
    expect(urls).toContain(avecVersion('/api/v2/values/aedar_volume'))
    expect(urls.filter((url) => url.startsWith('/api/v2/values/aedar_part'))).toEqual([
      avecVersion('/api/v2/values/aedar_part?cibles=commune%3A22001&horizon=15'),
    ])
    // Le Bac à sable compare (groupe EPCI par défaut) : lecture entière refusée
    // en 413 puis filtrée sur l'axe le plus discriminant du descripteur de
    // fixture (mode / statistique), jamais une lecture par cibles.
    expect(urls).toContain(avecVersion('/api/v2/values/aedar_moyenne'))
    expect(urls.some((url) => url.startsWith('/api/v2/values/aedar_moyenne?mode='))).toBe(true)
    expect(urls).toContain(avecVersion('/api/v2/values/aedar_distribution'))
    expect(urls.some((url) => url.startsWith('/api/v2/values/aedar_distribution?statistique='))).toBe(true)
    expect(urls.some((url) => url.includes('aedar_moyenne?cibles='))).toBe(false)
    expect(urls.some((url) => url.includes('aedar_distribution?cibles='))).toBe(false)
    expect(urls.every((url) => url.startsWith('/api/v2/') || url.startsWith('/api/'))).toBe(true)
    expect(urls.some((url) => url.includes('/api/resources') || url.includes('/api/theme'))).toBe(false)

    // Groupe EPCI X = les trois communes de l'EPCI : le raccourci du niveau
    // officiel lit la cellule publiée de l'EPCI (facteur 0,7).
    const sections = appliquerSectionsAedarV2(
      resolveMobiliteThemeContent({
        territory,
        theme: 'mobilite',
        mobility: {
          indicators: [], namedTrajectoryReferences: [],
          selectedTrajectoryComparison: null, trajectoryContract: null, comparisonStatistic: 'moyenne_poolee',
        },
      } satisfies TerritoryFacts),
      aedar,
      { status: 'ready', legend: null },
    )
    const overview = sections.units[0]!.sections.find((section) => section.key === 'aedar-car-overview')!
    if (overview.evidence?.kind !== 'aedar-car-overview') throw new Error('Aperçu attendu')
    const diversity = overview.evidence.scalars.find((scalar) => scalar.key === 'meanDiversity')!
    // Diversité 15 min voiture de 22001 : (50 + 2 × 10 + 5) × 1 = 75 ; EPCI : 75 × 0,7 = 52,5.
    expect(diversity.value).toBeCloseTo(75, 9)
    expect(diversity.reference).toMatchObject({ kind: 'selection-mean', value: 52.5 })
    expect(diversity.rank).toBe(1)
    expect(diversity.rankSize).toBe(3)
    expect(diversity.rankDirection).toBe('high')

    const access = sections.units[0]!.sections.find((section) => section.key === 'aedar-access')!
    if (access.evidence?.kind !== 'aedar-access') throw new Error('Rampes attendues')
    expect(access.evidence.ramps[0]!.territory.car[2]).toBeCloseTo(75, 9)
    expect(access.evidence.ramps[0]!.reference!.car[2]).toBeCloseTo(52.5, 9)
    expect(access.evidence.ramps[0]!.referenceRanks!.car[2]).toMatchObject({ position: 1, size: 3 })
    expect(aedar.comparison?.label).toBe('Moyenne poolée des communes de EPCI X')
    expect(aedar.comparison?.cells[0]?.statistic).toBe('moyenne_poolee')
    expect(access.evidence.sources[0]).toMatchObject({
      label: 'Lusk, d’après la BPE (INSEE), © les contributeurs d’OpenStreetMap',
      version: '2026-v1',
      url: 'https://www.data.gouv.fr/datasets/acces-aux-equipements-depuis-les-adresses-residentielles-bretagne',
      licence: 'odbl',
      sourceId: 'aedar_aggregate_commune',
    })
    expect(access.evidence.sources[0]?.label).not.toBe(access.evidence.sources[0]?.sourceId)
  })

  it('construit la gaufre du profil depuis les faits par cibles : parts fractionnaires et libellés v2', async () => {
    installer()
    const { aedar } = await acquerir('commune', '22001')
    const sections = appliquerSectionsAedarV2(
      resolveMobiliteThemeContent({
        territory: aedar.territory,
        theme: 'mobilite',
        mobility: { indicators: [], namedTrajectoryReferences: [], selectedTrajectoryComparison: null, trajectoryContract: null },
      }),
      aedar,
      { status: 'ready', legend: null },
    )
    const profile = sections.units[0]!.sections.find((section) => section.key === 'aedar-equipment-profile')!
    if (profile.evidence?.kind !== 'aedar-equipment-profile') throw new Error('Profil attendu')
    expect(profile.evidence.facts).toHaveLength(2)
    const boulangerie = profile.evidence.facts.find((fact) => fact.typequ === 'B207')!
    expect(boulangerie.typequ_label).toBe(libelleCleV2('aedar_part', 'typequ', 'B207'))
    // 20 % + 10 points (horizon 15) + 3 points pour 22001 = 33 % → fraction.
    expect(boulangerie.measures['count_15_walk_share']).toBeCloseTo(0.33, 12)
    expect(boulangerie.measures['count_5_walk_share']).toBeNull()
    expect(boulangerie.source_id).toBe('aedar_aggregate_commune')
    expect(boulangerie.attribution).toContain('Lusk')
    const profileReading = aedarWaffleReading({ facts: profile.evidence.facts, threshold: profile.evidence.threshold, horizonMinutes: 15 })
    expect(profileReading.profile?.status).toBe('complete')
    expect(profileReading.profile?.buckets.reduce((total, bucket) => total + bucket.count, 0)).toBe(2)
  })

  it('Bac à sable comparant : TYPEQU en entier sur l’axe, comparaison et rang par la loi', async () => {
    const fetchMock = installer()
    const { aedar } = await acquerir('commune', '22001')
    const meta = aedar.explorerMeta!
    expect(meta.group).toHaveLength(3)
    expect(meta.comparisonLabel).toBe('communes de EPCI X')
    const avant = fetchMock.mock.calls.length
    const detail = await chargerDetailExplorateurV2(meta, 'B207')
    // Même TYPEQU et mêmes paramètres : la session de la couche sert la demande
    // déjà préchauffée, sans nouvelle requête.
    expect(fetchMock.mock.calls.length).toBe(avant)
    // Moyenne 15 min voiture de 22001 : 2 + 2×0,5 + 5×0,2 + 0,4 = 4,4 ;
    // référence = cellule publiée de l'EPCI X : 4 × 0,7 = 2,8.
    expect(detail.fact.typequ_label).toBe(libelleCleV2('aedar_moyenne', 'typequ', 'B207'))
    expect(detail.fact.measures['count_15_car_mean']).toBeCloseTo(4.4, 9)
    const min = detail.fact.measures['count_15_car_min']!
    const max = detail.fact.measures['count_15_car_max']!
    expect(min).toBeCloseTo(3, 9)
    expect(max).toBeCloseTo(13, 9)
    const comparison = detail.comparison!
    expect(comparison.label).toBe('communes de EPCI X')
    const meanCell = comparison.cells.find((cell) => cell.measure === 'count_15_car_mean')!
    expect(meanCell).toMatchObject({
      typequ: 'B207', group_value: 2.8, group_coverage_status: 'covered',
      rank: 1, rank_size: 3, direction: 'high', statistic: 'moyenne_poolee',
    })
    const minCell = comparison.cells.find((cell) => cell.measure === 'count_15_car_min')!
    expect(minCell.group_value).toBeCloseTo(0.7 * 3, 9)
    expect(minCell.rank).toBe(1)
    expect(minCell.statistic).toBe('minimum')
  })

  it("Bac à sable sans groupe (sélection vide) : le TYPEQU est lu par cibles, sans comparaison", async () => {
    const fetchMock = installer()
    const { aedar } = await acquerir('commune', '22001', '')
    const urls = urlsDe(fetchMock)
    expect(aedar.explorerMeta?.group).toBeNull()
    expect(aedar.comparison).toBeNull()
    expect(aedar.comparisonRequest).toBeNull()
    expect(urls).toContain(avecVersion('/api/v2/values/aedar_moyenne?cibles=commune%3A22001&typequ=B207'))
    expect(urls).toContain(avecVersion('/api/v2/values/aedar_distribution?cibles=commune%3A22001&typequ=B207'))
    expect(urls.some((url) => url.startsWith('/api/v2/values/aedar_moyenne?typequ='))).toBe(false)
    expect(urls.some((url) => url.startsWith('/api/v2/values/aedar_distribution?typequ='))).toBe(false)
    const detail = await chargerDetailExplorateurV2(aedar.explorerMeta!, 'B207')
    expect(detail.comparison).toBeNull()
    expect(detail.fact.measures['count_15_car_mean']).toBeCloseTo(4.4, 9)
  })

  it('région : aucune comparaison, synthèses et Bac à sable lus sans groupe', async () => {
    const fetchMock = installer()
    const { aedar, résolution } = await acquerir('region', '53')
    expect(résolution?.selection.etat).toBe('defaut')
    expect(aedar.comparison).toBeNull()
    expect(aedar.explorerMeta?.group).toBeNull()
    expect(aedar.summary).not.toBeNull()
    const urls = urlsDe(fetchMock)
    expect(urls).toContain(avecVersion('/api/v2/values/aedar_part?cibles=region%3A53&horizon=15'))
    expect(urls).toContain(avecVersion('/api/v2/values/aedar_moyenne?cibles=region%3A53&typequ=B207'))
    expect(urls).toContain(avecVersion('/api/v2/values/aedar_distribution?cibles=region%3A53&typequ=B207'))
  })

  it('ne marque pas « covered » un fait aedar_part dont toutes les mesures sont nulles', async () => {
    const sansMesure = ressources().map((ressource) => ressource.id === 'aedar_part'
      ? { ...ressource, valeurs: () => null }
      : ressource)
    vi.stubGlobal('fetch', creerApiV2Fixture({ reference: TERRITOIRES, ressources: sansMesure }))
    const { aedar } = await acquerir('commune', '22001')
    expect(aedar.detail?.status).toBe('ready')
    if (aedar.detail?.status !== 'ready') return
    expect(aedar.detail.facts.length).toBeGreaterThan(0)
    expect(aedar.detail.facts.every((fact) => fact.coverage_status === 'uncovered')).toBe(true)
  })

  it('aucune ressource AEDAR au catalogue : aucune lecture réseau, aucune section inventée', async () => {
    const fetchMock = creerApiV2Fixture({
      reference: TERRITOIRES,
      ressources: [{ id: 'offre_tc', unit: '%', composable: true, valeurs: () => pct(55) }],
    })
    vi.stubGlobal('fetch', fetchMock)
    const [referenceV2, catalogueV2] = await Promise.all([lireReference(), lireCatalogue()])
    const resolution = resoudreSelectionV2(referenceV2, 'commune', '22001', undefined)
    const resultat = await acquerirAedarV2({
      reference: referenceV2,
      catalogue: catalogueV2,
      cible: referenceV2.parCle.get('commune:22001')!,
      focalPos: referenceV2.positionParCle.get('commune:22001')!,
      comparaison: resolution.comparaison,
      territory: territoireDe(resolution.cible!),
    })
    expect(resultat).toBeNull()
    expect(urlsDe(fetchMock).filter((url) => url.includes('/values/'))).toEqual([])
  })
})
