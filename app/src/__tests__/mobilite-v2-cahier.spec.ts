/**
 * #1505 — le Cahier Mobilité lu sur la couche v2 et la loi.
 *
 * Fixtures de la couche v2 (`creerApiV2Fixture`) : chaque fait du Cahier est
 * relu depuis les ressources publiées, l'échelle de l'unité appliquée une fois,
 * les références de groupe et rangs par la loi, les libellés par la table
 * unique et les sources par le descripteur (jamais un identifiant technique).
 */
import { afterEach, describe, expect, it, vi } from 'vitest'

import { acquerirMobiliteV2, resoudreMobiliteV2 } from '@/fiche/mobilite/donneesMobiliteV2'
import { resolveMobiliteThemeContent } from '@/fiche/content/themeContent'
import { reference } from '@/donnees'
import { libelleCleV2, libelleRessourceV2 } from '@/contenu/libellesV2'
import type { Territoire } from '@/payload/types'
import type { NumericFact } from '@/fiche/content/territoryFacts'
import {
  creerApiV2Fixture,
  type FakeFetchV2,
  type RessourceV2Fixture,
  type ValeurCelluleV2,
} from './helpers/v2ApiFixture'

const TERRITOIRES: Territoire[] = [
  { territoire: '22001', type: 'commune', nom: 'Commune A', departement: '22', epci: '200000001', classe_densite_code: '3', littoral_code: 'C' },
  { territoire: '22002', type: 'commune', nom: 'Commune B', departement: '22', epci: '200000001', classe_densite_code: '3', littoral_code: 'NC' },
  { territoire: '22003', type: 'commune', nom: 'Commune C', departement: '22', epci: '200000001', classe_densite_code: '2', littoral_code: 'C' },
  { territoire: '29001', type: 'commune', nom: 'Commune D', departement: '29', epci: '200000002', classe_densite_code: '3', littoral_code: 'NC' },
  { territoire: '200000001', type: 'epci', nom: 'EPCI X', departement: '22', epci: null },
  { territoire: '200000002', type: 'epci', nom: 'EPCI Y', departement: '29', epci: null },
  { territoire: '22', type: 'departement', nom: 'Département 22', departement: '22', epci: null },
  { territoire: '29', type: 'departement', nom: 'Département 29', departement: '29', epci: null },
  { territoire: '53', type: 'region', nom: 'Bretagne', departement: null, epci: null },
]

