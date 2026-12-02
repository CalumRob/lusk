import { deflateRawSync, inflateRawSync } from 'node:zlib'

import { describe, expect, it } from 'vitest'

import {
  CAHIER_FRAGMENT_KEY, cahierFragmentToken, decodeCahierFragment, encodeCahierFragment,
  type Codec,
} from '../cahier/fragment'
import { CAHIER_SCHEMA_VERSION, type Cahier } from '../cahier/cahier'
import { DEFAULT_CAHIER_TITLE } from '../cahier/content'

/**
 * Le fragment d'URL du Cahier en cours (#1271). Le codec est injecté pour que
 * la suite n'ait besoin ni de CompressionStream ni d'attente murale ; le codec
 * par défaut est le même que celui du lien Atelier, partagé et non recopié.
 */
const codec: Codec = {
  async deflate(bytes) { return new Uint8Array(deflateRawSync(bytes)) },
  async inflate(bytes) { return new Uint8Array(inflateRawSync(bytes)) },
}

const cahier: Cahier = {
  schemaVersion: CAHIER_SCHEMA_VERSION,
  id: 'cahier-1',
  title: 'Habitat',
  pages: [
    {
      id: 'page-1',
      title: 'Introduction',
      rangees: [
        {
          id: 'rangee-1',
          colonnes: [{ blocs: [{ kind: 'text', id: 'bloc-1', markdown: '## Titre\nUn **mot** accentué.' }] }],
        },
      ],
    },
    { id: 'page-2', title: 'Données', rangees: [] },
  ],
}

describe('cahier — fragment d’URL', () => {
  it('écrit le Cahier dans le fragment, jamais dans la requête', async () => {
    const hash = await encodeCahierFragment(cahier, codec)

    expect(hash.startsWith(`#${CAHIER_FRAGMENT_KEY}=`)).toBe(true)
    expect(hash).not.toContain('?')
    expect(hash.slice(1)).not.toContain('&')
    expect(cahierFragmentToken(hash)).toBe(hash.slice(3))
  })

  it('fait un aller-retour exact', async () => {
    const hash = await encodeCahierFragment(cahier, codec)
    expect(await decodeCahierFragment(hash, codec)).toEqual({ cahier })
  })

  it('n’accepte pas un hash qui n’est pas un fragment de Cahier', () => {
    for (const hash of ['', '#', '#autre=1', '#c', '#c=']) {
      expect(cahierFragmentToken(hash)).toBeNull()
    }
  })

  it('ouvre un Cahier vide avec une notice sur un fragment illisible', async () => {
    for (const hash of ['#c=!!!pas-du-base64!!!', '#c=e30', '#c=AAAA']) {
      const resultat = await decodeCahierFragment(hash, codec)
      expect(resultat.cahier.pages).toHaveLength(1)
      expect(resultat.cahier.title).toBe(DEFAULT_CAHIER_TITLE)
      expect(resultat.notice).toMatch(/illisible|invalide/i)
    }
  })

  it('ouvre un Cahier vide avec une notice sur une version inconnue', async () => {
    const inconnu = new TextEncoder().encode(JSON.stringify({ ...cahier, schemaVersion: 2 }))
    const token = Buffer.from(deflateRawSync(inconnu)).toString('base64url')
    const resultat = await decodeCahierFragment(`#c=${token}`, codec)

    expect(resultat.cahier.pages).toHaveLength(1)
    expect(resultat.notice).toMatch(/version/i)
  })

  it('ne restaure jamais un Cahier à moitié : un document invalide ouvre un Cahier vide', async () => {
    const invalide = new TextEncoder().encode(JSON.stringify({ ...cahier, pages: [] }))
    const token = Buffer.from(deflateRawSync(invalide)).toString('base64url')
    const resultat = await decodeCahierFragment(`#c=${token}`, codec)

    expect(resultat.cahier.pages).toHaveLength(1)
    expect(resultat.notice).toMatch(/illisible|invalide/i)
  })
})
