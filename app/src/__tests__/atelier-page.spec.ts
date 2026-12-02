import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { TransformStream } from 'node:stream/web'
import { deflateRawSync, inflateRawSync } from 'node:zlib'

import { flushPromises, mount } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { encodeAtelierLink, type AtelierState, type Codec } from '../atelier'
import { CAHIER_SCHEMA_VERSION, type Cahier } from '../cahier/document'
import { createDeviceCahierStore } from '../cahier/deviceStore'
import { encodeCahierFragment } from '../cahier/fragment'
import { routes } from '../router'
import AtelierView from '../views/AtelierView.vue'

/**
 * L'Atelier (#1271) édite un Cahier : Pages → Rangées → Blocs de texte.
 *
 * Testé au ras de ce que lit le lecteur : une Page vide, des Pages ajoutées,
 * titrées, réordonnées et retirées, des textes Markdown dont les titres sont
 * des ancres, la page Sources toujours présente, le travail gardé sur
 * l'appareil et le fragment d'URL qui restaure un rechargement. L'ancien
 * `?c=` ouvre avec une notice et ne reste jamais dans la requête.
 */
const codec: Codec = {
  async deflate(bytes) { return new Uint8Array(deflateRawSync(bytes)) },
  async inflate(bytes) { return new Uint8Array(inflateRawSync(bytes)) },
}

function fluxMemoire(transformer: (octets: Uint8Array) => Uint8Array): TransformStream {
  return new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, controller) {
      controller.enqueue(transformer(new Uint8Array(chunk.buffer, chunk.byteOffset, chunk.byteLength)))
    },
  })
}

class CompressionStreamMemoire {
  private readonly flux = fluxMemoire((octets) => new Uint8Array(deflateRawSync(octets)))
  get readable() { return this.flux.readable }
  get writable() { return this.flux.writable }
}

class DecompressionStreamMemoire {
  private readonly flux = fluxMemoire((octets) => new Uint8Array(inflateRawSync(octets)))
  get readable() { return this.flux.readable }
  get writable() { return this.flux.writable }
}

const montees: Array<ReturnType<typeof mount>> = []

async function monter(chemin = '/atelier') {
  const router = createRouter({ history: createMemoryHistory(), routes })
  await router.push(chemin)
  await router.isReady()
  const wrapper = mount(AtelierView, { global: { plugins: [router] } })
  // Le codec de la vue est un flux en mémoire : flushPromises suffit, aucune
  // avance de timer ne peut cacher une restauration.
  await flushPromises()
  montees.push(wrapper)
  return { router, wrapper }
}

function page(wrapper: ReturnType<typeof mount>, index = 0) {
  return wrapper.findAll('[data-page]')[index]!
}

async function ajouterTexte(wrapper: ReturnType<typeof mount>, texte: string, index = 0): Promise<void> {
  const section = page(wrapper, index)
  await section.find('button.atelier-ajouter-texte').trigger('click')
  await section.find('textarea.atelier-prose-zone').setValue(texte)
  await section.find('button[aria-label="Enregistrer le texte"]').trigger('click')
}

function cahierAvecTexte(id: string, titre: string, texte: string): Cahier {
  return {
    schemaVersion: CAHIER_SCHEMA_VERSION,
    id,
    title: titre,
    pages: [{
      id: `${id}-page`,
      title: 'Chapitre',
      rangees: [{
        id: `${id}-rangee`,
        colonnes: [{ blocs: [{ kind: 'text', id: `${id}-bloc`, markdown: texte }] }],
      }],
    }],
  }
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  vi.stubGlobal('CompressionStream', CompressionStreamMemoire)
  vi.stubGlobal('DecompressionStream', DecompressionStreamMemoire)
  window.localStorage.clear()
})

afterEach(() => {
  for (const wrapper of montees.splice(0)) wrapper.unmount()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  window.localStorage.clear()
})

describe('atelier — page blanche du Cahier', () => {
  it('ouvre une Page vide, son entrée au sommaire et la page Sources', async () => {
    const { wrapper } = await monter()

    expect(wrapper.findAll('[data-page]')).toHaveLength(1)
    const liens = wrapper.findAll('.atelier-sommaire a')
    expect(liens).toHaveLength(1)
    expect(liens[0]!.attributes('href')).toBe(`#page-${page(wrapper).attributes('data-page')}`)
    expect(wrapper.find('.atelier-sommaire').text()).toContain('Page sans titre')

    const premiere = page(wrapper)
    expect(premiere.find('button.atelier-ajouter-texte').text()).toContain('Ajouter un texte')
    // #1272 : la figure est visible mais pas encore offerte.
    expect(premiere.find('button.atelier-ajouter-figure').attributes('disabled')).toBeDefined()

    expect(wrapper.find('.atelier-sources').text()).toContain('Sources')
    expect(wrapper.find('.atelier-sources').text()).toContain('Les sources apparaîtront')
  })

  it('garde la page Sources en dernier et sans bouton de retrait', async () => {
    const { wrapper } = await monter()
    const sections = wrapper.findAll('section')
    expect(sections[sections.length - 1]!.classes()).toContain('atelier-sources')
    expect(sections[sections.length - 1]!.findAll('button')).toHaveLength(0)
  })
})

