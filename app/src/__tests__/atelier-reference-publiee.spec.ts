import { flushPromises, mount } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { CAHIER_SCHEMA_VERSION, parseCahier, type Cahier } from '@/cahier/cahier'
import { ENREGISTRER_DEPOT_LABEL, MODIFIER_LABEL, DEFAULT_CAHIER_TITLE, PUBLIE_INTROUVABLE_TEXT } from '@/cahier/content'
import { decodeCahierFragment, encodeCahierFragment } from '@/cahier/fragment'
import { copieReferencePublie, identiteContenu } from '@/cahier/publication'
import { routes } from '@/router'
import AtelierView from '@/views/AtelierView.vue'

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
      document: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Texte du fichier publié.' }] }] },
    }],
    territoire: { type: 'commune', id: '35238', nom: 'Rennes' },
  })
  if (!resultat.ok) throw new Error('fixture invalide')
  return resultat.cahier
}

async function monter(path: string) {
  const router = createRouter({ history: createMemoryHistory(), routes })
  await router.push(path)
  await router.isReady()
  const wrapper = mount(AtelierView, { global: { plugins: [router] } })
  await flushPromises(); await wrapper.vm.$nextTick(); await flushPromises()
  return { wrapper, router }
}

/** Attend qu’une condition d’affichage async (fetch du publié, composant async) se réalise. */
async function attendreQue(condition: () => boolean): Promise<void> {
  for (let tour = 0; tour < 60; tour += 1) {
    await flushPromises()
    if (condition()) return
    await new Promise((resolve) => setTimeout(resolve, 50))
  }
}

describe('atelier — copie en référence d’un Cahier publié (#1279)', () => {
  it('ouvre la référence en Aperçu sur le contenu publié, puis matérialise à la première édition', async () => {
    const publie = cahierPublie()
    const identite = await identiteContenu(publie)
    vi.stubGlobal('fetch', async (url: unknown) => {
      if (String(url).includes(`/cahiers/${identite}.json`)) {
        return new Response(JSON.stringify(publie), { status: 200, headers: { 'content-type': 'application/json' } })
      }
      return new Response('', { status: 404 })
    })
    const reference = copieReferencePublie(publie, identite, { nouvelId: () => 'c-copie' })
    const fragment = await encodeCahierFragment(reference)
    const { wrapper, router } = await monter(`/atelier${fragment}`)
    await attendreQue(() => wrapper.text().includes('Texte du fichier publié.'))

    // Aperçu sur le fichier publié, sans éditeur : la référence tient lieu de contenu.
    expect(wrapper.text()).toContain('Texte du fichier publié.')
    expect(wrapper.find('.ProseMirror').exists()).toBe(false)
    // Le fragment reste la forme de référence tant qu'il n'y a pas d'édition.
    const reluReference = await decodeCahierFragment(router.currentRoute.value.hash)
    expect(reluReference.cahier.reference).toEqual({ identite })

    // Première édition (passer en Modifier) : matérialisation.
    const boutonModifier = wrapper.findAll('button').find((bouton) => bouton.text() === MODIFIER_LABEL)
    expect(boutonModifier).toBeTruthy()
    await boutonModifier!.trigger('click')
    await attendreQue(() => wrapper.find('.ProseMirror').exists())
    expect(wrapper.find('.ProseMirror').exists()).toBe(true)

    // Après la persistance différée, le fragment porte le Cahier plein.
    await new Promise((resolve) => setTimeout(resolve, 700))
    await flushPromises()
    const reluMateriel = await decodeCahierFragment(router.currentRoute.value.hash)
    expect(reluMateriel.cahier.reference).toBeUndefined()
    expect(reluMateriel.cahier.pages[0]?.document.content?.[0]).toMatchObject({ type: 'paragraph' })
    expect(reluMateriel.cahier.id).not.toBe('c-copie')
    wrapper.unmount()
  })

  it('une autre espèce d’édition (le titre du Cahier) matérialise aussi la copie', async () => {
    const publie = cahierPublie()
    const identite = await identiteContenu(publie)
    vi.stubGlobal('fetch', async (url: unknown) => {
      if (String(url).includes(`/cahiers/${identite}.json`)) {
        return new Response(JSON.stringify(publie), { status: 200, headers: { 'content-type': 'application/json' } })
      }
      return new Response('', { status: 404 })
    })
    const reference = copieReferencePublie(publie, identite, { nouvelId: () => 'c-copie' })
    const fragment = await encodeCahierFragment(reference)
    const { wrapper, router } = await monter(`/atelier${fragment}`)
    await attendreQue(() => wrapper.text().includes('Texte du fichier publié.'))

    const boutonTitre = wrapper.get('.atelier-cahier-titre button')
    await boutonTitre.trigger('click')
    await flushPromises(); await wrapper.vm.$nextTick()
    const champ = wrapper.get('.atelier-cahier-titre input')
    await champ.setValue('Titre édité')
    await champ.trigger('blur')
    await flushPromises()
    await new Promise((resolve) => setTimeout(resolve, 700))
    await flushPromises()
    const relu = await decodeCahierFragment(router.currentRoute.value.hash)
    expect(relu.cahier.reference).toBeUndefined()
    expect(relu.cahier.title).toBe('Titre édité')
    expect(relu.cahier.pages.length).toBeGreaterThan(0)
    wrapper.unmount()
  })

  it('le bouton d’enregistrement dans le dépôt est présent en développement', async () => {
    const { wrapper } = await monter('/atelier')
    await attendreQue(() => wrapper.text().includes(ENREGISTRER_DEPOT_LABEL))
    expect(wrapper.text()).toContain(ENREGISTRER_DEPOT_LABEL)
    wrapper.unmount()
  })

  it('un fichier publié introuvable est nommé et un cahier neuf s’ouvre', async () => {
    const publie = cahierPublie()
    const identite = 'd'.repeat(64)
    vi.stubGlobal('fetch', async () => new Response('', { status: 404 }))
    const reference = copieReferencePublie(publie, identite, { nouvelId: () => 'c-copie' })
    const fragment = await encodeCahierFragment(reference)
    const { wrapper } = await monter(`/atelier${fragment}`)
    await attendreQue(() => wrapper.text().includes(PUBLIE_INTROUVABLE_TEXT))
    expect(wrapper.text()).toContain(PUBLIE_INTROUVABLE_TEXT)
    expect(wrapper.text()).toContain(DEFAULT_CAHIER_TITLE)
    expect(wrapper.text()).not.toContain('Texte du fichier publié.')
    wrapper.unmount()
  })
})
