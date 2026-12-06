import { deflateRawSync, inflateRawSync } from 'node:zlib'

import { describe, expect, it } from 'vitest'

import { CAHIER_FRAGMENT_KEY, cahierFragmentPage, cahierFragmentToken, decodeCahierFragment, encodeCahierFragment, withCahierPage, type Codec } from '../cahier/fragment'
import { CAHIER_SCHEMA_VERSION, type Cahier } from '../cahier/cahier'
import { emptyDocument } from '../cahier/document'
import type { CahierFigureSpec } from '../cahier/figure/types'
import { DEFAULT_CAHIER_TITLE } from '../cahier/content'

const codec: Codec = {
  async deflate(bytes) { return new Uint8Array(deflateRawSync(bytes)) },
  async inflate(bytes) { return new Uint8Array(inflateRawSync(bytes)) },
}

const cahier: Cahier = {
  schemaVersion: CAHIER_SCHEMA_VERSION,
  id: 'cahier-1',
  title: 'Habitat',
  pages: [
    { id: 'page-1', title: 'Introduction', document: { type: 'doc', content: [{ type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Titre' }] }, { type: 'paragraph', content: [{ type: 'text', text: 'Un mot accentué.' }] }] } },
    { id: 'page-2', title: 'Données', document: emptyDocument() },
  ],
}

describe('cahier - fragment d\'URL', () => {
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

  it("fait un aller-retour d'une Figure, grammaire, sous-titre et alignements compris", async () => {
    const figure: CahierFigureSpec = {
      prereglage: 'nuage',
      mark: 'point',
      rows: { kind: 'level', level: 'commune' },
      encodings: { x: { resource: 'prix_m2', coordinates: { year: '2022' } }, y: { resource: 'structure_age', coordinates: { detail: '65-79', sex: 'F' } } },
      display: { title: true, subtitle: true, axisTitles: false, legend: true, sources: true },
      texts: { title: 'Prix et âge', subtitle: 'Une lecture', x: 'Prix', y: 'Âge', legend: 'Communes bretonnes' },
      alignments: { title: 'centre', subtitle: 'centre' },
    }
    const avecFigure: Cahier = { ...cahier, pages: [{ id: 'page-1', title: 'Figure', document: { type: 'doc', content: [{ type: 'figure', attrs: { spec: figure } }] } }] }
    const hash = await encodeCahierFragment(avecFigure, codec)
    const decoded = await decodeCahierFragment(hash, codec)
    const node = (decoded.cahier as any).pages[0].document.content[0] as any
    expect(node.attrs.spec).toEqual(figure)
    expect(node.content.map((n: any) => n.type)).toEqual(['figureTitle','figureSubtitle','figureAxisX','figureAxisY','figureLegend','figureSource'])
  })

  it("n'accepte pas un hash qui n'est pas un fragment de Cahier", () => {
    for (const hash of ['', '#', '#autre=1', '#c', '#c=']) expect(cahierFragmentToken(hash)).toBeNull()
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
    const inconnu = new TextEncoder().encode(JSON.stringify({ ...cahier, schemaVersion: 99 }))
    const token = Buffer.from(deflateRawSync(inconnu)).toString('base64url')
    const resultat = await decodeCahierFragment(`#c=${token}`, codec)
    expect(resultat.cahier.pages).toHaveLength(1)
    expect(resultat.notice).toMatch(/version/i)
  })

  it('migre un fragment écrit en version 1 vers la forme courante', async () => {
    const ancien = new TextEncoder().encode(JSON.stringify({
      schemaVersion: 1, id: 'cahier-ancien', title: 'Ancien',
      pages: [{ id: 'page-1', title: 'Page', rangees: [{ id: 'rangee-1', colonnes: [{ blocs: [{ kind: 'text', id: 'bloc-1', markdown: 'Texte conservé' }] }] }] }],
    }))
    const token = Buffer.from(deflateRawSync(ancien)).toString('base64url')
    const resultat = await decodeCahierFragment(`#c=${token}`, codec)
    expect(resultat.notice).toBeUndefined()
    expect(resultat.cahier.schemaVersion).toBe(CAHIER_SCHEMA_VERSION)
    expect(JSON.stringify(resultat.cahier.pages[0]?.document)).toContain('Texte conservé')
  })

  it("ne restaure jamais un Cahier à moitié : un Cahier invalide en ouvre un vide", async () => {
    const invalide = new TextEncoder().encode(JSON.stringify({ ...cahier, pages: [] }))
    const token = Buffer.from(deflateRawSync(invalide)).toString('base64url')
    const resultat = await decodeCahierFragment(`#c=${token}`, codec)
    expect(resultat.cahier.pages).toHaveLength(1)
    expect(resultat.notice).toMatch(/illisible|invalide/i)
  })

  it('porte la Page sélectionnée dans le même fragment, sans toucher au Cahier', async () => {
    const hash = await encodeCahierFragment(cahier, codec)
    const avecPage = withCahierPage(hash, 'page-2')
    expect(cahierFragmentToken(avecPage)).toBe(cahierFragmentToken(hash))
    expect(cahierFragmentPage(avecPage)).toBe('page-2')
    expect(await decodeCahierFragment(avecPage, codec)).toEqual({ cahier })
    expect(cahierFragmentPage(withCahierPage(avecPage, null))).toBeNull()
    expect(cahierFragmentToken(withCahierPage(avecPage, null))).toBe(cahierFragmentToken(hash))
  })

  it("ne lit aucune Page hors d'un fragment de Cahier", () => {
    expect(cahierFragmentPage('')).toBeNull()
    expect(cahierFragmentPage('#p=page-1')).toBeNull()
    expect(cahierFragmentPage('#autre=1&p=page-1')).toBeNull()
  })
})
