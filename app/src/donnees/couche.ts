/**
 * The app's one v2 data layer (#1501): the only code that calls `/api/v2/*`.
 *
 * Small interface — `catalogue()`, `reference()`, `ressource(id, filtre?)`,
 * `ressourcePourCibles(id, cibles, filtre?)` — and one session policy behind it:
 *
 * - catalogue and reference are fetched once per session (catalogue first:
 *   it is the entry point that tells what is current); each resource
 *   (and each axis filter, and each ordered `cibles` target list) is one
 *   shared promise, so concurrent asks make one request. Whole-resource
 *   reads stay the default for everything that compares; a figure about one
 *   territory (or a few) reads only those targets (#1521, amending #1366 Q1).
 *   The catalogue is fetched with `cache: 'no-cache'` (the API serves it
 *   `public, no-cache` with a strong ETag), so every fresh session
 *   revalidates: unchanged catalogue → 304, republished catalogue → 200 with
 *   the new fingerprints, never a stale-catalogue loop.
 * - every values/targets URL carries the pinned fingerprint (#1543, amending
 *   #1366 Q2): `version=<content_hash>` from the catalogue on values reads and
 *   `version=<reference_version>` on the reference read, so the API serves
 *   them `immutable`. A fingerprint the API no longer publishes is the typed
 *   409 `version_perimee`. Nothing is persistent: the browser HTTP cache keeps
 *   those URLs; the layer stores nothing outside memory.
 * - the session is pinned to the reference version from the catalogue read at
 *   start. A response on another `reference_version`, or an API 409 (stale
 *   reference or stale fingerprint), is refused (never mixed) and latches the
 *   one app-level reload state (`etatSession()`), rendered by the UI as
 *   « Les données ont été mises à jour — recharger ».
 * - every failure is a typed `ErreurDonnees` (see `erreurs.ts`); the transport
 *   deadline is the app's one `withTransportDeadline` (#1012).
 */

import { readonly, ref, type Ref } from 'vue'

import { TRANSPORT_DEADLINE_MS, withTransportDeadline } from '../payload/transportDeadline'
import {
  attacherLectureRessource,
  decoderCatalogue,
  decoderReference,
  decoderRessourceLue,
  type Catalogue,
  type FiltreRessource,
  type OptionsDecoderRessource,
  type Reference,
  type RessourceLue,
  type RessourceLueDonnees,
} from './contrat'
import type { ReponseDecodage, RequeteDecodage } from './decodage.worker'
import {
  ErreurContrat,
  ErreurDelaiDepasse,
  ErreurDonnees,
  ErreurFiltre,
  ErreurHttp,
  ErreurIntrouvable,
  ErreurReferencePerimee,
  ErreurReponseTropGrande,
  ErreurReseau,
} from './erreurs'

const CHEMIN_REFERENCE = '/api/v2/targets/tous_territoires'
const CHEMIN_CATALOGUE = '/api/v2/catalogue'
const CHEMIN_VALEURS = '/api/v2/values'

const MESSAGE_MISE_A_JOUR = 'Les données ont été mises à jour — recharger.'

export interface EtatSession {
  /** The reference version the session is pinned to; null before the reference read. */
  readonly referenceVersion: string | null
  /** True once the UI must show the one reload state. */
  readonly miseAJourRequise: boolean
}

interface SessionDonnees {
  readonly fetchImpl: typeof fetch
  readonly etat: Ref<EtatSession>
  reference?: Promise<Reference>
  catalogue?: Promise<Catalogue>
  readonly ressources: Map<string, Promise<RessourceLue>>
  versionReference: string | null
  invalidee: boolean
}

/**
 * One session per fetch identity, like the app's other session caches: a
 * spec that stubs global fetch starts from a fresh session, and the browser's
 * stable fetch keeps the one shared cache for the page lifetime.
 */
const sessions = new WeakMap<typeof fetch, SessionDonnees>()

function sessionCourante(): SessionDonnees {
  const fetchImpl = globalThis.fetch
  let session = sessions.get(fetchImpl)
  if (session === undefined) {
    session = {
      fetchImpl,
      etat: ref<EtatSession>({ referenceVersion: null, miseAJourRequise: false }),
      ressources: new Map(),
      versionReference: null,
      invalidee: false,
    }
    sessions.set(fetchImpl, session)
  }
  return session
}

/** The app-level session state: reference pin and the one reload flag. */
export function etatSession(): Readonly<Ref<EtatSession>> {
  return readonly(sessionCourante().etat) as Readonly<Ref<EtatSession>>
}

