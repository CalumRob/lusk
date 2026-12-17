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

function lireVersionBrute(brut: unknown): { readonly ok: true; readonly version: string } | { readonly ok: false; readonly message: string } {
  if (typeof brut !== 'object' || brut === null || Array.isArray(brut)) {
    return { ok: false, message: 'Réponse v2 inattendue : objet attendu.' }
  }
  const version = (brut as Record<string, unknown>)['reference_version']
  if (typeof version !== 'string' || version.length === 0) {
    return { ok: false, message: 'Réponse v2 sans reference_version.' }
  }
  return { ok: true, version }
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
  const version = lireVersionBrute(brut)
  if (!version.ok) {
    portee.postMessage({ id, ok: false, message: version.message })
    return
  }
  try {
    const lue = decoderRessourceLue(brut, options)
    const { lecture: _lecture, ...donnees } = lue
    portee.postMessage({ id, ok: true, version: version.version, donnees })
  } catch (error) {
    portee.postMessage({
      id,
      ok: false,
      message: error instanceof Error ? error.message : String(error),
    })
  }
}
