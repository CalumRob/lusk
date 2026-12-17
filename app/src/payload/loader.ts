/**
 * Fetch and validate one named JSON projection from the /data/ hosting.
 * Progressive route/store readers use this per-file boundary; no whole-payload
 * assembly path is provided here.
 *
 * The territory reference is not served here anymore (#1507): its one source
 * is the v2 data layer (`@/donnees` `reference()`). Theme metadata is read
 * from the app-owned bundle. This loader only serves the retained descriptive
 * files: territoires-metadata, run-report and vintages.
 */

import type {
  RunReport,
  Theme,
  TerritoryMetadata,
  Vintage,
} from './types'
import {
  PayloadError,
  validerRapportRun,
  validerTerritoiresMetadata,
  validerVintages,
} from './validate'

/** The minimal Response surface the loader needs (fetch() satisfies it). */
export interface ReponseFetch {
  ok: boolean
  status: number
  json(): Promise<unknown>
}

export type FetchImpl = (url: string) => Promise<ReponseFetch>

export interface ChargerOptions {
  /** Base of the /data/ hosting — defaults to '/data/' (nginx alias, self-hosting.md). */
  baseUrl?: string
  /** Injected for tests; defaults to the real fetch. */
  fetchImpl?: FetchImpl
}

/**
 * The per-file vocabulary of the store — the wait-set vocabulary of the
 * progressive store (PRD #296), the bare file name without the .json suffix.
 * `territoires` is the logical payload section now served by the v2 data layer
 * (`reference()`), never fetched by this static /data/ loader; `theme_<theme>`
 * metadata is read from the app-owned bundle, also never fetched here.
 */
export type Fichier =
  | 'territoires'
  | 'territoires-metadata'
  | 'run-report'
  | 'vintages'
  | `theme_${Theme}`

/**
 * The fetch + « 404 = table absente » contract (ADR-0013): every file served
 * by this loader is optional, so a 404 returns null (honest absence, never an
 * error); other HTTP errors throw the typed fetch error.
 */
async function obtenir(nom: Fichier, options: ChargerOptions): Promise<unknown | null> {
  const baseUrl = options.baseUrl ?? '/data/'
  const fetchImpl = options.fetchImpl ?? ((url: string) => fetch(url))
  const fichier = `${nom}.json`
  const url = `${baseUrl}${fichier}`

  let reponse: ReponseFetch
  try {
    reponse = await fetchImpl(url)
  } catch (cause) {
    throw new PayloadError(
      'fetch',
      fichier,
      `Impossible de charger ${url} : ${cause instanceof Error ? cause.message : String(cause)}`,
    )
  }
  if (!reponse.ok) {
    if (reponse.status === 404) return null
    throw new PayloadError('fetch', fichier, `Réponse HTTP ${reponse.status} pour ${url}`)
  }
  try {
    return await reponse.json()
  } catch {
    throw new PayloadError('fetch', fichier, `JSON illisible dans ${url}`)
  }
}

/** One validator per file — the existing per-file validators, attributed to their file. */
type ValiderFichier = (brut: unknown, fichier: string) => unknown | null

const VALIDER_PAR_FICHIER = new Map<Fichier, ValiderFichier>([
  ['territoires-metadata', (brut, fichier) => validerTerritoiresMetadata(brut, fichier)],
  ['run-report', (brut, fichier) => validerRapportRun(brut, fichier)],
  ['vintages', (brut, fichier) => validerVintages(brut, fichier)],
])

/**
 * Fetch + validate ONE named file — the per-file seam of the progressive
 * store (issue #297). Returns the typed section, or null for an optional
 * file absent by 404 (the « 404 = table absente » contract, ADR-0013).
 * The territory reference comes from the v2 data layer and theme metadata
 * from the app-owned bundle; neither is fetched by this loader.
 */
export async function chargerFichier(nom: 'territoires-metadata', options?: ChargerOptions): Promise<TerritoryMetadata | null>
export async function chargerFichier(nom: 'run-report', options?: ChargerOptions): Promise<RunReport | null>
export async function chargerFichier(nom: 'vintages', options?: ChargerOptions): Promise<Vintage[] | null>
export async function chargerFichier(nom: `theme_${Theme}`, options?: ChargerOptions): Promise<never>
export async function chargerFichier(nom: Fichier, options?: ChargerOptions): Promise<unknown> {
  const opts: ChargerOptions = options ?? {}
  const valider = VALIDER_PAR_FICHIER.get(nom)
  if (!valider) {
    throw new PayloadError(
      'validation',
      `${nom}.json`,
      `« ${nom}.json » n'est pas un fichier servi par le chargeur (référence territoriale v2 ou métadonnées de thème lues dans le bundle app).`,
    )
  }
  const brut = await obtenir(nom, opts)
  if (brut === null) return null
  return valider(brut, `${nom}.json`)
}