function erreurSessionInvalidee(chemin: string): ErreurReferencePerimee {
  return new ErreurReferencePerimee('session_invalidee', chemin, MESSAGE_MISE_A_JOUR)
}

function verifierSession(session: SessionDonnees, chemin: string): void {
  if (session.invalidee) throw erreurSessionInvalidee(chemin)
}

function marquerMiseAJour(session: SessionDonnees): void {
  session.invalidee = true
  if (!session.etat.value.miseAJourRequise) {
    session.etat.value = { ...session.etat.value, miseAJourRequise: true }
  }
}

function verifierVersion(session: SessionDonnees, version: string, chemin: string): void {
  if (session.versionReference === null) {
    session.versionReference = version
    session.etat.value = { ...session.etat.value, referenceVersion: version }
    return
  }
  if (session.versionReference !== version) {
    marquerMiseAJour(session)
    throw new ErreurReferencePerimee(
      'reference_divergente',
      chemin,
      `La réponse porte la référence ${version}, la session est épinglée à ${session.versionReference}. ${MESSAGE_MISE_A_JOUR}`,
    )
  }
}

const estObjet = (valeur: unknown): valeur is Record<string, unknown> =>
  typeof valeur === 'object' && valeur !== null && !Array.isArray(valeur)

interface DetailApi {
  readonly codeApi?: string
  readonly message?: string
}

async function lireDetailErreur(reponse: Response): Promise<DetailApi> {
  try {
    const corps: unknown = await reponse.json()
    if (estObjet(corps) && estObjet(corps['detail'])) {
      const detail = corps['detail']
      const codeApi = typeof detail['code'] === 'string' ? detail['code'] : undefined
      const message = typeof detail['message'] === 'string' ? detail['message'] : undefined
      return {
        ...(codeApi === undefined ? {} : { codeApi }),
        ...(message === undefined ? {} : { message }),
      }
    }
  } catch {
    // A non-JSON error body still maps to a typed error by HTTP status.
  }
  return {}
}

function erreurPourReponse(chemin: string, statut: number, detail: DetailApi): ErreurDonnees {
  const message = detail.message ?? `La lecture v2 a échoué (HTTP ${statut}).`
  if (statut === 404) return new ErreurIntrouvable(chemin, message, detail.codeApi)
  if (statut === 413) return new ErreurReponseTropGrande(chemin, message, detail.codeApi)
  if (statut === 409) {
    return new ErreurReferencePerimee('http_409', chemin, message, {
      statut: 409,
      ...(detail.codeApi === undefined ? {} : { codeApi: detail.codeApi }),
    })
  }
  return new ErreurHttp(chemin, statut, message, detail.codeApi)
}

/**
 * One bounded GET under the shared transport deadline: headers and JSON body
 * are inside the deadline, the stalled socket is aborted on timeout, and a
 * timeout is a failed request (never an empty result). The URL is plain so
 * the browser HTTP cache keeps the API's ETag / Cache-Control policy; the
 * catalogue adds `cache: 'no-cache'` so a fresh session always revalidates it.
 */
async function lireJson(
  session: SessionDonnees,
  chemin: string,
  cache?: RequestCache,
): Promise<unknown> {
  verifierSession(session, chemin)
  const fetchImpl = session.fetchImpl
  const brut = await withTransportDeadline(
    async (signal) => {
      let reponse: Response
      try {
        reponse = await fetchImpl(chemin, cache === undefined ? { signal } : { signal, cache })
      } catch (cause) {
        throw new ErreurReseau(
          chemin,
          `La lecture v2 est impossible : ${cause instanceof Error ? cause.message : String(cause)}.`,
        )
      }
      if (!reponse.ok) {
        const detail = await lireDetailErreur(reponse)
        const erreur = erreurPourReponse(chemin, reponse.status, detail)
        if (reponse.status === 409) marquerMiseAJour(session)
        throw erreur
      }
      try {
        return await reponse.json()
      } catch {
        throw new ErreurContrat(chemin, 'Réponse JSON v2 illisible.')
      }
    },
    () => new ErreurDelaiDepasse(
      chemin,
      `Aucune réponse v2 après ${Math.round(TRANSPORT_DEADLINE_MS / 1000)} s.`,
    ),
  )
  verifierSession(session, chemin)
  return brut
}

/**
 * Same bounded GET as `lireJson`, returning the raw body text so the Worker
 * can parse it off the main thread (#1561). Typed errors and the session
 * revalidation stay identical.
 */
