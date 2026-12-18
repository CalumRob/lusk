/**
 * Off-main-thread JSON parse and v2 resource decoding (#1561).
 *
 * Large published resources (an 8 MB `aedar_distribution` read, for example)
 * cost hundreds of milliseconds to parse and validate. Doing it here keeps the
 * page responsive while the response arrives; the main thread only receives
 * the decoded rows and re-attaches the layer's read helper (`donnees/couche`).
 */
import {
  decoderRessourceLue,
  lireVersionBrute,
  type OptionsDecoderRessource,
  type RessourceLueDonnees,
} from './contrat'

export interface RequeteDecodage {
  readonly id: number
  readonly texte: string
  readonly options: OptionsDecoderRessource
  /**
   * The session's pinned reference version. A response on another version is
   * refused before decoding so the layer raises `ErreurReferencePerimee`
   * first (#1561, old precedence).
   */
  readonly versionAttendue?: string | null
}

export type ReponseDecodage =
  | {
    readonly id: number
    readonly ok: true
    readonly version: string
    readonly donnees: RessourceLueDonnees | null
  }
  | {
    readonly id: number
    readonly ok: false
    readonly message: string
  }

/** Decode one request; pure so tests can run it without a real Worker (#1561). */
export function traiterRequeteDecodage(requete: RequeteDecodage): ReponseDecodage {
  const { id, texte, options } = requete
  let brut: unknown
  try {
    brut = JSON.parse(texte)
  } catch {
    return { id, ok: false, message: 'Réponse JSON v2 illisible.' }
  }
  try {
    const version = lireVersionBrute(brut, options.chemin)
    if (requete.versionAttendue !== undefined && requete.versionAttendue !== null
      && version !== requete.versionAttendue) {
      return { id, ok: true, version, donnees: null }
    }
    const lue = decoderRessourceLue(brut, options)
    const { lecture: _lecture, ...donnees } = lue
    return { id, ok: true, version, donnees }
  } catch (error) {
    return {
      id,
      ok: false,
      message: error instanceof Error ? error.message : String(error),
    }
  }
}

interface PorteeWorker {
  onmessage: ((event: MessageEvent<RequeteDecodage>) => void) | null
  postMessage(message: ReponseDecodage): void
}

const estContexteWorker = typeof window === 'undefined'
  && typeof self !== 'undefined'
  && typeof (self as unknown as Partial<PorteeWorker>).postMessage === 'function'

if (estContexteWorker) {
  const portee = self as unknown as PorteeWorker
  portee.onmessage = (event) => {
    portee.postMessage(traiterRequeteDecodage(event.data))
  }
}
