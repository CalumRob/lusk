import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { TransformStream } from 'node:stream/web'
import { deflateRawSync, inflateRawSync } from 'node:zlib'

import { flushPromises, mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { encodeAtelierLink, type AtelierState, type Codec } from '../atelier'
import { CAHIER_SCHEMA_VERSION, type Cahier } from '../cahier/cahier'
import {
  CAHIER_FIGURES_ENABLED, DEFAULT_PAGE_TITLE, EMPTY_PAGE_TEXT, SOMMAIRE_LABEL,
  detailSuppressionCahier, titreSuppressionCahier, titreSuppressionPage,
} from '../cahier/content'
import { createDeviceCahierStore } from '../cahier/deviceStore'
import { decodeCahierFragment, encodeCahierFragment } from '../cahier/fragment'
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
const ecrirePressePapier = vi.fn(async (_texte: string) => {})

async function monter(chemin = '/atelier', options: { attachTo?: HTMLElement } = {}) {
  const router = createRouter({ history: createMemoryHistory(), routes })
  await router.push(chemin)
  await router.isReady()
  const wrapper = mount(AtelierView, {
    global: { plugins: [router] },
    ...(options.attachTo ? { attachTo: options.attachTo } : {}),
  })
  // Le codec de la vue est un flux en mémoire : flushPromises suffit, aucune
  // avance de timer ne peut cacher une restauration.
  await flushPromises()
  montees.push(wrapper)
  return { router, wrapper }
}

function page(wrapper: ReturnType<typeof mount>, index = 0) {
  return wrapper.findAll('[data-page]')[index]!
}

function sommaireLabels(wrapper: ReturnType<typeof mount>): string[] {
  return wrapper.findAll('.cahier-spine a').map((lien) => lien.findAll('span')[1]!.text())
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

function amorcerDeuxCahiers(): void {
  const horodatage = (minute: number) => `2026-12-02T10:${String(minute).padStart(2, '0')}:00.000Z`
  const store = createDeviceCahierStore(window.localStorage, () => horodatage(0))
  store.save(cahierAvecTexte('c-ancien', 'Ancien', 'Texte ancien'))
  const plusRecent = createDeviceCahierStore(window.localStorage, () => horodatage(1))
  plusRecent.save(cahierAvecTexte('c-recent', 'Récent', 'Texte récent'))
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  vi.stubGlobal('CompressionStream', CompressionStreamMemoire)
  vi.stubGlobal('DecompressionStream', DecompressionStreamMemoire)
  ecrirePressePapier.mockClear()
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText: ecrirePressePapier },
  })
  window.localStorage.clear()
})

afterEach(() => {
  for (const wrapper of montees.splice(0)) wrapper.unmount()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  delete (document as unknown as Record<string, unknown>).visibilityState
  window.localStorage.clear()
})