async function lireTexte(session: SessionDonnees, chemin: string): Promise<string> {
  verifierSession(session, chemin)
  const fetchImpl = session.fetchImpl
  const texte = await withTransportDeadline(
    async (signal) => {
      let reponse: Response
      try {
        reponse = await fetchImpl(chemin, { signal })
      } catch (cause) {
        throw new ErreurReseau(
          chemin,
          `La lecture v2 est impossible : ${cause instanceof Error ? cause.message : String(cause)}.`,
        )
      }
      if (!reponse.ok) {
        const detail = await lireDetailErreur(reponse)
        const erreur = erreurPourReponse(chemin, reponse.status, detail)
        if (reponse.status === 409) marquerMiseAJour(session)
        throw erreur
      }
      try {
        return await reponse.text()
      } catch {
        throw new ErreurContrat(chemin, 'Réponse JSON v2 illisible.')
      }
    },
    () => new ErreurDelaiDepasse(
      chemin,
      `Aucune réponse v2 après ${Math.round(TRANSPORT_DEADLINE_MS / 1000)} s.`,
    ),
  )
  verifierSession(session, chemin)
  return texte
}

interface EtatDecodeur {
  readonly worker: Worker
  readonly attente: Map<number, { resolve: (reponse: ReponseDecodage) => void; reject: (error: Error) => void }>
  prochainId: number
}

let etatDecodeur: EtatDecodeur | null | undefined

function decodageHorsThreadDisponible(): boolean {
  return typeof Worker !== 'undefined' && import.meta.env.MODE !== 'test'
}

function obtenirDecodeur(): EtatDecodeur | null {
  if (etatDecodeur !== undefined) return etatDecodeur
  try {
    const worker = new Worker(new URL('./decodage.worker.ts', import.meta.url), { type: 'module' })
    const etat: EtatDecodeur = { worker, attente: new Map(), prochainId: 1 }
    worker.addEventListener('message', (event: MessageEvent<ReponseDecodage>) => {
      const reponse = event.data
      const pending = etat.attente.get(reponse.id)
      if (!pending) return
      etat.attente.delete(reponse.id)
      pending.resolve(reponse)
    })
    worker.addEventListener('error', () => {
      for (const pending of etat.attente.values()) {
        pending.reject(new Error('Décodage en arrière-plan interrompu.'))
      }
      etat.attente.clear()
      worker.terminate()
      if (etatDecodeur === etat) etatDecodeur = null
    })
    etatDecodeur = etat
    return etat
  } catch {
    etatDecodeur = null
    return null
  }
}

function decoderSurMain(
  texte: string,
  options: OptionsDecoderRessource,
  chemin: string,
): { version: string; donnees: RessourceLueDonnees } {
  let brut: unknown
  try {
    brut = JSON.parse(texte)
  } catch {
    throw new ErreurContrat(chemin, 'Réponse JSON v2 illisible.')
  }
  const version = lireVersionBrute(brut, chemin)
  const { lecture: _lecture, ...donnees } = decoderRessourceLue(brut, options)
  return { version, donnees }
}

async function decoderTexteRessource(
  texte: string,
  options: OptionsDecoderRessource,
  chemin: string,
): Promise<{ version: string; donnees: RessourceLueDonnees }> {
  const etat = obtenirDecodeur()
  if (etat !== null) {
    const id = etat.prochainId
    etat.prochainId += 1
    try {
      const reponse = await new Promise<ReponseDecodage>((resolve, reject) => {
        etat.attente.set(id, { resolve, reject })
        etat.worker.postMessage({ id, texte, options } satisfies RequeteDecodage)
      })
      if (!reponse.ok) throw new ErreurContrat(chemin, reponse.message)
      return { version: reponse.version, donnees: reponse.donnees }
    } catch (error) {
      etat.attente.delete(id)
      if (error instanceof ErreurContrat) throw error
      // The Worker failed after start: decode on the main thread rather than fail the read.
    }
  }
  return decoderSurMain(texte, options, chemin)
}

function lireVersionBrute(brut: unknown, chemin: string): string {
  if (!estObjet(brut)) throw new ErreurContrat(chemin, 'Réponse v2 inattendue : objet attendu.')
  const version = brut['reference_version']
  if (typeof version !== 'string' || version.length === 0) {
    throw new ErreurContrat(chemin, 'Réponse v2 sans reference_version.')
  }
  return version
}

function referenceDeSession(session: SessionDonnees): Promise<Reference> {
  if (session.reference === undefined) {
    session.reference = chargerReference(session).catch((error: unknown) => {
      session.reference = undefined
      throw error
    })
  }
  return session.reference
}

function cheminReference(version: string): string {
  return `${CHEMIN_REFERENCE}?version=${encodeURIComponent(version)}`
}