describe('atelier — textes et ancres', () => {
  it('ajoute un Bloc de texte et rend le sous-ensemble Markdown', async () => {
    const { wrapper } = await monter()
    await ajouterTexte(wrapper, '## Introduction\nUn **mot gras** et une *emphase*.\n- un\n- deux')

    const prose = page(wrapper).find('.atelier-md')
    expect(prose.find('h2').text()).toBe('Introduction')
    expect(prose.find('strong').text()).toBe('mot gras')
    expect(prose.find('em').text()).toBe('emphase')
    expect(prose.findAll('li').map((li) => li.text())).toEqual(['un', 'deux'])
  })

  it('donne au titre d’un Bloc de texte une ancre stable', async () => {
    const { wrapper } = await monter()
    await ajouterTexte(wrapper, '## Économie\nTexte')

    const bloc = page(wrapper).find('.bloc-prose')
    expect(bloc.find('h2').attributes('id')).toBe(`${bloc.attributes('data-bloc')}-economie`)
  })

  it('ne garde pas un Bloc de texte vide', async () => {
    const { wrapper } = await monter()
    const section = page(wrapper)
    await section.find('button.atelier-ajouter-texte').trigger('click')
    await section.find('textarea.atelier-prose-zone').setValue('   \n  ')
    await section.find('button[aria-label="Enregistrer le texte"]').trigger('click')

    expect(page(wrapper).find('.atelier-md').exists()).toBe(false)
    expect(page(wrapper).find('button.atelier-ajouter-figure').attributes('disabled')).toBeDefined()
  })
})

describe('atelier — Pages', () => {
  it('ajoute, titre, réordonne et retire des Pages', async () => {
    const { wrapper } = await monter()
    await wrapper.find('button.atelier-ajouter-page').trigger('click')
    expect(wrapper.findAll('[data-page]')).toHaveLength(2)
    expect(wrapper.findAll('.atelier-sommaire a')).toHaveLength(2)

    // Titre inline de la deuxième Page, repris au sommaire.
    const deuxieme = page(wrapper, 1)
    await deuxieme.find('.atelier-page-titre .atelier-titre-bouton').trigger('click')
    await deuxieme.find('.atelier-page-titre .atelier-titre-champ').setValue('Méthode')
    await deuxieme.find('.atelier-page-titre .atelier-titre-champ').trigger('keydown.enter')
    expect(wrapper.find('.atelier-sommaire').text()).toContain('Méthode')

    const [premierId, secondId] = wrapper.findAll('[data-page]').map((section) => section.attributes('data-page'))
    await page(wrapper, 1).find('button[aria-label="Monter la page"]').trigger('click')
    expect(wrapper.findAll('[data-page]').map((section) => section.attributes('data-page'))).toEqual([secondId, premierId])
    expect(wrapper.findAll('.atelier-sommaire a').map((lien) => lien.text())).toEqual(['Méthode', 'Page sans titre'])

    await page(wrapper, 0).find('button[aria-label="Retirer la page"]').trigger('click')
    expect(wrapper.findAll('[data-page]')).toHaveLength(1)
    expect(page(wrapper).find('button[aria-label="Retirer la page"]').attributes('disabled')).toBeDefined()
  })
})

