import { readFileSync } from 'node:fs'
import path from 'node:path'

import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'

import { CAHIER_SCHEMA_VERSION, parseCahier, type Cahier } from '../cahier/cahier'
import EnregistrerDepot from '../cahier/EnregistrerDepot.vue'
import { enregistrerDansDepot } from '../cahier/enregistrerDepot'
import { depotEnregistreText, ENREGISTRER_DEPOT_LABEL } from '../cahier/content'
import { POINT_ENTREE_DEPOT } from '../../scripts/depot-publie'

const cahierFixture = (): Cahier => {
  const resultat = parseCahier({
    schemaVersion: CAHIER_SCHEMA_VERSION,
    id: 'c1',
    title: 'Habitat',
    pages: [{ id: 'p1', title: 'Page', document: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Bonjour' }] }] } }],
    territoire: null,
  })
  if (!resultat.ok) throw new Error('fixture invalide')
  return resultat.cahier
}

describe('enregistrement dans le dépôt — client (#1279)', () => {
  it('poste le Cahier en JSON sur le point d’entrée du dev server, et seulement lui', async () => {
    const fetchFn = vi.fn(async (_url: string, _init?: RequestInit) => new Response(
      JSON.stringify({ identite: 'a'.repeat(64), chemin: 'app/src/contenu/cahiers/x.json', modele: true }),
      { status: 200, headers: { 'content-type': 'application/json' } },
    ))
    const cahier = cahierFixture()
    const resultat = await enregistrerDansDepot(cahier, fetchFn as unknown as typeof fetch)
    expect(resultat.identite).toBe('a'.repeat(64))
    expect(resultat.modele).toBe(true)
    const [url, init] = fetchFn.mock.calls[0]!
    expect(url).toBe(POINT_ENTREE_DEPOT)
    expect(init?.method).toBe('POST')
    expect(JSON.parse(String(init?.body))).toEqual(JSON.parse(JSON.stringify(cahier)))
  })

  it('remonte le détail du refus du serveur', async () => {
    const fetchFn = vi.fn(async (_url: string, _init?: RequestInit) => new Response(
      JSON.stringify({ erreur: 'pages[0].document.content[1].type', raison: 'invalide' }),
      { status: 422 },
    ))
    await expect(enregistrerDansDepot(cahierFixture(), fetchFn as unknown as typeof fetch))
      .rejects.toThrow('pages[0].document.content[1].type')
  })

  it('le bouton porte le libellé du contenu et annonce l’enregistrement', async () => {
    const fetchFn = vi.fn(async () => new Response(
      JSON.stringify({ identite: 'b'.repeat(64), chemin: 'x', modele: false }),
      { status: 200 },
    ))
    vi.stubGlobal('fetch', fetchFn)
    const wrapper = mount(EnregistrerDepot, { props: { preparer: () => cahierFixture() } })
    expect(wrapper.get('button').text()).toBe(ENREGISTRER_DEPOT_LABEL)
    await wrapper.get('button').trigger('click')
    await flushPromises()
    expect(wrapper.emitted('notice')).toEqual([[depotEnregistreText('b'.repeat(64))]])
    vi.unstubAllGlobals()
  })

  it('le chargeur atteint le composant seulement derrière import.meta.env.DEV', () => {
    const source = readFileSync(path.resolve(__dirname, '../cahier/chargerComposantDepot.ts'), 'utf8')
    expect(source).toContain('import.meta.env.DEV')
    expect(source).toContain("import('./EnregistrerDepot.vue')")
  })
})
