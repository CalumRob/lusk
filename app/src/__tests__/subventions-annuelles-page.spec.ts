import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { flushPromises, mount } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// Retained references and metadata are loaded from the app payload. Numeric
// facts and comparison evidence come from the marked synthetic API fixture.
// Under parallel load, the first routed mount can exceed Vitest's default.
vi.setConfig({ testTimeout: 30_000 })

import IndicateurView from '../views/IndicateurView.vue'
import SourcesView from '../views/SourcesView.vue'
import { chargerFichier } from '../payload/loader'
import type { ChargerOptions, Fichier, ReponseFetch } from '../payload/loader'
import type { Territoire } from '../payload/types'
import { routes } from '../router'
import { PAYLOAD_CHARGER_KEY } from '../payload/usePayload'
import { GEOMETRIE_CHARGER_KEY } from '../geo/useGeometrie'
import { formaterValeur } from '../payload/selectors'
import { createNativeSemanticApiTransport } from './helpers/nativeSemanticApiTransport'

/**
 * La Page d'indicateur subventions_annuelles sur le contrat API natif (#467)
 * — le verrou routé de la page réparée. Les faits sont synthétiques et les
 * identités, axes, unités et horloges restent liées aux métadonnées producteur.
 * Le défaut : le descripteur
 * épinglé déclarait le scalaire `comparison.dimension: "2025"` SANS sa liste
 * fermée `dimensions` ; la réécriture canonique de l'URL (le repli résolu est
 * écrit dans l'URL, contrat Page d'indicateur) produisait alors un paramètre
 * présent que resolveQuery jugeait invalide (liste absente = axe non déclaré)
 * et la page s'invalidaient ELLE-MÊME un tick après le premier rendu —
 * « La facette de cette famille de Repères est invalide. », page vide.
 */

const dataDir = join(process.cwd(), '..', 'public', 'data')

