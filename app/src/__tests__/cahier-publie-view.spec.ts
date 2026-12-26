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

describe('cahier publié — page du dépôt (#1279)', () => {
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