/** Valeurs par identité de membre (l'id seul suffit dans la référence de test). */
const VALEURS: Readonly<Record<string, Readonly<Record<string, number>>>> = {
  '22001': { tc: 57.3, surface: 12, voitures_sans: 10, voitures_une: 45, voitures_deux: 45, t: 12, b: 8, c: 80, rt: 10, rb: 6, rc: 30, bp_km: 5, bc_km: 3, bp_raw: 4, bc_raw: 2, velo: 5, voiture: 25, ratio: 0.2, bornes: 7, bornes_1000: 0.4, stations: 2, stations_1000: 0.1, bornes_station: 3.5, curve0: 0.05, curve90: 0.2, curve360: 0.6 },
  '22002': { tc: 40, surface: 20, voitures_sans: 20, voitures_une: 40, voitures_deux: 40, t: 10, b: 6, c: 70, rt: 8, rb: 5, rc: 25, bp_km: 3.5, bc_km: 2.5, bp_raw: 2.5, bc_raw: 2.5, velo: 4, voiture: 20, ratio: 0.2, bornes: 5, bornes_1000: 0.3, stations: 1, stations_1000: 0.05, bornes_station: 5, curve0: 0.1, curve90: 0.4, curve360: 0.8 },
  '22003': { tc: 70, surface: 8, voitures_sans: 5, voitures_une: 45, voitures_deux: 50, t: 14, b: 8, c: 90, rt: 12, rb: 8, rc: 40, bp_km: 5, bc_km: 3, bp_raw: 5, bc_raw: 3, velo: 6, voiture: 30, ratio: 0.3, bornes: 9, bornes_1000: 0.5, stations: 3, stations_1000: 0.15, bornes_station: 3, curve0: 0, curve90: 0.1, curve360: 0.3 },
  '29001': { tc: 50, surface: 15, voitures_sans: 20, voitures_une: 40, voitures_deux: 40, t: 10, b: 5, c: 60, rt: 7, rb: 5, rc: 22, bp_km: 3, bc_km: 2, bp_raw: 3, bc_raw: 2, velo: 3, voiture: 18, ratio: 0.17, bornes: 3, bornes_1000: 0.2, stations: 1, stations_1000: 0.07, bornes_station: 3, curve0: 0.02, curve90: 0.15, curve360: 0.5 },
  // Cellules publiées des niveaux officiels (raccourci officiel de la loi).
  '200000001': { tc: 55, surface: 13, voitures_sans: 12, voitures_une: 43, voitures_deux: 45, t: 12, b: 8, c: 80, rt: 10, rb: 6, rc: 30, bp_km: 5, bc_km: 3, bp_raw: 4, bc_raw: 2, velo: 5, voiture: 25, ratio: 0.2, bornes: 7, bornes_1000: 0.35, stations: 2, stations_1000: 0.1, bornes_station: 3.5, curve0: 0.05, curve90: 0.23, curve360: 0.6 },
  '200000002': { tc: 48, surface: 17, voitures_sans: 20, voitures_une: 40, voitures_deux: 40, t: 10, b: 5, c: 60, rt: 7, rb: 5, rc: 22, bp_km: 3, bc_km: 2, bp_raw: 3, bc_raw: 2, velo: 3, voiture: 18, ratio: 0.17, bornes: 3, bornes_1000: 0.15, stations: 1, stations_1000: 0.06, bornes_station: 3, curve0: 0.02, curve90: 0.15, curve360: 0.5 },
  '22': { tc: 52, surface: 12, voitures_sans: 12, voitures_une: 44, voitures_deux: 44, t: 12, b: 7, c: 75, rt: 9, rb: 6, rc: 28, bp_km: 4, bc_km: 2.5, bp_raw: 3.5, bc_raw: 2.5, velo: 4, voiture: 22, ratio: 0.18, bornes: 6, bornes_1000: 0.3, stations: 2, stations_1000: 0.1, bornes_station: 3, curve0: 0.06, curve90: 0.22, curve360: 0.55 },
  '29': { tc: 46, surface: 17, voitures_sans: 20, voitures_une: 40, voitures_deux: 40, t: 10, b: 5, c: 60, rt: 7, rb: 5, rc: 22, bp_km: 3, bc_km: 2, bp_raw: 3, bc_raw: 2, velo: 3, voiture: 18, ratio: 0.17, bornes: 3, bornes_1000: 0.15, stations: 1, stations_1000: 0.06, bornes_station: 3, curve0: 0.02, curve90: 0.15, curve360: 0.5 },
  '53': { tc: 49, surface: 14, voitures_sans: 16, voitures_une: 42, voitures_deux: 42, t: 11, b: 6, c: 68, rt: 8, rb: 5.5, rc: 25, bp_km: 3.5, bc_km: 2.2, bp_raw: 3.2, bc_raw: 2.2, velo: 4, voiture: 20, ratio: 0.18, bornes: 4.5, bornes_1000: 0.22, stations: 1.5, stations_1000: 0.08, bornes_station: 3.2, curve0: 0.04, curve90: 0.19, curve360: 0.52 },
}

function valeur(membre: { id: string }, champ: string): ValeurCelluleV2 {
  return VALEURS[membre.id]![champ]!
}

function composablePourcent(membre: { id: string }, champ: string): ValeurCelluleV2 {
  const p = valeur(membre, champ) as number
  return { numerateur: p, denominateur: 100, statut: 'measured' }
}

function composablePar1000(membre: { id: string }, champ: string): ValeurCelluleV2 {
  const v = valeur(membre, champ) as number
  return { numerateur: v, denominateur: 1000, statut: 'measured' }
}

