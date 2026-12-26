import { flushPromises, mount } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { CAHIER_SCHEMA_VERSION, parseCahier, type Cahier } from '@/cahier/cahier'
import { OUVRIR_DANS_ATELIER_LABEL, PUBLIE_ILLISIBLE_TEXT, PUBLIE_INTROUVABLE_TEXT } from '@/cahier/content'
import { decodeCahierFragment } from '@/cahier/fragment'
import { identiteContenu } from '@/cahier/publication'
import { routes } from '@/router'
import CahierPublieView from '@/views/CahierPublieView.vue'

class ResizeObserverMock { observe() {} unobserve() {} disconnect() {} }

beforeEach(() => { vi.stubGlobal('ResizeObserver', ResizeObserverMock); window.localStorage.clear() })
afterEach(() => { vi.unstubAllGlobals(); window.localStorage.clear() })

function cahierPublie(): Cahier {
  const resultat = parseCahier({
    schemaVersion: CAHIER_SCHEMA_VERSION,
    id: 'c-publie',
    title: 'Habitat publié',
    pages: [{
      id: 'page-publiee',
      title: 'Page publiée',
      document: {
        type: 'doc',
        content: [{
          type: 'paragraph',
          content: [
            { type: 'text', text: 'Voir ' },
            { type: 'text', text: 'la documentation', marks: [{ type: 'link', attrs: { href: 'https://www.example.fr/doc' } }] },
          ],
        }],
      },
    }],
    territoire: { type: 'commune', id: '35238', nom: 'Rennes' },
  })
  if (!resultat.ok) throw new Error('fixture invalide')
  return resultat.cahier
}

async function attendreQue(condition: () => boolean): Promise<void> {
  for (let tour = 0; tour < 60; tour += 1) {
    await flushPromises()
    if (condition()) return
    await new Promise((resolve) => setTimeout(resolve, 50))
  }
}

async function monter(identite: string) {
  const router = createRouter({ history: createMemoryHistory(), routes })
  await router.push(`/cahiers/${identite}`)
  await router.isReady()
  const wrapper = mount(CahierPublieView, { props: { identite }, global: { plugins: [router] } })
  return { wrapper, router }
}

function differe<T>(): { promise: Promise<T>; resolve: (valeur: T) => void } {
  let resolve!: (valeur: T) => void
  const promise = new Promise<T>((r) => { resolve = r })
  return { promise, resolve }
}

function cahierTitre(title: string): Cahier {
  const resultat = parseCahier({
    schemaVersion: CAHIER_SCHEMA_VERSION,
    id: `c-${title}`,
    title,
    pages: [{ id: 'p1', title: 'Page', document: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: `Contenu ${title}` }] }] } }],
    territoire: null,
  })
  if (!resultat.ok) throw new Error('fixture invalide')
  return resultat.cahier
}