describe('atelier — page blanche du Cahier', () => {
  it('ouvre exactement une Page, son entrée au sommaire et la ligne courante', async () => {
    const { wrapper } = await monter()

    expect(wrapper.findAll('[data-page]')).toHaveLength(1)
    expect(sommaireLabels(wrapper)).toEqual([DEFAULT_PAGE_TITLE])
    const liens = wrapper.findAll('.cahier-spine a')
    expect(liens).toHaveLength(1)
    expect(liens[0]!.attributes('href')).toBe(`#page-${page(wrapper).attributes('data-page')}`)
    expect(liens[0]!.find('.spine-number').text()).toBe('01')

    // Le sommaire téléphone est le même, sous un « details » repliable.
    expect(wrapper.find('.spine-title').text()).toBe(SOMMAIRE_LABEL)
    expect(wrapper.find('details.mobile-index summary').text()).toBe(SOMMAIRE_LABEL)
    expect(wrapper.findAll('.mobile-index a')).toHaveLength(1)

    // La ligne courante : titre-kicker éditable à gauche, liens à droite.
    const ligne = wrapper.find('.atelier-running-head')
    expect(ligne.find('.atelier-running-head__titre').text()).toContain('Cahier sans titre')
    expect(ligne.find('.atelier-partager').text()).toContain('Partager')
    expect(ligne.find('.atelier-mes-cahiers-bouton').text()).toContain('Mes cahiers')
    expect(ligne.find('.atelier-ajouter-page').exists()).toBe(false)

    const premiere = page(wrapper)
    // La numérotation ne vit que dans le sommaire.
    expect(premiere.find('.page-heading-index').exists()).toBe(false)
    expect(premiere.find('button.atelier-ajouter-texte').text()).toContain('Ajouter un texte')
    // #1272 : la figure n'est pas encore offerte, donc pas de bouton du tout.
    expect(CAHIER_FIGURES_ENABLED).toBe(false)
    expect(premiere.find('button.atelier-ajouter-figure').exists()).toBe(false)
    expect(premiere.find('.atelier-page__vide').text()).toBe(EMPTY_PAGE_TEXT)
    expect(EMPTY_PAGE_TEXT).toBe('Cette page est vide : ajoutez un texte.')
  })

  it('ne montre pas la page Sources ni son entrée tant qu’aucune figure n’existe', async () => {
    const { wrapper } = await monter()
    expect(wrapper.find('.atelier-sources').exists()).toBe(false)
    expect(sommaireLabels(wrapper)).toEqual([DEFAULT_PAGE_TITLE])
    expect(wrapper.find('.mobile-index').text()).not.toContain('Sources')
  })

  it('emploie le même titre de Page par défaut pour la première et « Ajouter une page »', async () => {
    const { wrapper } = await monter()
    await wrapper.find('button.atelier-ajouter-page').trigger('click')

    const titres = wrapper.findAll('[data-page] .atelier-page-titre').map((titre) => titre.text())
    expect(titres).toEqual([DEFAULT_PAGE_TITLE, DEFAULT_PAGE_TITLE])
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
    expect(page(wrapper).find('button.atelier-ajouter-figure').exists()).toBe(false)
    expect(page(wrapper).find('.atelier-page__vide').text()).toBe(EMPTY_PAGE_TEXT)
  })
})

