/**
 * Le fragment d'URL qui reflète le Cahier en cours (#1271).
 *
 * L'état non enregistré vit dans le fragment (`#c=…`), jamais dans la chaîne
 * de requête : recharger l'Atelier restaure exactement ce que le lecteur
 * faisait, et un vieux lien `?c=` reste reconnu par la vue avec une notice.
 * Décoder est total : un fragment invalide ou d'une version inconnue ouvre un
 * Cahier vide avec une notice, jamais un demi-Cahier et jamais une exception.
 */

import { emptyCahier, parseCahier, type Cahier } from './cahier'
import { defaultCodec, fromBase64Url, toBase64Url, type Codec } from './codec'
import { CAHIER_PAGE_URL_KEY, CAHIER_URL_KEY } from './keys'

export type { Codec }

/** Clé du fragment ; l'ancien lien Atelier utilisait la même clé en requête. */
export const CAHIER_FRAGMENT_KEY = CAHIER_URL_KEY

const INVALID_NOTICE = 'Ce cahier est illisible : un nouveau cahier a été ouvert.'
const VERSION_NOTICE = 'Ce cahier provient d’une version inconnue : un nouveau cahier a été ouvert.'

export interface DecodedCahierFragment {
  cahier: Cahier
  notice?: string
}

/** Le jeton base64url du fragment, ou null si le hash n'est pas un Cahier. */
export function cahierFragmentToken(hash: string): string | null {
  const params = new URLSearchParams(hash.replace(/^#/, ''))
  const token = params.get(CAHIER_FRAGMENT_KEY)
  return token ? token : null
}

export async function encodeCahierFragment(cahier: Cahier, codec: Codec = defaultCodec()): Promise<string> {
  const json = new TextEncoder().encode(JSON.stringify(cahier))
  return `#${CAHIER_FRAGMENT_KEY}=${toBase64Url(await codec.deflate(json))}`
}

/**
 * La Page sélectionnée portée par le même fragment que le Cahier (#1285).
 *
 * Elle est l'identité stable de la Page (`page-…`, ou `sources`), jamais son
 * rang : réordonner ne périme pas un lien partagé. Un hash sans Cahier ne
 * désigne aucune Page.
 */
export function cahierFragmentPage(hash: string): string | null {
  if (!cahierFragmentToken(hash)) return null
  const page = new URLSearchParams(hash.replace(/^#/, '')).get(CAHIER_PAGE_URL_KEY)
  return page ? page : null
}

/** Compose la Page sélectionnée dans le fragment du Cahier, ou l'en retire. */
export function withCahierPage(hash: string, pageId: string | null): string {
  const params = new URLSearchParams(hash.replace(/^#/, ''))
  if (pageId) params.set(CAHIER_PAGE_URL_KEY, pageId)
  else params.delete(CAHIER_PAGE_URL_KEY)
  return `#${params.toString()}`
}

export async function decodeCahierFragment(
  hash: string,
  codec: Codec = defaultCodec(),
): Promise<DecodedCahierFragment> {
  try {
    const token = cahierFragmentToken(hash)
    if (!token) return { cahier: emptyCahier(), notice: INVALID_NOTICE }
    const inflated = await codec.inflate(fromBase64Url(token))
    // Fatal decoding: a truncated or corrupt byte stream cannot become a Cahier.
    const json = new TextDecoder('utf-8', { fatal: true }).decode(inflated)
    const parsed: unknown = JSON.parse(json)
    const resultat = parseCahier(parsed)
    if (!resultat.ok) {
      return {
        cahier: emptyCahier(),
        notice: resultat.rejection === 'unknown-version' ? VERSION_NOTICE : INVALID_NOTICE,
      }
    }
    return { cahier: resultat.cahier }
  } catch {
    // atob, inflate, UTF-8 decoding and JSON parsing all throw on bad input;
    // every one of them is the same quiet, empty-Cahier outcome.
    return { cahier: emptyCahier(), notice: INVALID_NOTICE }
  }
}