describe('atelier — travail gardé sur l’appareil', () => {
  it('enregistre automatiquement le Cahier et le liste dans « Mes cahiers »', async () => {
    const { wrapper } = await monter()
    await ajouterTexte(wrapper, 'Texte gardé')
    await vi.advanceTimersByTimeAsync(450)
    await flushPromises()

    const summaries = createDeviceCahierStore(window.localStorage).list()
    expect(summaries).toHaveLength(1)
    const enregistre = createDeviceCahierStore(window.localStorage).load(summaries[0]!.id)
    expect(enregistre?.pages[0]!.rangees[0]!.colonnes[0]!.blocs[0]!.markdown).toBe('Texte gardé')

    await wrapper.find('button.atelier-mes-cahiers-bouton').trigger('click')
    expect(wrapper.find('.atelier-mes-cahiers').text()).toContain(summaries[0]!.title)
  })

  it('ouvre et supprime les Cahiers listés', async () => {
    const store = createDeviceCahierStore(window.localStorage)
    store.save(cahierAvecTexte('c-a', 'Habitat', 'Texte du cahier Habitat'))
    store.save(cahierAvecTexte('c-b', 'Mobilité', 'Texte du cahier Mobilité'))

    const { wrapper } = await monter()
    await wrapper.find('button.atelier-mes-cahiers-bouton').trigger('click')

    const ouvrir = wrapper.findAll('.atelier-ouvrir-cahier')
    expect(ouvrir.map((bouton) => bouton.text())).toEqual(expect.arrayContaining(['Habitat', 'Mobilité']))

    await ouvrir.find((bouton) => bouton.text() === 'Habitat')!.trigger('click')
    expect(wrapper.find('.atelier-md').text()).toBe('Texte du cahier Habitat')

    await wrapper.find('button.atelier-mes-cahiers-bouton').trigger('click')
    const ligne = wrapper.findAll('.atelier-mes-cahiers li').find((item) => item.text().includes('Habitat'))!
    await ligne.find('button.atelier-supprimer-cahier').trigger('click')

    expect(createDeviceCahierStore(window.localStorage).list().map((entree) => entree.title)).not.toContain('Habitat')
  })
})

describe('atelier — fragment d’URL et ancien lien', () => {
  it('reflète le Cahier dans le fragment, jamais dans la requête, et restaure un rechargement', async () => {
    const { router, wrapper } = await monter()
    await ajouterTexte(wrapper, 'Texte rechargé')
    await vi.advanceTimersByTimeAsync(450)
    await flushPromises()

    expect(router.currentRoute.value.query).toEqual({})
    const hash = router.currentRoute.value.hash
    expect(hash.startsWith('#c=')).toBe(true)

    // Le fragment suffit : l'appareil est vidé avant le rechargement.
    montees.splice(0).forEach((montee) => montee.unmount())
    window.localStorage.clear()
    const { wrapper: recharge } = await monter(`/atelier${hash}`)
    expect(recharge.find('.atelier-md').text()).toBe('Texte rechargé')
    expect(recharge.find('.atelier-notice').exists()).toBe(false)
  })

  it('ouvre un ancien lien `?c=` avec une notice et le retire de la requête', async () => {
    const ancien: AtelierState = {
      v: 1,
      title: 'Ancien Atelier',
      blocks: [{ kind: 'prose', id: 'p1', markdown: 'Texte **ancien**' }],
    }
    const lien = await encodeAtelierLink(ancien, codec)
    const { router, wrapper } = await monter(`/atelier?c=${lien}`)

    expect(wrapper.find('.atelier-notice').text()).toMatch(/ancien lien/i)
    expect(wrapper.find('.atelier-md').text()).toContain('Texte ancien')
    expect(router.currentRoute.value.query.c).toBeUndefined()
    expect(router.currentRoute.value.hash.startsWith('#c=')).toBe(true)
  })

  it('ouvre un Cahier vide avec une notice sur un fragment illisible', async () => {
    const { wrapper } = await monter('/atelier#c=!!!pas-du-base64!!!')
    expect(wrapper.find('.atelier-notice').text()).toMatch(/illisible/i)
    expect(wrapper.findAll('[data-page]')).toHaveLength(1)
  })

  it('rend le texte injecté comme du texte littéral, sans lien ni HTML', async () => {
    const cahier = cahierAvecTexte('c-injecte', 'Sûr', '<img src=x onerror="alert(1)">\n[Cliquer](javascript:alert(1))')
    const hash = await encodeCahierFragment(cahier, codec)
    const { wrapper } = await monter(`/atelier${hash}`)

    expect(wrapper.text()).toContain('<img src=x onerror="alert(1)">')
    expect(wrapper.text()).toContain('[Cliquer](javascript:alert(1))')
    expect(wrapper.find('img').exists()).toBe(false)
    expect(wrapper.find('a[href^="javascript"]').exists()).toBe(false)
  })
})

describe('atelier — ordre de chargement', () => {
  it('ne tire le code ni de la fiche ni d’une surface de valeurs dérivées', () => {
    const source = readFileSync(resolve(process.cwd(), 'src', 'views', 'AtelierView.vue'), 'utf8')
    expect(source).not.toMatch(/from\s+['"]@\/(fiche|indicateurs|carte)\b/)
  })
})