describe('atelier — Pages', () => {
  it('ajoute, titre, réordonne et retire des Pages', async () => {
    const { wrapper } = await monter()
    await wrapper.find('button.atelier-ajouter-page').trigger('click')
    expect(wrapper.findAll('[data-page]')).toHaveLength(2)
    expect(sommaireLabels(wrapper)).toEqual([DEFAULT_PAGE_TITLE, DEFAULT_PAGE_TITLE])

    // Titre inline de la deuxième Page, repris au sommaire.
    const deuxieme = page(wrapper, 1)
    await deuxieme.find('.atelier-page-titre .atelier-titre-bouton').trigger('click')
    await deuxieme.find('.atelier-page-titre .atelier-titre-champ').setValue('Méthode')
    await deuxieme.find('.atelier-page-titre .atelier-titre-champ').trigger('keydown.enter')
    expect(sommaireLabels(wrapper)).toEqual([DEFAULT_PAGE_TITLE, 'Méthode'])

    const [premierId, secondId] = wrapper.findAll('[data-page]').map((section) => section.attributes('data-page'))
    await page(wrapper, 1).find('button[aria-label="Monter la page"]').trigger('click')
    expect(wrapper.findAll('[data-page]').map((section) => section.attributes('data-page'))).toEqual([secondId, premierId])
    expect(sommaireLabels(wrapper)).toEqual(['Méthode', DEFAULT_PAGE_TITLE])
    expect(page(wrapper, 1).find('.page-heading-index').exists()).toBe(false)

    await page(wrapper, 0).find('button[aria-label="Retirer la page"]').trigger('click')
    await nextTick()
    expect(wrapper.find('.cahier-dialog__title').text()).toContain('Supprimer la page')
    await wrapper.find('.atelier-dialog__supprimer').trigger('click')
    await nextTick()
    expect(wrapper.findAll('[data-page]')).toHaveLength(1)
    expect(sommaireLabels(wrapper)).toEqual([DEFAULT_PAGE_TITLE])
    expect(page(wrapper).find('button[aria-label="Retirer la page"]').attributes('disabled')).toBeDefined()
  })

  it('place « Ajouter une page » après la dernière Page, jamais dans la ligne courante', async () => {
    const { wrapper } = await monter()
    const ligne = wrapper.find('.atelier-running-head')
    expect(ligne.find('button.atelier-ajouter-page').exists()).toBe(false)

    const ajout = wrapper.find('.cahier-pages > button.atelier-ajouter-page')
    expect(ajout.exists()).toBe(true)
    expect(ajout.text()).toContain('Ajouter une page')
    expect(wrapper.find('.cahier-pages').element.lastElementChild).toBe(ajout.element)
  })

  it('demande confirmation, nomme la Page et son compte de Blocs, puis rend le focus au déclencheur', async () => {
    const { wrapper } = await monter('/atelier', { attachTo: document.body })
    await ajouterTexte(wrapper, 'Un texte')
    await wrapper.find('button.atelier-ajouter-page').trigger('click')

    const declencheur = page(wrapper).find('button[aria-label="Retirer la page"]')
    ;(declencheur.element as HTMLElement).focus()
    await declencheur.trigger('click')
    await nextTick()
    await flushPromises()

    expect(wrapper.get('dialog').attributes('open')).toBeDefined()
    expect(wrapper.find('.cahier-dialog__title').text()).toBe(titreSuppressionPage(DEFAULT_PAGE_TITLE))
    expect(wrapper.find('.atelier-dialog__detail').text()).toBe('Cette page contient 1 bloc.')
    expect(document.activeElement).toBe(wrapper.find('.atelier-dialog__annuler').element)

    await wrapper.get('dialog').trigger('cancel')
    await nextTick()
    await flushPromises()
    expect(wrapper.get('dialog').attributes('open')).toBeUndefined()
    expect(wrapper.findAll('[data-page]')).toHaveLength(2)
    expect(document.activeElement).toBe(declencheur.element)
  })

  it('rend un titre de Page de 200 caractères sans espace sans sortir de l’en-tête', async () => {
    const long = 'x'.repeat(200)
    const cahier = cahierAvecTexte('c-long', 'Cahier', 'Texte')
    cahier.pages[0]!.title = long
    const hash = await encodeCahierFragment(cahier, codec)

    const { wrapper } = await monter(`/atelier${hash}`)

    expect(wrapper.find('.atelier-page-titre').text()).toBe(long)
    expect(page(wrapper).find('.atelier-page__actions').exists()).toBe(true)
  })

  it('demande la même confirmation pour un Cahier, avec son compte de Pages', async () => {
    amorcerDeuxCahiers()
    const { wrapper } = await monter('/atelier', { attachTo: document.body })
    await wrapper.find('button.atelier-mes-cahiers-bouton').trigger('click')

    const ligne = wrapper.findAll('.atelier-mes-cahiers li').find((item) => item.text().includes('Récent'))!
    const declencheur = ligne.find('button.atelier-supprimer-cahier')
    ;(declencheur.element as HTMLElement).focus()
    await declencheur.trigger('click')
    await nextTick()
    await flushPromises()

    expect(wrapper.find('.cahier-dialog__title').text()).toBe(titreSuppressionCahier('Récent'))
    expect(wrapper.find('.atelier-dialog__detail').text()).toBe(detailSuppressionCahier(1))
    expect(document.activeElement).toBe(wrapper.find('.atelier-dialog__annuler').element)

    await wrapper.get('dialog').trigger('cancel')
    await nextTick()
    await flushPromises()
    expect(document.activeElement).toBe(declencheur.element)
    expect(createDeviceCahierStore(window.localStorage).list()).toHaveLength(2)
  })

  it('ne montre pas de compte de Blocs pour une Page vide', async () => {
    const { wrapper } = await monter('/atelier', { attachTo: document.body })
    await wrapper.find('button.atelier-ajouter-page').trigger('click')
    await page(wrapper, 1).find('button[aria-label="Retirer la page"]').trigger('click')
    await nextTick()
    await flushPromises()

    expect(wrapper.find('.cahier-dialog__title').text()).toContain('Supprimer la page')
    expect(wrapper.find('.atelier-dialog__detail').exists()).toBe(false)
  })
})