function definitionRessources(): RessourceV2Fixture[] {
  return [
    {
      id: 'voitures_menage', unit: '%', composable: true,
      axes: { voitures: ['sans_voiture', 'une_voiture', 'deux_plus'] },
      sources: [{ source_id: 'rp_logement', vintage_id: '2023', observation_date: '2023-01-01', publication_date: '2026-06-30', license: 'Licence Ouverte 2.0', attribution: 'INSEE - RP' }],
      valeurs: (membre, coords) => composablePourcent(membre, coords.voitures === 'sans_voiture' ? 'voitures_sans' : coords.voitures === 'une_voiture' ? 'voitures_une' : 'voitures_deux'),
    },
    {
      id: 'surface_reseaux_routiers', unit: '%', composable: true,
      sources: [{ source_id: 'ocsge_reseaux', vintage_id: '2023', observation_date: '2023-01-01', publication_date: '2026-06-30', license: 'Licence Ouverte 2.0', attribution: 'OSO' }],
      valeurs: (membre) => composablePourcent(membre, 'surface'),
    },
    {
      id: 'reseaux_par_habitant', unit: 'km / 1 000 hab.', composable: true,
      axes: { mode: ['t', 'b', 'c'] },
      sources: [{ source_id: 'osm_reseaux', vintage_id: '2026-08', observation_date: '2026-08-05', publication_date: '2026-08-06', license: 'ODbL', attribution: 'OpenStreetMap' }],
      valeurs: (membre, coords) => composablePar1000(membre, coords.mode!),
    },
    {
      id: 'reseaux', unit: 'km', composable: false, axes: { mode: ['t', 'b', 'c'] }, combinaison: 'somme',
      sources: [{ source_id: 'osm_reseaux', vintage_id: '2026-08', observation_date: '2026-08-05', publication_date: '2026-08-06', license: 'ODbL', attribution: 'OpenStreetMap' }],
      valeurs: (membre, coords) => valeur(membre, `r${coords.mode!}`),
    },
    {
      id: 'offre_cyclable_par_habitant', unit: 'km / 1 000 hab', composable: true,
      axes: { mesure: ['protege', 'partage'] },
      sources: [{ source_id: 'amenagements_cyclables', vintage_id: '2026-08', observation_date: '2026-08-07', publication_date: '2026-08-07', license: 'ODbL', attribution: null }],
      valeurs: (membre, coords) => composablePar1000(membre, `${coords.mesure === 'protege' ? 'bp' : 'bc'}_km`),
    },
    {
      id: 'offre_cyclable', unit: 'km', composable: false,
      axes: { mesure: ['protege', 'partage', 'total'] }, combinaison: 'somme',
      sources: [{ source_id: 'amenagements_cyclables', vintage_id: '2026-08', observation_date: '2026-08-07', publication_date: '2026-08-07', license: 'ODbL', attribution: null }],
      valeurs: (membre, coords) => coords.mesure === 'total'
        ? (valeur(membre, 'bp_raw') as number) + (valeur(membre, 'bc_raw') as number)
        : valeur(membre, coords.mesure === 'protege' ? 'bp_raw' : 'bc_raw'),
    },
    {
      id: 'places_stationnement_velo_1000', unit: 'places / 1 000 hab', composable: true,
      valeurs: (membre) => composablePar1000(membre, 'velo'),
    },
    {
      id: 'places_stationnement_voiture_1000', unit: 'places / 1 000 hab', composable: true,
      valeurs: (membre) => composablePar1000(membre, 'voiture'),
    },
    {
      id: 'stationnement_velo_par_voiture', unit: 'places vélo / place voiture', composable: true,
      valeurs: (membre) => ({ numerateur: valeur(membre, 'ratio') as number, denominateur: 1, statut: 'measured' }),
    },
    {
      id: 'bornes_recharge', unit: 'bornes', composable: false, combinaison: 'somme',
      valeurs: (membre) => valeur(membre, 'bornes'),
    },
    {
      id: 'bornes_recharge_1000', unit: 'bornes / 1 000 hab', composable: true,
      valeurs: (membre) => ({ numerateur: (valeur(membre, 'bornes_1000') as number) * 1000, denominateur: 1_000_000, statut: 'measured' }),
    },
    {
      id: 'stations_service', unit: 'stations', composable: false, combinaison: 'somme',
      valeurs: (membre) => valeur(membre, 'stations'),
    },
    {
      id: 'stations_service_1000', unit: 'stations / 1 000 hab', composable: true,
      valeurs: (membre) => ({ numerateur: (valeur(membre, 'stations_1000') as number) * 1000, denominateur: 1_000_000, statut: 'measured' }),
    },
    {
      id: 'bornes_ev_par_station_service', unit: 'bornes / station', composable: true,
      valeurs: (membre) => ({ numerateur: (valeur(membre, 'bornes_station') as number) * 2, denominateur: 2, statut: 'measured' }),
    },
    {
      id: 'offre_tc', unit: '%', composable: true,
      sources: [{ source_id: 'korrigo', vintage_id: '2026-02', observation_date: '2026-02-28', publication_date: '2026-08-06', license: 'ODbL', attribution: 'Bretagne Mobilité' }],
      valeurs: (membre) => composablePourcent(membre, 'tc'),
    },
    {
      id: 'raccordement_courbe', unit: '%', composable: false,
      axes: { duree: ['t0000', 't0090', 't0360'] }, combinaison: 'moyenne_des_valeurs',
      sources: [{ source_id: 'raccordement_gtfs', vintage_id: '2026-10', observation_date: '2026-10-10', publication_date: '2026-10-10', license: 'ODbL', attribution: 'Lusk' }],
      valeurs: (membre, coords) => {
        const cle = coords.duree === 't0000' ? 'curve0' : coords.duree === 't0090' ? 'curve90' : 'curve360'
        return valeur(membre, cle)
      },
    },
  ]
}

