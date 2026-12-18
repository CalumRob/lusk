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
}

export type ReponseDecodage =
  | {
    readonly id: number
    readonly ok: true
    readonly version: string
    readonly donnees: RessourceLueDonnees
  }
  | {
    readonly id: number
    readonly ok: false
    readonly message: string
  }

const portee = self as unknown as {
  onmessage: ((event: MessageEvent<RequeteDecodage>) => void) | null
  postMessage(message: ReponseDecodage): void
}

portee.onmessage = (event) => {
  const { id, texte, options } = event.data
  let brut: unknown
  try {
    brut = JSON.parse(texte)
  } catch {
    portee.postMessage({ id, ok: false, message: 'Réponse JSON v2 illisible.' })
    return
  }
  try {
    const version = lireVersionBrute(brut, options.chemin)
    const lue = decoderRessourceLue(brut, options)
    const { lecture: _lecture, ...donnees } = lue
    portee.postMessage({ id, ok: true, version, donnees })
  } catch (error) {
    portee.postMessage({
      id,
      ok: false,
      message: error instanceof Error ? error.message : String(error),
    })
  }
}