describe('atelier — ouverture et suppression', () => {
  it('ouvre le Cahier le plus récemment modifié sur un /atelier nu', async () => {
    amorcerDeuxCahiers()

    const { wrapper } = await monter()

    expect(wrapper.find('.atelier-running-head__titre').text()).toContain('Récent')
    expect(wrapper.find('.atelier-md').text()).toBe('Texte récent')
  })

  it('laisse un fragment `#c=` gagner sur le Cahier le plus récent de l’appareil', async () => {
    amorcerDeuxCahiers()
    const partage = cahierAvecTexte('c-partage', 'Partagé', 'Texte partagé')
    const hash = await encodeCahierFragment(partage, codec)

    const { wrapper } = await monter(`/atelier${hash}`)

    expect(wrapper.find('.atelier-running-head__titre').text()).toContain('Partagé')
    expect(wrapper.find('.atelier-md').text()).toBe('Texte partagé')
  })

  it('« Nouveau cahier » ouvre un Cahier vide qui n’entre dans la liste qu’à la première édition', async () => {
    amorcerDeuxCahiers()
    const { wrapper } = await monter()

    await wrapper.find('button.atelier-mes-cahiers-bouton').trigger('click')
    await wrapper.find('button.atelier-nouveau-cahier').trigger('click')
    await flushPromises()

    expect(wrapper.find('.atelier-running-head__titre').text()).toContain('Cahier sans titre')
    expect(wrapper.find('.atelier-md').exists()).toBe(false)
    expect(createDeviceCahierStore(window.localStorage).list()).toHaveLength(2)

    // Même un flush (fermeture) ne doit pas inscrire un Cahier vide.
    window.dispatchEvent(new Event('pagehide'))
    await flushPromises()
    expect(createDeviceCahierStore(window.localStorage).list()).toHaveLength(2)

    await ajouterTexte(wrapper, 'Premier texte')
    await vi.advanceTimersByTimeAsync(450)
    await flushPromises()
    expect(createDeviceCahierStore(window.localStorage).list()).toHaveLength(3)
  })

  it('ouvre le Cahier suivant en supprimant le courant, sans réenregistrer un Cahier vide', async () => {
    amorcerDeuxCahiers()
    const { wrapper } = await monter()
    expect(wrapper.find('.atelier-md').text()).toBe('Texte récent')

    await wrapper.find('button.atelier-mes-cahiers-bouton').trigger('click')
    const ligne = wrapper.findAll('.atelier-mes-cahiers li').find((item) => item.text().includes('Récent'))!
    await ligne.find('button.atelier-supprimer-cahier').trigger('click')
    await nextTick()
    expect(wrapper.find('.cahier-dialog__title').text()).toContain('Supprimer le cahier')
    await wrapper.find('.atelier-dialog__supprimer').trigger('click')
    await flushPromises()

    expect(wrapper.find('.atelier-md').text()).toBe('Texte ancien')
    expect(createDeviceCahierStore(window.localStorage).list().map((entree) => entree.title)).toEqual(['Ancien'])

    // Supprimer le dernier Cahier ouvre un vide qui ne rejoint pas la liste.
    if (!wrapper.find('.atelier-mes-cahiers').exists()) {
      await wrapper.find('button.atelier-mes-cahiers-bouton').trigger('click')
    }
    const derniere = wrapper.findAll('.atelier-mes-cahiers li').find((item) => item.text().includes('Ancien'))!
    await derniere.find('button.atelier-supprimer-cahier').trigger('click')
    await nextTick()
    await wrapper.find('.atelier-dialog__supprimer').trigger('click')
    await flushPromises()

    expect(wrapper.find('.atelier-md').exists()).toBe(false)
    expect(createDeviceCahierStore(window.localStorage).list()).toEqual([])

    // Le Cahier vide ouvert après suppression reste propre : un flush ne le
    // réinscrit pas dans « Mes cahiers ».
    window.dispatchEvent(new Event('pagehide'))
    await flushPromises()
    expect(createDeviceCahierStore(window.localStorage).list()).toEqual([])
  })

  it('survit à une suppression impossible et rafraîchit la liste', async () => {
    amorcerDeuxCahiers()
    const { wrapper } = await monter()
    await wrapper.find('button.atelier-mes-cahiers-bouton').trigger('click')

    const setItem = vi.spyOn(window.localStorage, 'setItem').mockImplementation(() => {
      throw new Error('quota')
    })
    const ligne = wrapper.findAll('.atelier-mes-cahiers li').find((item) => item.text().includes('Récent'))!
    await ligne.find('button.atelier-supprimer-cahier').trigger('click')
    await nextTick()
    await wrapper.find('.atelier-dialog__supprimer').trigger('click')
    await flushPromises()
    setItem.mockRestore()

    expect(wrapper.find('.atelier-notice').text()).toMatch(/suppression impossible/i)
    expect(wrapper.find('.atelier-mes-cahiers').exists()).toBe(true)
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

  it('vide le différé sur pagehide sans perdre le dernier texte', async () => {
    const { router, wrapper } = await monter()
    await ajouterTexte(wrapper, 'Dernier mot')

    window.dispatchEvent(new Event('pagehide'))
    await flushPromises()

    const summaries = createDeviceCahierStore(window.localStorage).list()
    expect(summaries).toHaveLength(1)
    const enregistre = createDeviceCahierStore(window.localStorage).load(summaries[0]!.id)
    expect(enregistre?.pages[0]!.rangees[0]!.colonnes[0]!.blocs[0]!.markdown).toBe('Dernier mot')
    expect(router.currentRoute.value.hash.startsWith('#c=')).toBe(true)
  })

  it('vide le différé quand la page devient cachée', async () => {
    const { wrapper } = await monter()
    await ajouterTexte(wrapper, 'Onglet masqué')

    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' })
    document.dispatchEvent(new Event('visibilitychange'))
    await flushPromises()

    const summaries = createDeviceCahierStore(window.localStorage).list()
    expect(summaries).toHaveLength(1)
    expect(createDeviceCahierStore(window.localStorage).load(summaries[0]!.id)
      ?.pages[0]!.rangees[0]!.colonnes[0]!.blocs[0]!.markdown).toBe('Onglet masqué')
  })

  it('vide le différé au démontage', async () => {
    const { wrapper } = await monter()
    await ajouterTexte(wrapper, 'Avant démontage')

    montees.splice(montees.indexOf(wrapper), 1)
    wrapper.unmount()
    await flushPromises()

    const summaries = createDeviceCahierStore(window.localStorage).list()
    expect(summaries).toHaveLength(1)
    expect(createDeviceCahierStore(window.localStorage).load(summaries[0]!.id)
      ?.pages[0]!.rangees[0]!.colonnes[0]!.blocs[0]!.markdown).toBe('Avant démontage')
  })
})

describe('atelier — partage, fragment et ancien lien', () => {
  it('« Partager » copie le lien `/atelier#c=…`, jamais la requête', async () => {
    const { wrapper } = await monter()
    await ajouterTexte(wrapper, 'Texte partagé')

    await wrapper.find('button.atelier-partager').trigger('click')
    await flushPromises()

    expect(ecrirePressePapier).toHaveBeenCalledTimes(1)
    const url = new URL(ecrirePressePapier.mock.calls[0]![0] as string)
    expect(url.pathname).toBe('/atelier')
    expect(url.search).toBe('')
    expect(url.hash.startsWith('#c=')).toBe(true)
    const restaure = await decodeCahierFragment(url.hash, codec)
    expect(restaure.cahier.pages[0]!.rangees[0]!.colonnes[0]!.blocs[0]!.markdown).toBe('Texte partagé')
  })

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

describe('atelier — structure visuelle du Cahier', () => {
  const css = () => readFileSync(resolve(process.cwd(), 'src', 'atelier', 'atelierPage.css'), 'utf8')

  it('n’impose plus de grande hauteur fixe et rend l’état vide en texte discret', () => {
    const source = css()
    const pageRule = [...source.matchAll(/\.atelier-page\s*\{([^}]*)\}/gu)].map((regle) => regle[1] ?? '')
    expect(pageRule.some((regle) => /min-height:\s*0/u.test(regle))).toBe(true)
    expect(source).not.toMatch(/min-height:\s*min\(/u)
    expect(source).toMatch(/\.atelier-page__vide\s*\{[^}]*color:\s*var\(--muted\)/su)
  })

  it('rend les actions de Bloc visibles et dans le flux au toucher', () => {
    const source = css()
    const toucher = source.slice(source.indexOf('@media (max-width: 760px), (hover: none)'))
    expect(toucher).toContain('.atelier-bloc__actions')
    expect(toucher).toMatch(/\.atelier-bloc__actions\s*\{[^}]*position:\s*static/su)
    expect(toucher).toMatch(/\.atelier-bloc__actions\s*\{[^}]*opacity:\s*0\.55/su)
  })

  it('garde la ligne courante aux marges des Pages et partage le sommaire téléphone de production', () => {
    const source = css()
    const mobile = source.slice(source.indexOf('@media (max-width: 760px) {'))
    expect(mobile).toMatch(/\.atelier-running-head\s*\{[^}]*padding-inline:\s*var\(--space-4\)/su)

    const shell = readFileSync(resolve(process.cwd(), 'src', 'styles', 'cahierShell.css'), 'utf8')
    expect(shell).toMatch(/@media \(max-width: 760px\)[\s\S]*?\.mobile-index\s*\{[^}]*padding:\s*0 24px/su)
    expect(shell).toMatch(/@media \(max-width: 760px\)[\s\S]*?\.mobile-index\s*\{[^}]*background:\s*var\(--paper\)/su)
  })

  it('garde titre à gauche et liens à droite, avec repli seulement si nécessaire', () => {
    const source = css()
    expect(source).toMatch(/\.atelier-running-head\s*\{[^}]*display:\s*flex;[^}]*flex-wrap:\s*wrap;[^}]*justify-content:\s*space-between/su)
    expect(source).toMatch(/\.atelier-running-head__liens\s*\{[^}]*margin-left:\s*auto/su)
  })

  it('présente « Ajouter une page » en placeholder pleine largeur, contour rouge pointillé', () => {
    const source = css()
    expect(source).toMatch(/\.atelier-page-ajout\s*\{[^}]*width:\s*100%;[^}]*border:\s*1px dashed var\(--red\)/su)
    expect(source).toMatch(/\.atelier-page-ajout\s*\{[^}]*background:\s*var\(--editorial-paper\);[^}]*color:\s*var\(--ink\)/su)
    expect(source).not.toMatch(/\.atelier-page-ajout\s*\{[^}]*background:\s*var\(--editorial-paper-deep\)/su)
    expect(source).toMatch(/\.atelier-page-ajout:hover,\s*\.atelier-page-ajout:focus-visible\s*\{\s*background:\s*var\(--editorial-paper-deep\)/su)
    expect(source).toMatch(/\.atelier-page-ajout\s*\{[^}]*justify-content:\s*center/su)
    // Au téléphone, le placeholder suit la marge intérieure des Pages.
    const mobile = source.slice(source.indexOf('@media (max-width: 760px) {'))
    expect(mobile).toMatch(/\.atelier-page-ajout\s*\{[^}]*margin-inline:\s*var\(--space-4\)/su)
  })

  it('met les boutons d’ajout au papier normal, profond au survol/focus, et centre leur rangée', () => {
    const source = css()
    expect(source).toMatch(/\.atelier-ajouter\s*\{[^}]*background:\s*var\(--editorial-paper\);[^}]*color:\s*var\(--ink\)/su)
    expect(source).not.toMatch(/\.atelier-ajouter\s*\{[^}]*background:\s*var\(--editorial-paper-deep\)/su)
    expect(source).toMatch(/\.atelier-ajouter:hover,\s*\.atelier-ajouter:focus-visible\s*\{\s*background:\s*var\(--editorial-paper-deep\)/su)
    expect(source).toMatch(/\.atelier-ajouter:disabled\s*\{[^}]*opacity:\s*0\.45/su)
    expect(source).toMatch(/\.atelier-page__ajouts\s*\{[^}]*justify-content:\s*center/su)
    expect(source).toMatch(/\.atelier-page__vide\s*\{[^}]*text-align:\s*center/su)
  })

  it('partage le libellé du sommaire avec le Cahier de production', () => {
    const view = readFileSync(resolve(process.cwd(), 'src', 'views', 'AtelierView.vue'), 'utf8')
    const production = readFileSync(
      resolve(process.cwd(), 'src', 'fiche', 'prototype', 'VarianteCahierLibre.vue'), 'utf8')
    for (const source of [view, production]) {
      expect(source).toContain("from '@/cahier/content'")
      expect(source).toContain('SOMMAIRE_LABEL')
      expect(source).not.toContain('Sommaire du cahier')
    }
  })

  it('tire la présence des figures et l’état vide d’un seul drapeau de contenu', () => {
    const view = readFileSync(resolve(process.cwd(), 'src', 'views', 'AtelierView.vue'), 'utf8')
    expect(view).toContain('v-if="CAHIER_FIGURES_ENABLED"')
    expect(view).toContain('{{ EMPTY_PAGE_TEXT }}')
    expect(view).not.toContain('Cette page est vide')
  })

  it('réduit la taille d’un cran sans toucher au rôle de titre de production et le laisse se replier', () => {
    const source = css()
    expect(source).toMatch(/\.atelier-page-titre\s*\{[^}]*overflow-wrap:\s*anywhere/su)
    expect(source).not.toMatch(/\.atelier-page-titre\s*\{[^}]*font:\s*var\(--text-h1\)/su)
    expect(source).toMatch(/@media \(min-width: 761px\)\s*\{\s*\.atelier-page-titre\s*\{\s*font-size:\s*var\(--text-h1-size\)/su)
    expect(source).toMatch(/\.atelier-page-titre \.atelier-editable__input\s*\{[^}]*min-width:\s*0/su)
  })

  it('tient l’en-tête de Page sous le header du site, avec un fond papier', () => {
    const shell = readFileSync(resolve(process.cwd(), 'src', 'styles', 'cahierShell.css'), 'utf8')
    expect(shell).toMatch(/\.atelier-page > \.page-heading\s*\{[^}]*position:\s*sticky;[^}]*top:\s*var\(--cahier-sticky-top,\s*60px\);[^}]*z-index:\s*var\(--z-page-header,\s*99\);[^}]*background-color:\s*var\(--paper\)/su)
  })

  it('partage un seul flux de confirmation pour les Pages et les Cahiers', () => {
    const view = readFileSync(resolve(process.cwd(), 'src', 'views', 'AtelierView.vue'), 'utf8')
    expect((view.match(/<CahierDialog/gu) ?? [])).toHaveLength(1)
    expect((view.match(/function confirmerSuppression/gu) ?? [])).toHaveLength(1)
    expect(view).toContain('demanderSuppressionPage')
    expect(view).toContain('demanderSuppressionCahier')
  })

  it('partage la coquille Web avec le Cahier de production', () => {
    const view = readFileSync(resolve(process.cwd(), 'src', 'views', 'AtelierView.vue'), 'utf8')
    const production = readFileSync(
      resolve(process.cwd(), 'src', 'fiche', 'prototype', 'VarianteCahierLibre.vue'), 'utf8')
    expect(view).toContain("import '@/styles/cahierShell.css'")
    expect(production).toContain("import '@/styles/cahierShell.css'")
  })

  it('ne garde aucun index de Page dans l’en-tête de l’Atelier', () => {
    const source = css()
    expect(source).not.toContain('page-heading-index')
    const view = readFileSync(resolve(process.cwd(), 'src', 'views', 'AtelierView.vue'), 'utf8')
    expect(view).not.toContain('page-heading-index')
    expect(view).not.toContain('page-heading-sr-only')
  })

  it('garde les actions de Page sur la ligne du titre au téléphone', () => {
    const source = css()
    const mobile = source.slice(source.indexOf('@media (max-width: 760px) {'))
    // Pas de seconde rangée réservée aux actions, et la grille à trois colonnes
    // de production reste la seule définition.
    expect(mobile).not.toMatch(/\.atelier-page__actions\s*\{[^}]*grid-column/su)
    expect(mobile).not.toMatch(/\.atelier-page:not\(\.atelier-sources\) > \.page-heading\s*\{[^}]*grid-template-columns/su)
    expect(source).toMatch(/\.atelier-page:not\(\.atelier-sources\) > \.page-heading\s*\{[^}]*grid-template-columns:\s*minmax\(0,\s*1fr\) auto/su)
  })

  it('donne à chaque en-tête de Page le même filet rouge, sans bord gris de feuille', () => {
    const source = css()
    expect(source).toMatch(/\.atelier-page\s*\{[^}]*border-top-color:\s*transparent/su)
    expect(source).toMatch(/\.atelier-page > \.page-heading\s*\{[^}]*border-bottom:\s*1px solid var\(--red-soft\)/su)

    const view = readFileSync(resolve(process.cwd(), 'src', 'views', 'AtelierView.vue'), 'utf8')
    // Une Page + la page Sources : les deux portent le filet de production.
    expect(view.match(/class="page-heading editorial-rule"/gu)).toHaveLength(2)
  })

  it('laisse respirer la ligne courante au-dessus de la première Page', () => {
    expect(css()).toMatch(/\.atelier-running-head\s*\{[^}]*margin:\s*0\s+0\s+var\(--space-6\)/su)
  })
})

describe('atelier — ordre de chargement', () => {
  it('ne tire le code ni de la fiche ni d’une surface de valeurs dérivées', () => {
    const source = readFileSync(resolve(process.cwd(), 'src', 'views', 'AtelierView.vue'), 'utf8')
    expect(source).not.toMatch(/from\s+['"]@\/(indicateurs|carte)\b/)
    // Seul le dialogue partagé, sans fait, est autorisé depuis la fiche.
    const ficheImports = [...source.matchAll(/from\s+['"]@\/fiche\/([^'"]+)['"]/gu)].map((m) => m[1])
    expect(ficheImports).toEqual(['prototype/CahierDialog.vue'])
  })
})
