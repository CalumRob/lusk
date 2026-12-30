import { flushPromises, mount } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import PresentationPage from '@/cahier/PresentationPage.vue'
import { APERCU_LABEL, CAHIER_TERRITOIRE_AUCUN_TEXT, DEFAULT_PAGE_TITLE } from '@/cahier/content'
import { CAHIER_SCHEMA_VERSION, parseCahier, type Cahier, type CahierPage } from '@/cahier/cahier'
import { encodeCahierFragment } from '@/cahier/fragment'
import { identiteContenu } from '@/cahier/publication'
import { routes } from '@/router'
import AtelierView from '@/views/AtelierView.vue'
import CahierPublieView from '@/views/CahierPublieView.vue'

import { LISTE_CONDITIONS_VIDE } from '@/cahier/conditions/listeCahier'
class ResizeObserverMock { observe() {} unobserve() {} disconnect() {} }

beforeEach(() => { vi.stubGlobal('ResizeObserver', ResizeObserverMock); window.localStorage.clear() })
afterEach(() => { vi.unstubAllGlobals(); window.localStorage.clear() })

const pageAvecContenu: CahierPage = {
  id: 'page-1',
  title: 'Habitat et énergie',
  document: {
    type: 'doc',
    content: [
      { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Un titre de section' }] },
      { type: 'paragraph', content: [{ type: 'text', text: 'Un paragraphe de lecture.' }] },
      {
        type: 'table',
        content: [{
          type: 'tableRow',
          content: [
            { type: 'tableCell', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Colonne une' }] }] },
            { type: 'tableCell', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Colonne deux' }] }] },
          ],
        }],
      },
    ],
  } as never,
}

function cahierComplet(): Cahier {
  const resultat = parseCahier({
    schemaVersion: CAHIER_SCHEMA_VERSION,
    id: 'c1',
    title: 'Cahier complet',
    pages: [pageAvecContenu],
    territoire: null,
  })
  if (!resultat.ok) throw new Error('fixture invalide')
  return resultat.cahier
}

describe('presentation de Page partagee (#1279 ronde 2)', () => {
  it('le composant presente la Page comme l’Apercu de l’Atelier : feuille, grand titre, contexte', () => {
    const wrapper = mount(PresentationPage, {
      props: {
        conditionsDuCahier: LISTE_CONDITIONS_VIDE,
        page: pageAvecContenu,
        index: 1,
        totalPages: 1,
        reference: [],
        cohorts: [],
        discovery: [],
        territoire: null,
      },
    })
    const section = wrapper.get('section.atelier-page.editorial-sheet')
    expect(section.element.id).toBe('page-1')
    const titre = wrapper.get('h2.atelier-page-titre.editorial-page-title')
    expect(titre.text()).toBe('Habitat et énergie')
    expect(wrapper.get('span.page-heading-territory').text()).toBe(CAHIER_TERRITOIRE_AUCUN_TEXT)
    expect(wrapper.text()).toContain('Un paragraphe de lecture.')
    expect(wrapper.text()).toContain('Colonne deux')
    // Lecture seule : aucun controle d'edition propre a l'Atelier.
    expect(wrapper.findAll('button').length).toBe(0)
    wrapper.unmount()
  })

  it('un titre vide affiche le titre de Page par defaut, comme le sommaire', () => {
    const wrapper = mount(PresentationPage, {
      props: {
        conditionsDuCahier: LISTE_CONDITIONS_VIDE,
        page: { ...pageAvecContenu, title: '' },
        index: 1,
        totalPages: 3,
        reference: [],
        cohorts: [],
        discovery: [],
        territoire: null,
      },
    })
    expect(wrapper.get('h2.atelier-page-titre').text()).toBe(DEFAULT_PAGE_TITLE)
    wrapper.unmount()
  })

  it('les deux surfaces montent le meme composant de presentation de Page', async () => {
    const cahier = cahierComplet()
    const identite = await identiteContenu(cahier)
    vi.stubGlobal('fetch', async (url: unknown) => {
      if (String(url).includes(`/cahiers/${identite}.json`)) {
        return new Response(JSON.stringify(cahier), { status: 200, headers: { 'content-type': 'application/json' } })
      }
      return new Response('', { status: 404 })
    })
    const fragment = await encodeCahierFragment(cahier)

    const routerAtelier = createRouter({ history: createMemoryHistory(), routes })
    await routerAtelier.push(`/atelier${fragment}`)
    await routerAtelier.isReady()
    const atelier = mount(AtelierView, { global: { plugins: [routerAtelier] } })
    await flushPromises(); await atelier.vm.$nextTick(); await flushPromises()
    // L'Atelier ouvre en Modifier par defaut : basculer en Apercu pour la presentation.
    const boutonApercu = atelier.findAll('button').find((b) => b.text() === APERCU_LABEL)
    await boutonApercu!.trigger('click')
    await flushPromises(); await atelier.vm.$nextTick()
    expect(atelier.findComponent(PresentationPage).exists()).toBe(true)

    const routerPublie = createRouter({ history: createMemoryHistory(), routes })
    await routerPublie.push(`/cahiers/${identite}`)
    await routerPublie.isReady()
    const publie = mount(CahierPublieView, { props: { identite }, global: { plugins: [routerPublie] } })
    for (let tour = 0; tour < 40 && !publie.findComponent(PresentationPage).exists(); tour += 1) {
      await flushPromises()
      await new Promise((resolve) => setTimeout(resolve, 50))
    }
    expect(publie.findComponent(PresentationPage).exists()).toBe(true)
    atelier.unmount()
    publie.unmount()
  })
})