/** Le fetch du chargeur lit le payload COMMITTÉ sur disque — zéro stub de valeur. */
const fetchReel = async (url: string): Promise<ReponseFetch> => {
  try {
    const corps = readFileSync(join(dataDir, url.replace(/^\/data\//, '')), 'utf8')
    return { ok: true, status: 200, json: async () => JSON.parse(corps) }
  } catch {
    return { ok: false, status: 404, json: async () => null }
  }
}

const chargerElargi = chargerFichier as unknown as (
  nom: Fichier,
  territoiresOuOptions?: Territoire[] | ChargerOptions,
  options?: ChargerOptions,
) => Promise<unknown>

const SANS_REFERENCE = (fichier: Fichier) =>
  fichier === 'territoires' || fichier === 'run-report' || fichier === 'vintages' || fichier.startsWith('theme_')

/** Le chargeur PAR FICHIER réel (le même chemin que usePayload en production),
 *  mémoïsé par fichier : les validateurs passent une fois, chaque monture
 *  reçoit les mêmes sections validées. */
const cache = new Map<Fichier, Promise<unknown>>()
let territoiresValides: Territoire[] | null = null
function chargerCommis(fichier: Fichier): Promise<unknown> {
  const options = { fetchImpl: fetchReel }
  if (!cache.has(fichier)) {
    const promesse = (
      SANS_REFERENCE(fichier)
        ? chargerElargi(fichier, options)
        : (async () => {
            territoiresValides ??= (await chargerElargi('territoires', options)) as Territoire[]
            return chargerElargi(fichier, territoiresValides, options)
          })()
    ).catch((cause: unknown) => {
      cache.delete(fichier)
      throw cause
    })
    cache.set(fichier, promesse)
  }
  return cache.get(fichier)!
}

async function monter(url: string, composant?: typeof IndicateurView, transport = createNativeSemanticApiTransport()) {
  vi.stubGlobal('fetch', transport)
  const router = createRouter({ history: createMemoryHistory(), routes })
  await router.push(url)
  await router.isReady()
  const empty = { type: 'FeatureCollection' as const, features: [] }
  const wrapper = mount(composant ?? IndicateurView, {
    global: {
      plugins: [router],
      provide: {
        [PAYLOAD_CHARGER_KEY]: chargerCommis,
        [GEOMETRIE_CHARGER_KEY]: async () => ({ communes: empty, epcis: empty, departements: empty }),
      },
      stubs: {
        MapExplorer: {
          props: ['payload', 'activeIds', 'niveau', 'territoireCible', 'couche'],
          template: '<div data-testid="map" :data-n="payload.indicateurs.length" :data-active="activeIds.length" />',
        },
      },
    },
  })
  await flushPromises()
  await flushPromises()
  return { wrapper, router }
}

function ligneDuTableau(wrapper: ReturnType<typeof mount>, territoire: string) {
  const ligne = wrapper.findAll('tbody tr').find((tr) => tr.find(`a[href*="territoire/commune/${territoire}"]`).exists())
  expect(ligne, `ligne ${territoire}`).toBeDefined()
  return ligne!
}

beforeEach(() => localStorage.clear())

describe('Page d’indicateur subventions_annuelles — lecture native complète (#467)', () => {
  it('Repères peuplés : médiane, extrêmes réels et tableau communal — la facette épinglée survit à sa propre réécriture canonique', async () => {
    // #892 : la cellule de rang du tableau porte le rang PUBLIÉ par l'API à
    // l'axe actif — on le lit dans la réponse native servie, puis on vérifie
    // la cellule octet pour octet (jamais la taille du périmètre calculée /725).
    const saine = createNativeSemanticApiTransport()
    let rangApi: { rang: number; taille: number | null } | null = null
    const capture = { serieCohorte: null as Record<string, any> | null }
    const transport = async (input: RequestInfo | URL, init?: RequestInit) => {
      const reponse = await saine(input, init)
      if (String(input) === '/api/resources/read-batch' && reponse.status === 200) {
        const corps = await reponse.clone().json() as any
        for (const resultat of corps.results ?? []) {
          if (resultat.resource !== 'subventions_annuelles') continue
          const axes = resultat?.data?.result?.axis_comparisons
          if (Array.isArray(axes)) {
            const axe = axes.find((a: any) => a.axis === '2025')
            const membre = axe?.member_ranks?.find((r: any) => r.territory_id === '22001')
            if (membre?.rank !== null && membre?.rank !== undefined) {
              rangApi = { rang: membre.rank, taille: membre.rank_size ?? null }
            }
          }
          if (Array.isArray(resultat?.data?.result) && resultat.data.cohort?.territory_type === 'commune' &&
              resultat.data.cohort?.members?.length) capture.serieCohorte = resultat.data
        }
      }
      return reponse
    }
    // L'arrivée SANS paramètre dimension : le repli résolu (« 2025 ») est écrit
    // dans l'URL par la canonicalisation — le second passage doit rester VALIDE.
    const { wrapper, router } = await monter('/indicateurs/programmes/subventions_annuelles?territoire=22001', undefined, transport)
    expect(router.currentRoute.value.query.dimension).toBe('2025')
    expect(wrapper.find('[role="alert"]').exists(), 'aucune facette invalide').toBe(false)
    const serieCohorte = capture.serieCohorte
    expect(serieCohorte?.synthetic_fixture).toMatchObject({ kind: 'synthetic_test_fixture', publication_parity: false })
    if (!serieCohorte) throw new Error('Synthetic API cohort series was not captured')
    const points: Array<Record<string, any>> = (serieCohorte.result as Array<Record<string, any>>)
      .filter((row) => row.cellule?.axis === '2025' && row.status === 'measured')
      .map((row) => ({ ...row, axis: row.cellule.axis, observation_period: row.observation_period,
        territory: row.territory }))
    const orderedValues = points.map((point: any) => point.value as number).sort((left: number, right: number) => left - right)
    const middle = Math.floor(orderedValues.length / 2)
    const medianeApi = orderedValues.length % 2
      ? orderedValues[middle]!
      : (orderedValues[middle - 1]! + orderedValues[middle]!) / 2
    const medianeAffichee = formaterValeur({ value: medianeApi, unit: '€' })
    expect(wrapper.find('.median strong').text().replace(/\s+/g, ' ')).toContain(medianeAffichee)
    const highest = points.reduce((best: any, point: any) => point.value > best.value ? point : best)
    const lowest = points.reduce((best: any, point: any) => point.value < best.value ? point : best)
    const extremes = wrapper.findAll('.extremes article')
    expect(extremes[0]!.text().replace(/\s+/g, ' ')).toContain(
      `${highest.territory.name} · ${formaterValeur({ value: highest.value, unit: '€' })} €`)
    expect(extremes[1]!.text().replace(/\s+/g, ' ')).toContain(
      `${lowest.territory.name} · ${formaterValeur({ value: lowest.value, unit: '€' })} €`)
    // The table value is the same synthetic API observation for the focal member.
    const ligne = ligneDuTableau(wrapper, '22001')
    const focal = points.find((point: any) => point.territory.id === '22001')!
    expect(ligne!.findAll('td')[1]!.text().replace(/\s+/g, ' ')).toBe(
      `${formaterValeur({ value: focal.value, unit: '€' })} €`)
    // Rang API exact publié à 2025 pour 22001 (évidence member_ranks), taille
    // d'éligibilité — PAS la taille 725 du périmètre calculée navigateur.
    expect(rangApi).not.toBeNull()
    const attendu = `${rangApi!.rang === 1 ? '1er' : `${rangApi!.rang}e`}/${rangApi!.taille}`
    expect(ligne!.findAll('td')[2]!.text().trim()).toBe(attendu)
    // Le changement de niveau reste peuplé : les 61 EPCIs bretons comparés.
    await router.replace({ query: { ...router.currentRoute.value.query, niveau: 'epci' } })
    await flushPromises()
    expect(wrapper.find('[role="alert"]').exists(), 'facette valide au niveau EPCI').toBe(false)
    expect(wrapper.findAll('tbody tr')).toHaveLength(61)
  })

  it('la Carte reçoit le scalaire du niveau actif', async () => {
    const { wrapper } = await monter('/indicateurs/programmes/subventions_annuelles?vue=carte')
    expect(wrapper.find('[role="alert"]').exists(), 'aucune facette invalide').toBe(false)
    const map = wrapper.find('[data-testid="map"]')
    expect(map.exists(), 'la couche explorateur est montée').toBe(true)
    expect(Number(map.attributes('data-n'))).toBeGreaterThan(0)
    expect(map.attributes('data-n')).toBe(String(Number(map.attributes('data-active'))))
  })

  it('L’indicateur rend sa source SCDL', async () => {
    const { wrapper } = await monter('/indicateurs/programmes/subventions_annuelles?vue=indicateur')
    expect(wrapper.find('[role="alert"]').exists(), 'aucune facette invalide').toBe(false)
    const cartes = wrapper.findAll('.source-card')
    expect(cartes.length).toBeGreaterThan(0)
    const metadata = JSON.parse(readFileSync(join(dataDir, 'theme_programmes.json'), 'utf8'))
    expect(cartes[0]!.find('h3').text()).toBe(metadata.source_records.subventions_scdl.publisher)
    // Le lien « Voir la fiche source » vise l'ancre du jeu sur /sources —
    // les DEUX bouts de la référence sont verrouillés (le test suivant).
    expect(cartes[0]!.find('a[href="/sources#source-subventions-scdl"]').exists()).toBe(true)
  })

  it('la page Sources publie le jeu SCDL à l’ancre visée, avec ses consommateurs', async () => {
    // L'autre bout de la référence : la fiche de source existe, à SON ancre,
    // et renvoie vers LA page d'indicateur réparée (#467).
    const { wrapper } = await monter('/sources', SourcesView)
    const fiche = wrapper.find('#source-subventions-scdl')
    expect(fiche.exists(), 'la fiche source SCDL est publiée').toBe(true)
    expect(fiche.find('a[href="/indicateurs/programmes/subventions_annuelles"]').exists()).toBe(true)
  })

  it('une identité source API SANS fiche source reste une carte native sans lien Sources (#732)', async () => {
    // La carte vient de la réponse native ; le lien « Voir la fiche source »
    // est du contenu app JOINT par identité exacte. Une identité inconnue de
    // /sources ne produit PAS de lien (jamais une ancre inventée), et la carte
    // garde ses faits natifs — jamais un repli historique.
    const saine = createNativeSemanticApiTransport()
    const renomme = (valeur: unknown): unknown => {
      if (Array.isArray(valeur)) return valeur.map(renomme)
      if (valeur && typeof valeur === 'object') {
        return Object.fromEntries(Object.entries(valeur as Record<string, unknown>).map(([cle, v]) =>
          cle === 'source_id' && typeof v === 'string' ? [cle, `inconnu_${v}`]
            : cle === 'source_name' && typeof v === 'string' ? [cle, `Source native inconnue (${v})`]
              : cle === 'sourceId' && typeof v === 'string' ? [cle, `inconnu_${v}`]
                : cle === 'name' && typeof v === 'string' ? [cle, `Source native inconnue (${v})`]
                  : [cle, renomme(v)]))
      }
      return valeur
    }
    const transport = async (input: RequestInfo | URL, init?: RequestInit) => {
      const reponse = await saine(input, init)
      if (String(input) === '/api/resources/read-batch' && reponse.status === 200) {
        return new Response(JSON.stringify(renomme(await reponse.json())), { status: 200,
          headers: { 'content-type': 'application/json' } })
      }
      return reponse
    }
    const { wrapper } = await monter('/indicateurs/programmes/subventions_annuelles?vue=indicateur', undefined, transport)
    expect(wrapper.find('[role="alert"]').exists(), 'aucune facette invalide').toBe(false)
    const cartes = wrapper.findAll('.source-card')
    expect(cartes.length).toBeGreaterThan(0)
    expect(cartes[0]!.find('h3').text()).toContain('Source native inconnue')
    expect(cartes[0]!.find('a[href^="/sources#"]').exists(), 'aucun lien Sources sans identité exacte').toBe(false)
    // Les millésimes affichés restent les faits natifs de la réponse.
    expect(cartes[0]!.text()).toContain('fixture-revision')
  })

  it('la carte source native couvre le hash de révision exposé par l’API (#732)', async () => {
    const { wrapper } = await monter('/indicateurs/programmes/subventions_annuelles?vue=indicateur')
    expect(wrapper.find('[role="alert"]').exists(), 'aucune facette invalide').toBe(false)
    const cartes = wrapper.findAll('.source-card')
    expect(cartes.length).toBeGreaterThan(0)
    expect(cartes[0]!.text()).toContain('Révision :')
    expect(cartes[0]!.text()).toContain('fixture-revision-hash')
  })
})