function installerFixture(): FakeFetchV2 {
  const fetchMock = creerApiV2Fixture({
    reference: TERRITOIRES,
    ressources: definitionRessources(),
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

function fait(indicators: readonly NumericFact[], key: string, detail: string | null = null): NumericFact {
  const found = indicators.find((candidate) => candidate.key === key && candidate.detail === detail)
  if (!found) throw new Error(`Fait absent : ${key}/${detail}`)
  return found
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('acquerirMobiliteV2 — couche v2 + loi (#1505)', () => {
  it('relit les faits des pages 2 et 3 depuis les ressources v2 à l’échelle servie', async () => {
    installerFixture()
    const { facts } = await acquerirMobiliteV2({ type: 'commune', id: '22001' })
    const indicators = facts.mobility.indicators
    expect(facts.territory).toMatchObject({ code: '22001', type: 'commune', name: 'Commune A', epciName: 'EPCI X' })

    expect(fait(indicators, 'voitures_menage', 'une_voiture')).toMatchObject({ value: 45, unit: '%', availability: 'complete' })
    expect(fait(indicators, 'surface_reseaux_routiers')).toMatchObject({ value: 12, unit: '%' })
    expect(fait(indicators, 'reseaux_par_habitant', 'b_km_1000')).toMatchObject({ value: 8, unit: 'km / 1 000 hab.' })
    expect(fait(indicators, 'reseaux', 'c_longueur')).toMatchObject({ value: 30, unit: 'km' })
    expect(fait(indicators, 'offre_cyclable', 'protege_km_1000')).toMatchObject({ value: 5, unit: 'km / 1 000 hab' })
    expect(fait(indicators, 'offre_cyclable', 'partage_longueur')).toMatchObject({ value: 2, unit: 'km' })
    expect(fait(indicators, 'stationnement_velo_par_voiture')).toMatchObject({ value: 0.2 })
    expect(fait(indicators, 'bornes_recharge')).toMatchObject({ value: 7, unit: 'bornes' })
    expect(fait(indicators, 'bornes_recharge_1000').value).toBeCloseTo(0.4, 12)
    expect(fait(indicators, 'stations_service_1000').value).toBeCloseTo(0.1, 12)
    expect(fait(indicators, 'bornes_ev_par_station_service')).toMatchObject({ value: 3.5 })
    expect(fait(indicators, 'offre_tc')).toMatchObject({ value: 57.3, unit: '%' })

    // La courbe est lue sur son axe durée publié ; le marqueur est t0090.
    expect(facts.mobility.trajectoryContract).toMatchObject({
      axisKind: 'duration_minute', axisValues: ['t0000', 't0090', 't0360'],
      axisNumericValues: [0, 90, 360], comparisonPoint: 't0090',
    })
    expect(fait(indicators, 'raccordement_courbe', 't0090')).toMatchObject({ value: 20, axisValue: 90, unit: '%' })
    expect(fait(indicators, 'raccordement_tc')).toMatchObject({
      value: 20, detail: null, label: 'Population bretonne jointe en 90 minutes en transports en commun',
    })
    expect(indicators.some((indicator) => indicator.key === 'raccordement_reference')).toBe(false)
  })

  it('lit les libellés dans la table unique et les sources dans le descripteur (jamais un id)', async () => {
    installerFixture()
    const { facts } = await acquerirMobiliteV2({ type: 'commune', id: '22001' })
    const reseaux = fait(facts.mobility.indicators, 'reseaux', 't_longueur')
    expect(reseaux.label).toBe(libelleRessourceV2('reseaux'))
    expect(reseaux.detailLabel).toBe(libelleCleV2('reseaux', 'mode', 't'))
    expect(reseaux.provenance).toMatchObject({
      sourceId: 'osm_reseaux', source: 'OpenStreetMap', version: '2026-08',
      referenceDate: '2026-08-05', publicationDate: '2026-08-06', licence: 'ODbL',
    })
    // Sans attribution, la source n'est pas nommée par son identifiant technique.
    const cyclable = fait(facts.mobility.indicators, 'offre_cyclable', 'protege_longueur')
    expect(cyclable.provenance?.source).toBe('')
    expect(cyclable.provenance?.sourceId).toBe('amenagements_cyclables')
    for (const indicator of facts.mobility.indicators) {
      expect(indicator.label).not.toBe(indicator.key)
      if (indicator.detail !== null) expect(indicator.detailLabel).not.toBe(indicator.detail)
    }
  })

  it('compose la comparaison par la loi : raccourci officiel pour le groupe EPCI par défaut', async () => {
    installerFixture()
    const { facts, resolution } = await acquerirMobiliteV2({ type: 'commune', id: '22001' })
    expect(resolution.comparaison?.scope).toMatchObject({ kind: 'communes-epci', label: 'communes de EPCI X' })
    expect(resolution.comparaison?.groupe).toHaveLength(3)

    // Le groupe est exactement l'EPCI X : la loi lit la valeur publiée de l'EPCI.
    const une = fait(facts.mobility.indicators, 'voitures_menage', 'une_voiture')
    expect(une.comparison).toMatchObject({
      direction: 'plus-est-mieux',
      scope: { kind: 'communes-epci', label: 'communes de EPCI X' },
      reference: { kind: 'moyenne_poolee', value: 43 },
    })
    expect([...une.comparison!.reference!.eligibleMembers!].sort()).toEqual(['22001', '22002', '22003'])
    // 22001 (45) est derrière 22003 ? non : 22003 = 45, 22001 = 45, 22002 = 40 → ex æquo 1er/3.
    expect(une.comparison?.rank).toMatchObject({ position: 1, size: 3, ties: 2 })

    // Les moyennes poolées des densités « cyclable par habitant » sont exactes.
    const bike = fait(facts.mobility.indicators, 'reseaux_par_habitant', 'b_km_1000')
    expect(bike.comparison?.reference).toMatchObject({ kind: 'moyenne_poolee', value: 8 })
    expect(bike.comparison?.rank).toMatchObject({ position: 1, size: 3 })

    // La courbe comparée est la courbe de l'EPCI (raccourci officiel), pas une moyenne recalculée.
    const comparison = facts.mobility.selectedTrajectoryComparison!
    expect(comparison.scope.kind).toBe('communes-epci')
    expect(comparison.points.map((point) => [point.detail, point.value])).toEqual([
      ['t0000', 5], ['t0090', 23], ['t0360', 60],
    ])
    expect(comparison.selectedMemberCount).toBe(3)
    expect(comparison.eligibleCount).toBe(3)
    expect(comparison.modelZeroReasonCounts).toEqual({})
  })

  it('compose une densité de classe par Moyenne poolée sur ses cellules communes', async () => {
    installerFixture()
    const { facts, resolution } = await acquerirMobiliteV2({
      type: 'commune', id: '22001', demandeComparaison: 'densite',
    })
    expect(resolution.comparaison?.scope.kind).toBe('communes-densite')
    // Classe 3 : 22001, 22002 et 29001 (3 communes).
    expect(resolution.comparaison?.groupe).toHaveLength(3)
    const tc = fait(facts.mobility.indicators, 'offre_tc')
    // (57.3 + 40 + 50) / 3 par la Moyenne poolée des ratios (mêmes dénominateurs).
    expect(tc.comparison?.reference?.value).toBeCloseTo((57.3 + 40 + 50) / 3, 9)
    expect(tc.comparison?.reference?.kind).toBe('moyenne_poolee')
    expect(tc.comparison?.rank).toMatchObject({ position: 1, size: 3 })
    const volume = fait(facts.mobility.indicators, 'bornes_recharge')
    // Combinaison déclarée « somme » pour une ressource valeur.
    expect(volume.comparison?.reference).toMatchObject({ kind: 'somme', value: 7 + 5 + 3 })
    expect(volume.comparison?.rank).toMatchObject({ position: 1, size: 3 })
    // La courbe comparée est la moyenne des valeurs des membres (moyenne_des_valeurs).
    const points = facts.mobility.selectedTrajectoryComparison?.points.map((point) => point.value) ?? []
    expect(points).toHaveLength(3)
    expect(points[0]).toBeCloseTo((0.05 + 0.1 + 0.02) / 3 * 100, 9)
    expect(points[1]).toBeCloseTo((0.2 + 0.4 + 0.15) / 3 * 100, 9)
    expect(points[2]).toBeCloseTo((0.6 + 0.8 + 0.5) / 3 * 100, 9)
  })

  it('sélection vide : aucune référence, la loi ne fabrique pas de groupe', async () => {
    installerFixture()
    const { facts, resolution } = await acquerirMobiliteV2({
      type: 'commune', id: '22001', demandeComparaison: '',
    })
    expect(resolution.comparaison).toBeNull()
    expect(facts.mobility.comparisonStatistic).toBe('median')
    expect(facts.mobility.indicators.every((indicator) => indicator.comparison === null)).toBe(true)
    expect(facts.mobility.selectedTrajectoryComparison).toBeNull()
  })

  it('région : aucune comparaison, mais sa courbe propre est publiée', async () => {
    installerFixture()
    const { facts, resolution } = await acquerirMobiliteV2({ type: 'region', id: '53' })
    expect(resolution.comparaison).toBeNull()
    expect(fait(facts.mobility.indicators, 'raccordement_tc').value).toBe(19)
    expect(facts.mobility.selectedTrajectoryComparison).toBeNull()
  })

  it('résout les presets Bretagne, EPCI, littoral et des membres tapés sur la référence v2', async () => {
    installerFixture()
    const ref = await reference()
    const bretagne = resoudreMobiliteV2(ref, 'commune', '22001', 'bretagne')
    expect(bretagne.comparaison?.scope.kind).toBe('communes-bretagne')
    expect(bretagne.comparaison?.groupe).toHaveLength(4)
    const littoral = resoudreMobiliteV2(ref, 'commune', '22001', 'littoral')
    expect(littoral.comparaison?.scope.kind).toBe('communes-littoral')
    expect(littoral.comparaison?.groupe).toHaveLength(2)
    const membres = resoudreMobiliteV2(ref, 'commune', '22001', 'commune:22001,commune:29001')
    expect(membres.comparaison?.scope).toMatchObject({ kind: 'selection', label: '2 communes sélectionnées' })
    expect(membres.comparaison?.groupe).toHaveLength(2)
    const epci = resoudreMobiliteV2(ref, 'epci', '200000001', 'bretagne')
    expect(epci.comparaison?.scope.kind).toBe('epcis-bretagne')
    expect(epci.comparaison?.groupe).toHaveLength(2)
  })

  it('construit le contenu du Cahier avec des libellés lecteur et sans métadonnées v1', async () => {
    installerFixture()
    const { facts } = await acquerirMobiliteV2({
      type: 'commune', id: '22001', demandeComparaison: 'densite',
    })
    const content = resolveMobiliteThemeContent(facts, undefined, { accesV2Indisponible: true })
    expect(content.units.map((unit) => unit.key)).toEqual([
      'acces-aux-services', 'partage-de-lespace-public', 'offre-transports-commun',
    ])
    const sharing = content.units[1]!
    const networks = sharing.sections[0]!
    if (networks.evidence?.kind !== 'mobilite-networks') throw new Error('Réseaux attendus')
    const bike = networks.evidence.figure.categories.find((category) => category.key === 'bike')!
    expect(bike.value.fact.value).toBe(8)
    expect(bike.segments.map((segment) => [segment.label, segment.value.fact.value])).toEqual([
      ['Protégé', 5], ['Partagé', 3],
    ])
    expect(bike.comparisonSplit).toBe(true)
    expect(networks.evidence.figure.comparisonLabel).toBe('Moyenne poolée des petites villes bretonnes')
    // Les sources déclarées viennent du descripteur, même sans attribution.
    expect(networks.evidence.sources.map((source) => [source.id, source.source, source.version])).toEqual([
      ['osm_reseaux', 'OpenStreetMap', '2026-08'],
      ['amenagements_cyclables', '', '2026-08'],
    ])
    const transit = content.units[2]!.sections[1]!
    if (transit.evidence?.kind !== 'mobilite-raccordement') throw new Error('Raccordement attendu')
    expect(transit.evidence.prose.flat().map((segment) => segment.value).join(' '))
      .toContain('À 1 h 30 (90 min), 20 % de la population bretonne')
  })

  it('crédite toutes les sources du jeu de la cellule, jamais la seule première', async () => {
    const sourcesTco = [
      {
        source_id: 'aedar_adresses', vintage_id: '2026-v1', observation_date: null,
        publication_date: '2026-09-30', license: 'odbl',
        attribution: 'Lusk, d’après la BPE (INSEE), © les contributeurs d’OpenStreetMap',
        url: 'https://example.test/aedar',
      },
      {
        source_id: 'korrigo', vintage_id: '2026-11', observation_date: '2026-11-18',
        publication_date: '2026-11-18', license: 'odbl',
        attribution: 'Bretagne Mobilité, Korrigo, © les contributeurs d’OpenStreetMap',
        url: 'https://example.test/korrigo',
      },
    ]
    const sourcesCourbe = [
      {
        source_id: 'population_raccordement', vintage_id: '2023', observation_date: '2023-01-01',
        publication_date: '2026-08-26', license: 'lov2', attribution: 'INSEE, RP',
        url: 'https://example.test/rp',
      },
      {
        source_id: 'raccordement_gtfs_national', vintage_id: '2026-10-21',
        observation_date: '2026-10-10', publication_date: '2026-10-10', license: 'odbl',
        attribution: 'Lusk, d’après Korrigo (Bretagne Mobilité) et SNCF Voyageurs, © les contributeurs d’OpenStreetMap',
        url: 'https://example.test/gtfs',
      },
    ]
    const resources = definitionRessources().map((resource): RessourceV2Fixture => {
      if (resource.id === 'offre_tc') {
        return { ...resource, sources: sourcesTco, sourceSets: [[1, 2]] }
      }
      if (resource.id === 'raccordement_courbe') {
        return { ...resource, sources: sourcesCourbe, sourceSets: [[1, 2]] }
      }
      return resource
    })
    vi.stubGlobal('fetch', creerApiV2Fixture({ reference: TERRITOIRES, ressources: resources }))
    const { facts } = await acquerirMobiliteV2({ type: 'commune', id: '22001' })
    const content = resolveMobiliteThemeContent(facts, undefined, { accesV2Indisponible: true })
    const couverture = content.units[2]!.sections.find((section) => section.key === 'couverture-du-territoire')!
    if (couverture.evidence?.kind !== 'mobilite-share') throw new Error('Couverture attendue')
    expect(couverture.evidence.sources.map((source) => ({
      source: source.source, url: source.url, licence: source.licence,
    }))).toEqual([
      {
        source: sourcesTco[0]!.attribution, url: sourcesTco[0]!.url, licence: 'odbl',
      },
      {
        source: sourcesTco[1]!.attribution, url: sourcesTco[1]!.url, licence: 'odbl',
      },
    ])
    expect(couverture.evidence.sources.map((source) => source.source)).not.toContain('aedar_adresses')
    expect(couverture.evidence.sources.map((source) => source.source)).not.toContain('korrigo')
    const courbe = content.units[2]!.sections.find((section) => section.key === 'visiter-la-bretagne')!
    if (courbe.evidence?.kind !== 'mobilite-raccordement') throw new Error('Courbe attendue')
    expect(courbe.evidence.sources.map((source) => source.source)).toEqual(
      sourcesCourbe.map((source) => source.attribution),
    )
    expect(courbe.evidence.sources.map((source) => source.url)).toEqual(
      sourcesCourbe.map((source) => source.url),
    )
  })

  it('dérive les axes et durées des descripteurs du catalogue, jamais de clés recopiées', async () => {
    const resources = definitionRessources().map((resource): RessourceV2Fixture => {
      if (resource.id === 'voitures_menage') {
        return {
          ...resource,
          axes: { voitures: ['sans_voiture', 'deux_plus'] },
          valeurs: (membre: { id: string }, coords: Readonly<Record<string, string>>) =>
            composablePourcent(membre, coords.voitures === 'sans_voiture' ? 'voitures_sans' : 'voitures_deux'),
        }
      }
      if (resource.id === 'raccordement_courbe') {
        return {
          ...resource,
          axes: { duree: ['t0000', 't0120'] },
          valeurs: (membre: { id: string }) => composablePourcent(membre, 'curve0'),
        }
      }
      return resource
    })
    vi.stubGlobal('fetch', creerApiV2Fixture({ reference: TERRITOIRES, ressources: resources }))
    const { facts } = await acquerirMobiliteV2({ type: 'commune', id: '22001' })
    const voitures = facts.mobility.indicators.filter((indicator) => indicator.key === 'voitures_menage')
    expect(voitures.map((indicator) => indicator.detail)).toEqual(['sans_voiture', 'deux_plus'])
    expect(facts.mobility.trajectoryContract).toMatchObject({
      axisValues: ['t0000', 't0120'],
      axisNumericValues: [0, 120],
    })
  })

  it('publie la comparaison dès un membre éligible (règle de la loi) et garde la portée', async () => {
    const resources = definitionRessources().map((resource) => resource.id !== 'offre_tc' ? resource : {
      ...resource,
      valeurs: (membre: { id: string }) => membre.id === '22001' ? composablePourcent(membre, 'tc') : null,
    })
    const fetchMock = creerApiV2Fixture({ reference: TERRITOIRES, ressources: resources })
    vi.stubGlobal('fetch', fetchMock)
    const { facts } = await acquerirMobiliteV2({
      type: 'commune', id: '22001', demandeComparaison: 'densite',
    })
    const tc = fait(facts.mobility.indicators, 'offre_tc')
    expect(tc.comparison?.scope.label).toBeDefined()
    expect(tc.comparison?.reference).toEqual({
      kind: 'moyenne_poolee', value: 57.3, eligibleMembers: ['22001'],
    })
    expect(tc.comparison?.rank).toEqual({ position: 1, size: 1, ties: null })
  })
})