async function chargerReference(session: SessionDonnees): Promise<Reference> {
  // The catalogue is the entry point: its reference_version is pinned first,
  // then the reference URL carries it, so the browser keeps it `immutable`.
  const catalogue = await catalogueDeSession(session)
  verifierSession(session, CHEMIN_REFERENCE)
  const chemin = cheminReference(catalogue.referenceVersion)
  const brut = await lireJson(session, chemin)
  const reference = decoderReference(brut, chemin)
  verifierVersion(session, reference.version, chemin)
  verifierSession(session, chemin)
  return reference
}

/** The living reference read once per session; its order aligns every resource. */
export function reference(): Promise<Reference> {
  const session = sessionCourante()
  if (session.invalidee) return Promise.reject(erreurSessionInvalidee(CHEMIN_REFERENCE))
  return referenceDeSession(session)
}

function catalogueDeSession(session: SessionDonnees): Promise<Catalogue> {
  if (session.catalogue === undefined) {
    session.catalogue = chargerCatalogue(session).catch((error: unknown) => {
      session.catalogue = undefined
      throw error
    })
  }
  return session.catalogue
}

async function chargerCatalogue(session: SessionDonnees): Promise<Catalogue> {
  verifierSession(session, CHEMIN_CATALOGUE)
  const brut = await lireJson(session, CHEMIN_CATALOGUE, 'no-cache')
  verifierVersion(session, lireVersionBrute(brut, CHEMIN_CATALOGUE), CHEMIN_CATALOGUE)
  const catalogue = decoderCatalogue(brut, CHEMIN_CATALOGUE)
  verifierSession(session, CHEMIN_CATALOGUE)
  return catalogue
}

/** The catalogue read once per session, decoded by resource id. */
export function catalogue(): Promise<Catalogue> {
  const session = sessionCourante()
  if (session.invalidee) return Promise.reject(erreurSessionInvalidee(CHEMIN_CATALOGUE))
  return catalogueDeSession(session)
}

type FiltresValides = readonly (readonly [string, string])[]

const PARAMS_RESERVES = new Set(['set', 'cibles', 'version'])

function validerFiltre(filtre: FiltreRessource | undefined): FiltresValides {
  if (filtre === undefined) return []
  if (typeof filtre !== 'object' || filtre === null || Array.isArray(filtre)) {
    throw new ErreurFiltre(CHEMIN_VALEURS, 'Le filtre d\'une ressource doit être un objet { axe: clé }.')
  }
  const entrees = Object.entries(filtre)
  if (entrees.length === 0) {
    throw new ErreurFiltre(CHEMIN_VALEURS, 'Le filtre d\'une ressource doit nommer au moins un axe déclaré.')
  }
  const valides: Array<readonly [string, string]> = []
  for (const [axe, cle] of entrees) {
    if (axe.length === 0 || PARAMS_RESERVES.has(axe)) {
      throw new ErreurFiltre(CHEMIN_VALEURS, `Nom d'axe de filtre non pris en charge : « ${axe} ».`)
    }
    if (typeof cle !== 'string' || cle.length === 0) {
      throw new ErreurFiltre(CHEMIN_VALEURS, `Le filtre de l'axe ${axe} exige une clé non vide.`)
    }
    valides.push([axe, cle])
  }
  return valides.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
}

function validerCibles(cibles: readonly string[]): readonly string[] {
  if (!Array.isArray(cibles) || cibles.length === 0) {
    throw new ErreurFiltre(CHEMIN_VALEURS, 'Les cibles d\'une ressource exigent au moins une clé de territoire (type:code).')
  }
  const vues = new Set<string>()
  for (const cible of cibles) {
    if (typeof cible !== 'string' || cible.length === 0) {
      throw new ErreurFiltre(CHEMIN_VALEURS, 'Chaque cible doit être une clé de territoire non vide (type:code).')
    }
    const separateur = cible.indexOf(':')
    if (separateur <= 0 || separateur === cible.length - 1) {
      throw new ErreurFiltre(CHEMIN_VALEURS, `Cible mal formée (attendu type:code) : ${cible}.`)
    }
    if (vues.has(cible)) {
      throw new ErreurFiltre(CHEMIN_VALEURS, `Cible en double : ${cible}.`)
    }
    vues.add(cible)
  }
  return [...cibles]
}

