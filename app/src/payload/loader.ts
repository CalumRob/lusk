/**
 * Fetch and validate one named JSON projection from the /data/ hosting.
 * Progressive route/store readers use this per-file boundary; no whole-payload
 * assembly path is provided here.
 */

import type {
  RunReport,
  Territoire,
  Theme,
  TerritoryMetadata,
  Vintage,
} from './types'
import {
  PayloadError,
  validerRapportRun,
  validerTerritoires,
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
 * progressive store (PRD #296), the bare file name without the .json suffix:
 * 'territoires', 'run-report', 'theme_demographie', … . Theme metadata is
 * resolved from the app-owned canonical bundle, never fetched here.
 */
export type Fichier =
  | 'territoires'
  | 'territoires-metadata'
  | 'run-report'
  | 'vintages'
  | `theme_${Theme}`

/** Les fichiers MANDATOIRES — un 404 dessus est une erreur de chargement, jamais une absence. */
const FICHIERS_MANDATOIRES: ReadonlySet<Fichier> = new Set<Fichier>(['territoires'])

/**
 * The fetch + « 404 = table absente » contract (ADR-0013) : optional files
 * return null on 404 (honest absence, never an error), mandatory files throw
 * the typed fetch error. The messages of the original obtenir() — byte for
 * byte.
 */
async function obtenir(nom: Fichier, options: ChargerOptions): Promise<unknown | null> {
  const baseUrl = options.baseUrl ?? '/data/'
  const fetchImpl = options.fetchImpl ?? ((url: string) => fetch(url))
  const fichier = `${nom}.json`
  const url = `${baseUrl}${fichier}`
  const optionnel = !FICHIERS_MANDATOIRES.has(nom)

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
    if (optionnel && reponse.status === 404) return null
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
  ['territoires', (brut, fichier) => validerTerritoires(brut, fichier)],
  ['territoires-metadata', (brut, fichier) => validerTerritoiresMetadata(brut, fichier)],
  ['run-report', (brut, fichier) => validerRapportRun(brut, fichier)],
  ['vintages', (brut, fichier) => validerVintages(brut, fichier)],
])

/**
 * The theme metadata file names remain part of the store vocabulary because
 * consumers wait on their app-owned bundled copy; the static public files are
 * retired (#1507) and never fetched by this loader.
 */

/**
 * Fetch + validate ONE named file — the per-file seam of the progressive
 * store (issue #297). Returns the typed section, or null for an optional
 * file absent by 404 (the « 404 = table absente » contract, ADR-0013).
 */
export async function chargerFichier(nom: 'territoires', options?: ChargerOptions): Promise<Territoire[]>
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
      `« ${nom}.json » n'est pas un fichier servi par le chargeur (métadonnées de thème lues dans le bundle app).`,
    )
  }
  const brut = await obtenir(nom, opts)
  // Le contournement du validateur n'existe que pour les fichiers OPTIONNELS :
  // un corps null sur un fichier mandataire (territoires) est une dérive du
  // contrat, pas une absence — il doit tomber dans son validateur et lever
  // l'erreur typée (relecture #297), jamais devenir un null silencieux.
  if (brut === null && !FICHIERS_MANDATOIRES.has(nom)) return null
  return valider(brut, `${nom}.json`)
}