describe('cahier publié — page du dépôt (#1279)', () => {
  it('une réponse tardive pour l’identité précédente n’écrase pas la nouvelle', async () => {
    const cahierA = cahierTitre('Alpha')
    const cahierB = cahierTitre('Bravo')
    const identiteA = await identiteContenu(cahierA)
    const identiteB = await identiteContenu(cahierB)
    const reponseA = differe<Response>()
    const reponseB = differe<Response>()
    vi.stubGlobal('fetch', async (url: unknown) => {
      const chaine = String(url)
      if (chaine.includes(`/cahiers/${identiteA}.json`)) return reponseA.promise
      if (chaine.includes(`/cahiers/${identiteB}.json`)) return reponseB.promise
      return new Response('', { status: 404 })
    })
    const router = createRouter({ history: createMemoryHistory(), routes })
    await router.push(`/cahiers/${identiteA}`)
    await router.isReady()
    const wrapper = mount(CahierPublieView, { props: { identite: identiteA }, global: { plugins: [router] } })
    await wrapper.setProps({ identite: identiteB })

    reponseB.resolve(new Response(JSON.stringify(cahierB), { status: 200, headers: { 'content-type': 'application/json' } }))
    await attendreQue(() => wrapper.text().includes('Bravo'))
    expect(wrapper.text()).not.toContain('Alpha')

    reponseA.resolve(new Response(JSON.stringify(cahierA), { status: 200, headers: { 'content-type': 'application/json' } }))
    await flushPromises()
    await new Promise((resolve) => setTimeout(resolve, 150))
    await flushPromises()
    expect(wrapper.text()).toContain('Bravo')
    expect(wrapper.text()).not.toContain('Alpha')
    wrapper.unmount()
  })

  it('une réponse après démontage ne s’applique pas et ne lève pas', async () => {
    const cahierA = cahierTitre('Alpha')
    const identiteA = await identiteContenu(cahierA)
    const reponseA = differe<Response>()
    vi.stubGlobal('fetch', async (url: unknown) => {
      if (String(url).includes(`/cahiers/${identiteA}.json`)) return reponseA.promise
      return new Response('', { status: 404 })
    })
    const { wrapper } = await monter(identiteA)
    wrapper.unmount()
    reponseA.resolve(new Response(JSON.stringify(cahierA), { status: 200, headers: { 'content-type': 'application/json' } }))
    await flushPromises()
    await new Promise((resolve) => setTimeout(resolve, 100))
    expect(wrapper.text()).not.toContain('Alpha')
  })
  it('rend le fichier vérifié, ses liens, et ouvre une copie en référence dans l’Atelier', async () => {
    const publie = cahierPublie()
    const identite = await identiteContenu(publie)
    vi.stubGlobal('fetch', async (url: unknown) => {
      if (String(url).includes(`/cahiers/${identite}.json`)) {
        return new Response(JSON.stringify(publie), { status: 200, headers: { 'content-type': 'application/json' } })
      }
      return new Response('', { status: 404 })
    })
    const { wrapper, router } = await monter(identite)
    await attendreQue(() => wrapper.text().includes('Habitat publié'))

    expect(wrapper.text()).toContain('la documentation')
    const lien = wrapper.get('a[href="https://www.example.fr/doc"]')
    expect(lien.text()).toBe('la documentation')

    const bouton = wrapper.findAll('button').find((b) => b.text() === OUVRIR_DANS_ATELIER_LABEL)
    expect(bouton).toBeTruthy()
    await bouton!.trigger('click')
    await attendreQue(() => router.currentRoute.value.path === '/atelier')
    expect(router.currentRoute.value.path).toBe('/atelier')
    const relu = await decodeCahierFragment(router.currentRoute.value.hash)
    expect(relu.cahier.reference).toEqual({ identite })
    expect(relu.cahier.pages).toEqual([])
    expect(relu.cahier.territoire).toEqual({ type: 'commune', id: '35238', nom: 'Rennes' })
    wrapper.unmount()
  })

  it('un fichier absent est nommé, sans bouton d’ouverture', async () => {
    const identite = 'e'.repeat(64)
    vi.stubGlobal('fetch', async () => new Response('', { status: 404 }))
    const { wrapper } = await monter(identite)
    await attendreQue(() => wrapper.text().includes(PUBLIE_INTROUVABLE_TEXT))
    expect(wrapper.text()).toContain(PUBLIE_INTROUVABLE_TEXT)
    expect(wrapper.text()).not.toContain(OUVRIR_DANS_ATELIER_LABEL)
    wrapper.unmount()
  })

  it('une identité mal formée est illisible sans aucun fetch du fichier', async () => {
    const fetchFn = vi.fn(async (_url: unknown) => new Response('', { status: 404 }))
    vi.stubGlobal('fetch', fetchFn)
    const { wrapper } = await monter('pas-une-identite')
    await attendreQue(() => wrapper.text().includes(PUBLIE_ILLISIBLE_TEXT))
    expect(wrapper.text()).toContain(PUBLIE_ILLISIBLE_TEXT)
    expect(fetchFn.mock.calls.some((call) => String(call[0]).includes('/cahiers/'))).toBe(false)
    wrapper.unmount()
  })
})