function cheminValeurs(
  id: string,
  cibles: readonly string[] | null,
  filtres: FiltresValides,
  version?: string,
): string {
  const base = `${CHEMIN_VALEURS}/${encodeURIComponent(id)}`
  // `cibles` is the API's repeatable parameter (#1521): one `cibles=` per key,
  // in request order (never comma-separated); an axis filter is one `axis=key`
  // query parameter. The catalogue's `content_hash` rides last as `version=`
  // (#1543), making the URL immutable in the browser HTTP cache; without a
  // catalogue entry the API stays the authority (404 for an unpublished id).
  const params: string[] = []
  for (const cible of cibles ?? []) params.push(`cibles=${encodeURIComponent(cible)}`)
  for (const [axe, cle] of filtres) {
    params.push(`${encodeURIComponent(axe)}=${encodeURIComponent(cle)}`)
  }
  if (version !== undefined) params.push(`version=${encodeURIComponent(version)}`)
  return params.length === 0 ? base : `${base}?${params.join('&')}`
}

function cleCacheRessource(id: string, cibles: readonly string[] | null, filtres: FiltresValides): string {
  return JSON.stringify([id, cibles, filtres])
}

async function chargerRessource(
  session: SessionDonnees,
  id: string,
  cibles: readonly string[] | null,
  filtres: FiltresValides,
): Promise<RessourceLue> {
  const referenceSession = await referenceDeSession(session)
  const catalogueSession = await catalogueDeSession(session)
  const entree = catalogueSession.parId.get(id)
  const chemin = cheminValeurs(id, cibles, filtres, entree?.contentHash)
  verifierSession(session, chemin)
  const options: OptionsDecoderRessource = {
    id,
    chemin,
    referenceSet: referenceSession.set,
    tailleReference: referenceSession.membres.length,
    ...(cibles === null ? {} : { cibles }),
  }
  if (decodageHorsThreadDisponible()) {
    const texte = await lireTexte(session, chemin)
    const decode = await decoderTexteRessource(texte, options, chemin)
    verifierVersion(session, decode.version, chemin)
    verifierSession(session, chemin)
    return attacherLectureRessource(decode.donnees)
  }
  const brut = await lireJson(session, chemin)
  verifierVersion(session, lireVersionBrute(brut, chemin), chemin)
  const lue = decoderRessourceLue(brut, options)
  verifierSession(session, chemin)
  return lue
}

function lireRessource(
  id: string,
  cibles: readonly string[] | null,
  filtre: FiltreRessource | undefined,
): Promise<RessourceLue> {
  const session = sessionCourante()
  if (session.invalidee) return Promise.reject(erreurSessionInvalidee(CHEMIN_VALEURS))
  let filtres: FiltresValides
  let ciblesValidees: readonly string[] | null
  try {
    filtres = validerFiltre(filtre)
    ciblesValidees = cibles === null ? null : validerCibles(cibles)
  } catch (error) {
    return Promise.reject(error)
  }
  const cle = cleCacheRessource(id, ciblesValidees, filtres)
  const existante = session.ressources.get(cle)
  if (existante !== undefined) return existante

  const promesse = chargerRessource(session, id, ciblesValidees, filtres).catch((error: unknown) => {
    if (session.ressources.get(cle) === promesse) session.ressources.delete(cle)
    throw error
  })
  session.ressources.set(cle, promesse)
  return promesse
}

/**
 * The decoded rows of one resource, whole or filtered on declared coordinate
 * axes (for example an AEDAR facility type). Whole-resource reads are the
 * default for everything that compares; a single-territory figure uses
 * `ressourcePourCibles` (#1521). Concurrent asks for the same (resource,
 * targets, filters) share one request and one promise; a failed read clears
 * its promise so an explicit retry asks again.
 */
export function ressource(id: string, filtre?: FiltreRessource): Promise<RessourceLue> {
  return lireRessource(id, null, filtre)
}

/**
 * The decoded rows of one resource restricted to the named targets
 * (`cleTerritoire` keys, `type:code`) of its target set, in the given order
 * (#1521: by territory for figures about one territory). Arrays align to
 * `cibles` in that order and the result carries `cibles`; the same session
 * pinning and typed errors apply, and the read is cached per (resource,
 * ordered targets, filter). Unknown target → `ErreurIntrouvable` (404
 * `target_not_found`); a duplicate or empty list is refused as `ErreurFiltre`.
 */
export function ressourcePourCibles(
  id: string,
  cibles: readonly string[],
  filtre?: FiltreRessource,
): Promise<RessourceLue> {
  if (cibles === undefined || cibles === null) {
    return Promise.reject(new ErreurFiltre(
      CHEMIN_VALEURS, 'Les cibles d\'une ressource exigent au moins une clé de territoire (type:code).'))
  }
  return lireRessource(id, cibles, filtre)
}
